"""録音と仕上がりを測る。耳のかわりに、書き起こしと数字で選ぶため。

  python check.py hero.go.3,…     その行の録音を全部ならべる。よさそうなものを picks.json の take に書いて、build.py へ
  python check.py --built [声の名前,…]    仕上がりの door.m4a と voice.m4a を復号し、位置の表のとおりに切り出して確かめる

書き起こしは、環境変数 EAR_HOST に書いた機械 (ssh の接続先) に頼む。なければ、数字だけで確かめる

見かた
  長   声のある所の長さ (秒)。( ) は言葉のあいだの無音を 0.12 秒に縮めたとき
  立   声が出てから、いちばん大きい所の 9 dB 下に届くまで (秒)。0.15 を超えると、もたついて聞こえる
  尾   録音の最後の 20 ミリ秒の大きさ (最大からの dB)。-25 より大きいと、言い終わる前に切れている
  高   声の高さの中央値 (Hz)。同じ人物の、似た調子の行とくらべる
"""
import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
import soundfile as sf

from build import ALL, LOUD, PACKS, PICKS, db, decode, envelope, loudness, paths
from gen import RATE, RAW

HOST = os.environ.get('EAR_HOST')
DESK = 'tmp-perorian-voice'  # 書き起こしのあいだだけ、相手のホームに作る置き場


