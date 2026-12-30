"""drama-3 (Drama-3-Japanese) に台本を読ませ、1 行ずつの wav にする。

  export DRAMA3_URL=http://合成サーバー:ポート     はじめに、音声合成の場所を教える
  python gen.py 人物 [声の名前,…] [--takes 本数] [--from 番号] [--seed 種]    録音して、録音置き場/<人物>/<回>/ へ
  python gen.py crowd [声の名前,…] | people [人,…] | sumo  [--takes 人数] [--from 種]   道ばたの人、大勢の声の材料、力士たち
  python gen.py --again [人物/回,…]                                      recipes/ の指図書どおりに、同じ録音を作り直す

声のそろえ方: 音声合成は、長い文を約 300 バイトのかたまりに分けて読み、2 つめからは「最初のかたまりの声」を手本に続ける。
そこで、最初のかたまりを人物ごとに決めた文と種 (cast.py の anchor と seed) に固定し、そのあとを 1 行 1 かたまりにする。
同じ文・同じ種なら最初のかたまりは毎回まったく同じ声になるので、あとから 1 行だけ録り直しても、同じ人の声になる。

切り分け方: 音は 4, 8, 16, 32, 64, 128, 128… フレームの断片で届き、かたまりの頭で 4 に戻る。それを数えて、行の切れ目を正確に知る
"""
import base64
import json
import os
import random
import re
import sys
import time
import urllib.request
from pathlib import Path

import numpy as np
import soundfile as sf

from cast import CAST, CROWD, MIX, PEOPLE, SHOUTS, SUMO, chunk

HERE = Path(__file__).resolve().parent
RAW = Path(os.environ.get('VOICE_RAW', HERE.parents[1] / 'art/voice/raw'))
RECIPES = HERE / 'recipes'
URL = os.environ.get('DRAMA3_URL', '').rstrip('/')  # 音声合成の場所。/v1/audio/speech より前だけを書く
RATE, FRAME, LIMIT = 44100, 2048, 300


def size(s):
    return len(s.encode())


def pack(chunks):
    """かたまりの切れ目を、改行の詰め物で決める。300 バイトちょうどまで埋めると、次の行は必ず次のかたまりへ送られる"""
    out = ''
    for i, c in enumerate(chunks):
        assert size(c) <= LIMIT, f'{size(c)} バイト。{LIMIT} まで: {c}'
        out += c + ('\n' * (LIMIT - size(c)) if i < len(chunks) - 1 else '')
    return out


def pieces(text, seed, options):
    """音の断片 (16 bit) を、届いた順に返す"""
    body = {'model': 'drama-3', 'input': text, 'voice': 'none', 'response_format': 'pcm', 'stream_format': 'sse', 'seed': seed, **options}
    req = urllib.request.Request(f'{URL}/v1/audio/speech', json.dumps(body).encode(), {'Content-Type': 'application/json'})
    with urllib.request.urlopen(req, timeout=900) as r:
        for line in r:
            if not line.startswith(b'data:'):
                continue
            d = json.loads(line[5:])
            if d['type'] == 'speech.audio.delta':
                yield np.frombuffer(base64.b64decode(d['audio']), '<i2')
            elif d['type'] == 'error' or 'error' in d:
                raise RuntimeError(d)


def split(parts):
    """断片の並びを、かたまりごとにまとめる"""
    parts = list(parts)
    out, step, full = [], 0, False
    for i, p in enumerate(parts):
        n = len(p) / FRAME
        after = len(parts[i + 1]) / FRAME if i + 1 < len(parts) else 0
        # 満ちた断片のあとに 4 が来たら、新しいかたまりの頭か、いまのかたまりの尻尾。頭なら、次は 4 より大きい
        if step and full and n == 4 and after > 4:
            step = 0
        if step == 0:
            out.append([])
        out[-1].append(p)
        full = n == min(4 << step, 128)
        step = step + 1 if full else 0
    return [np.concatenate(c) for c in out]


def front(x, text):
    """「|」より前だけを切り出す。切れ目は、文字数から見当をつけた所にいちばん近い、はっきりした無音"""
    a, b = (re.sub(r'\[[^\]]*\]|[^ぁ-んァ-ヶー一-龥]', '', t) for t in text.split('|'))
    n = RATE // 200
    m = len(x) // n
    e = 20 * np.log10(np.sqrt((x[: m * n].astype(float).reshape(m, n) ** 2).mean(1)) + 1e-9)
    on = np.nonzero(e > e.max() - 32)[0]
    want = on[0] + (on[-1] - on[0]) * len(a) / len(a + b)
    best, i = None, on[0]
    while i < on[-1]:
        j = i
        while e[j] <= e.max() - 32:
            j += 1
        if j - i >= 8:
            score = min(j - i, 80) - 120 * abs((i + j) / 2 - want) / (on[-1] - on[0])
            best = max(best or (score, i, j), (score, i, j))
        i = j + 1
    return x[: (best[1] + min(30, (best[2] - best[1]) * 3 // 4)) * n] if best else x


def record(chunks, seed, options=None):
    """かたまりの一覧を読ませ、かたまりごとの波形を返す"""
    got = split(pieces(pack([c.replace('|', ' ') for c in chunks]), seed, options or {}))
    if len(got) != len(chunks):
        raise RuntimeError(f'かたまりの数が合わない: {len(chunks)} のはずが {len(got)}')
    return [front(x, c) if '|' in c else x for x, c in zip(got, chunks)]


def save(who, batch, recipe):
    """指図書どおりに録って、置き場へ書く。recipe = {seed, chunks: [[声の名前, 文], …]}"""
    d = RAW / who / batch
    if (d / 'recipe.json').exists():
        return False
    t = time.time()
    got = record([c for _, c in recipe['chunks']], recipe['seed'], recipe.get('options'))
    d.mkdir(parents=True, exist_ok=True)
    for i, ((name, _), x) in enumerate(zip(recipe['chunks'], got)):
        # 調子づけの文は残さない。基準の声も毎回同じ音なので、その人物の最初の 1 回だけ残す
        if name == 'mood' or name == 'anchor' and any(d.parent.glob('*/*_anchor.wav')):
            continue
        sf.write(d / f'{i:02d}_{name}.wav', x, RATE, subtype='PCM_16')
    (d / 'recipe.json').write_text(json.dumps(recipe, ensure_ascii=False, indent=1) + '\n')
    print(f'{who}/{batch}: {sum(n not in ("anchor", "mood") for n, _ in recipe["chunks"])} 行 {sum(map(len, got)) / RATE:.1f} 秒ぶん ({time.time() - t:.0f} 秒)', flush=True)
    return True


def option(name, default):
    return type(default)(sys.argv[sys.argv.index(name) + 1]) if name in sys.argv else default


def batches(who, names, take, again=0):
    """1 回ぶんの録音の組。(組の名前, [[声の名前, 文], …])。順番を回ごとに変える。前の行の調子が移るので、言い方も変わる"""
    everyone = [n for _, lines in CAST[who]['scenes'] for n in lines]
    for i, (mood, lines) in enumerate(CAST[who]['scenes']):
        todo = [n for n in lines if not names or n in names]
        if not todo:
            continue
        rng = random.Random(f'{who}{i}{take}' + 'x' * again)
        if names:
            # 同じ行だけを並べると、何回録っても同じ声が返る (種が同じなので)。ほかの行を先に読ませて、回ごとに調子を変える
            others = sorted({n for n in lines if n not in names})
            if len(others) < 3:
                others = sorted({n for n in everyone if n not in names} or set(everyone))
            first, *others = rng.sample(others, min(3, len(others)))
            todo = (todo * 4)[:max(4, len(todo))] + others
        rng.shuffle(todo)
        said = {}
        chunks = [['anchor', CAST[who]['anchor']]] + ([['mood', mood]] if mood else [])
        for n in ([first] if names else []) + todo:
            # 同じ行を何度か読ませるときは、読ませる文も替えていく
            chunks.append([n, chunk(who, n, take + said.setdefault(n, 0))])
            said[n] += 1
        yield f'{take:02d}{chr(97 + i)}', chunks


def strangers(who, names, seed):
    """声の主を毎回変える役。種のぶんだけ、別人が録れる"""
    if who == 'crowd':
        for n, c in [(n, c) for n, c in {**CROWD, **MIX}.items() if 'people' in c and (not names or n in names)]:
            for i, (how, say, *person) in enumerate(c['people']):
                # 三つめに PEOPLE の人を書くと、その人の話し声を先に読ませて、声の主を決める
                yield f'{n[6:]}-{i}-{seed}', [['anchor', '[{}]{}'.format(*PEOPLE[p])] for p in person] + [[n, f'[{how}]{say}']]
    if who == 'people':
        for p in [p for p in PEOPLE if not names or p in names]:
            voice, talk = PEOPLE[p]
            yield f'{p}-{seed}', [['anchor', f'[{voice}]{talk}']] + [[n, f'[{voice}{how}]{say}'] for n, (how, say) in SHOUTS.items()]
    if who == 'sumo':
        voice, talk, how, say = SUMO
        yield f'{seed:02d}', [['anchor', f'[{voice}]{talk}']] + [['happy.2', f'[{voice}{how}]{say}']] * 3


def main():
    if not URL or len(sys.argv) < 2:
        raise SystemExit(('' if URL else '環境変数 DRAMA3_URL がない。\n\n') + __doc__)
    if sys.argv[1] == '--again':
        want = sys.argv[2].split(',') if len(sys.argv) > 2 else [f.stem.replace('_', '/', 1) for f in sorted(RECIPES.glob('*.json'))]
        for w in want:
            who, batch = w.split('/')
            save(who, batch, json.loads((RECIPES / f'{who}_{batch}.json').read_text()))
        return
    who = sys.argv[1]
    names = sys.argv[2].split(',') if len(sys.argv) > 2 and not sys.argv[2].startswith('--') else []
    takes, first = option('--takes', 4), option('--from', 1)
    if who not in CAST:
        for seed in range(first, first + takes):
            for tag, chunks in strangers(who, names, seed):
                try:
                    save(who, tag, {'seed': seed, 'chunks': chunks})
                except RuntimeError as e:
                    print(f'{who}/{tag}: {e}', flush=True)
        return
    seed = option('--seed', CAST[who]['seed'])
    for take in range(first, first + takes):
        # ときどき、1 行がまるごと抜け落ちて数が合わなくなる。順番を替えて、3 回までやり直す
        for tries in zip(*(batches(who, names, take, again) for again in range(3))):
            for tag, chunks in tries:
                tag += '' if seed == CAST[who]['seed'] else f'-s{seed}'
                try:
                    save(who, tag, {'seed': seed, 'chunks': chunks})
                    break
                except RuntimeError as e:
                    print(f'{who}/{tag}: {e}', flush=True)


if __name__ == '__main__':
    main()