def hear(files):
    """書き起こしにかける。{ファイル: 文字}"""
    if not files or not HOST:
        return dict.fromkeys(files, '(書き起こしなし)')
    with tempfile.TemporaryDirectory() as d:
        for i, f in enumerate(files):
            x, r = sf.read(f)
            # 短すぎる声は取りこぼすので、前後に無音を足す
            sf.write(f'{d}/{i:04d}.wav', np.concatenate([np.zeros(r // 3), x * 0.5 / max(np.abs(x).max(), 1e-6), np.zeros(r // 3)]), r)
        desk = f'{DESK}/ear{os.getpid()}'  # 同時に動かしても、たがいの録音を消さないように
        subprocess.run(['ssh', HOST, f'mkdir -p {desk}'], check=True)
        subprocess.run(['rsync', '-rq', '--delete', f'{d}/', f'{HOST}:{desk}/'], check=True)
        out = subprocess.run(['ssh', HOST, f'cd {desk} && ~/llmjp/cohere-transcribe/transcribe -l ja *.wav; cd && rm -r {desk}; rmdir {DESK} 2>/dev/null'], capture_output=True, text=True).stdout
    if len(files) == 1:
        return {files[0]: out.strip() or '?'}  # 1 本だけのときは、ファイル名を付けずに文字だけが返る
    said = dict(line.split('\t', 1) for line in out.splitlines() if '\t' in line)
    return {f: said.get(f'{i:04d}.wav', said.get(f'./{i:04d}.wav', '?')).strip() for i, f in enumerate(files)}


def pitch(x):
    """声の高さの中央値 (Hz)。となり合う波の似かたから求める"""
    n, hop, lo, hi = int(0.04 * RATE), int(0.01 * RATE), RATE // 700, RATE // 70
    x = x - x.mean()
    e = [float((x[i:i + n] ** 2).mean()) for i in range(0, len(x) - n - hi, hop)]
    out = []
    for i, p in enumerate(e):
        if p < max(e) * 10 ** -2.5:
            continue
        a = x[i * hop:i * hop + n + hi]
        f = np.fft.rfft(a, 2 * len(a))
        c = np.fft.irfft(f * np.conj(np.fft.rfft(a[:n], 2 * len(a))))[:hi]
        s = np.cumsum(np.concatenate([[0], a ** 2]))
        c = c / np.sqrt(s[n] * (s[n:n + hi] - s[:hi]) + 1e-12)
        top = c[lo:].max()
        if top < 0.6:
            continue
        # 同じくらい似ている山のうち、いちばん短い間隔を採る (1 オクターブ下に読み違えないため)
        k = lo + 1
        while k < hi - 1 and not (c[k] > 0.9 * top and c[k] >= c[k - 1] and c[k] >= c[k + 1]):
            k += 1
        out.append(RATE / k)
    return float(np.median(out)) if out else 0


def measure(x):
    e, n = envelope(x)
    on = np.nonzero(e > e.max() - 35)[0]
    a, b = on[0], on[-1] + 1
    c, still = e[a:b], e[a:b] < e.max() - 34
    gaps, i = 0, 0
    while i < len(still):
        j = i
        while j < len(still) and still[j]:
            j += 1
        gaps += max(0, (j - i) * n / RATE - 0.12)
        i = max(j, i + 1)
    y = x[a * n:b * n]
    return {'長': len(y) / RATE, '縮': len(y) / RATE - gaps, '立': float(np.argmax(c > c.max() - 9)) * n / RATE, '尾': float(e[-4:].max() - e.max()), '高': pitch(y), '音量': loudness(y)}


def takes(names):
    picks = json.loads(PICKS.read_text()) if PICKS.exists() else {}
    for name in names:
        fs = [f for f in sorted(RAW.glob(f'*/*/*_{name}.wav')) if np.abs(sf.read(f)[0]).max() > 0.02]
        said = hear(fs)
        lo, hi = ALL[name]['sec']
        print(f'\n{name}「{ALL[name]["show"]}」 めやす {lo}〜{hi} 秒')
        for f in fs:
            m, t = measure(sf.read(f)[0]), f'{f.parent.parent.name}/{f.parent.name}/{f.name[:2]}'
            print(f'{"●" if picks.get(name, {}).get("take") == t else " "} {t:18s} 長 {m["長"]:.2f} ({m["縮"]:.2f}) 立 {m["立"]:.2f} 尾 {m["尾"]:4.0f} 高 {m["高"]:3.0f}  {said[f]}')


def built(pack, names):
    """1 組ぶんの仕上がりを確かめる"""
    m4a, table = paths(pack)
    index, x = json.loads(table.read_text()), decode(m4a)
    bad = 0
    with tempfile.TemporaryDirectory() as d:
        fs = {}
        for n in names:
            at, sec = index[n]
            fs[n] = Path(d) / f'{n}.wav'
            sf.write(fs[n], x[round(at * RATE):round((at + sec) * RATE)], RATE)
        said = hear(list(fs.values()))
    for n in names:
        at, sec = index[n]
        y = x[round(at * RATE):round((at + sec) * RATE)]
        e, k = envelope(y, 2)
        on = np.nonzero(e > e.max() - 40)[0]
        head, tail, loud, top = on[0] * k / RATE, sec - (on[-1] + 1) * k / RATE, loudness(y), db(np.abs(y).max())
        # 前後のすき間に、となりの行が入りこんでいないか
        out = max(np.abs(x[round((at - 0.12) * RATE):round((at - 0.01) * RATE)]).max(), np.abs(x[round((at + sec + 0.01) * RATE):round((at + sec + 0.12) * RATE)]).max(initial=0))
        want = LOUD[ALL[n]['loud']]
        ng = [w for w, c in (('頭', head > 0.03), ('尻', tail > 0.08), ('音量', abs(loud - want) > 0.7), ('山', top > -1.5), ('すき間', db(out) > -60)) if c]
        bad += bool(ng)
        print(f'{n:14s} {at:7.3f} {sec:5.2f} 秒  頭 {head:.3f} 尻 {tail:.3f}  {loud:6.1f} LUFS 山 {top:5.1f}  {said[fs[n]]}  {"× " + " ".join(ng) if ng else ""}')
    stray = sorted(set(index) ^ set(PACKS[pack]))
    print(f'{m4a.name} {len(names)} 行  約束に外れた行 {bad}  ぜんたいの山 {db(np.abs(x).max()):.2f} dBFS{"  × 足りないか余計な行 " + " ".join(stray) if stray else ""}\n')


if __name__ == '__main__':
    if len(sys.argv) < 2:
        raise SystemExit(__doc__)
    if sys.argv[1] == '--built':
        only = sys.argv[2].split(',') if len(sys.argv) > 2 else list(ALL)
        for pack, members in PACKS.items():
            if set(members) & set(only):
                built(pack, [n for n in members if n in only])
    else:
        takes(sys.argv[1].split(','))
