"""ぜんぶを鳴らして、遊びに入れる形に書き出す。

    python -I tools/audio/pack.py                 # 全部
    python -I tools/audio/pack.py se              # 効果音と合いの手
    python -I tools/audio/pack.py se --wav        # 鳴らし直さず、art/audio/se/ の wav を並べ直すだけ
    python -I tools/audio/pack.py bgm leg2 dawn   # 曲を選んで

元の wav は art/audio/ (git に入らない)、AAC は media/audio/、位置の表は src/audio/。
"""
import json
import os
import subprocess
import sys
import time

import numpy as np
import soundfile as sf

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from dsp import SR, db, lufs, true_peak  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
WAV = os.path.join(ROOT, 'art', 'audio')
OUT = os.path.join(ROOT, 'media', 'audio')
TAB = os.path.join(ROOT, 'src', 'audio')
GRID = 147  # 44.1 kHz の 147 標本 = 48 kHz の 160 標本。どちらの機械でも、位置に半端が出ない
GAP = int(.25 * SR)
EDGE = int(.1 * SR)  # 輪の効果音の前後に付ける、波形の続き
PRE = int(.5 * SR)  # 曲の前後に付ける、波形の続き
TUNES = ['title', 'leg0', 'leg1', 'leg2', 'leg3', 'leg4', 'dawn']
ONCE = {'dawn'}  # 1 回きりの曲
# 入口と題で要る音。これだけ se0.m4a に分けて、先に届ける
FIRST = ['noren', 'door', 'unfold', 'ring', 'pickup', 'slide', 'bell', 'st.go']
# 作ったが、遊びでは鳴らしていない音。配信する 1 本には入れない
SPARE = {'tap', 'steam', 'thunder_far', 'st.curtain', 'st.fail'}


def wav(path, x):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    sf.write(path, x, SR, subtype='PCM_24')


def aac(src, dst):
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    subprocess.run(['ffmpeg', '-y', '-v', 'error', '-i', src, '-c:a', 'aac_at', '-b:a', '112k', '-map_metadata', '-1', '-fflags', '+bitexact', '-movflags', '+faststart', dst], check=True)


def ring_ext(y, k):
    """輪の前後に、k 標本ずつ続きを付ける"""
    return np.concatenate([y[-k:], y, y[:k]])


def tunes():
    p = os.path.join(TAB, 'bgm.json')
    return json.load(open(p)) if os.path.exists(p) else {}


def save_tunes(tab):
    with open(os.path.join(TAB, 'bgm.json'), 'w') as f:
        f.write('{\n' + ',\n'.join(f'  {json.dumps(k)}: {json.dumps(tab[k])}' for k in TUNES if k in tab) + '\n}\n')


def pack_se(again=True):
    import sfx
    import stings
    every = [*sfx.SE, *stings.ST]
    if again:
        for id in every:
            wav(os.path.join(WAV, 'se', id + '.wav'), sfx.make(id))
    loops = {id for id in sfx.SE if sfx.SE[id]['loop']}
    sprite('se0', FIRST, loops)
    sprite('se', [id for id in every if id not in FIRST and id not in SPARE], loops)


def sprite(name, ids, loops):
    """wav を 1 本につないで、位置の表を付ける"""
    buf, tab, at = [np.zeros(GAP)], {}, GAP
    for id in ids:
        y, sr = sf.read(os.path.join(WAV, 'se', id + '.wav'))
        assert sr == SR and y.ndim == 1, id
        loop = id in loops
        lead = EDGE if loop else 0
        pad = -(at + lead) % GRID
        z = np.concatenate([np.zeros(pad), ring_ext(y, EDGE) if loop else y, np.zeros(GAP)])
        s = at + pad + lead
        tab[id] = [round(s / SR, 6), round(len(y) / SR, 6)] + ([1] if loop else [])
        buf.append(z)
        at += len(z)
    x = np.concatenate(buf)
    wav(os.path.join(WAV, name + '.wav'), x)
    aac(os.path.join(WAV, name + '.wav'), os.path.join(OUT, name + '.m4a'))
    with open(os.path.join(TAB, name + '.json'), 'w') as f:
        f.write('{\n' + ',\n'.join(f'  {json.dumps(k)}: {json.dumps(v)}' for k, v in tab.items()) + '\n}\n')
    print(f'{name} {len(tab)} 個 {len(x) / SR:.1f} 秒', flush=True)


def pack_bgm(ids):
    import songs
    from mix import master
    tab = tunes()
    # よそから持ってきた曲 (swap.py) は、名前を挙げて頼まれないかぎり上書きしない
    for id in ids or [k for k in TUNES if tab.get(k, {}).get('from') != 'swap']:
        t = time.time()
        s = songs.make(id)
        st = {k: v for k, v in master(s.render(jobs=10), circ=s.circ, tone=s.tone, ceil=s.ceil).items() if np.any(v)}
        if id in ('title', 'dawn'):
            st = {'base': sum(st.values())}
        for k, v in st.items():
            y = np.concatenate([np.zeros((PRE, 2)), v, np.zeros((PRE, 2))]) if id in ONCE else ring_ext(v, PRE)
            f = os.path.join(WAV, 'bgm', f'{id}_{k}.wav')
            wav(f, y)
            aac(f, os.path.join(OUT, 'bgm', f'{id}_{k}.m4a'))
        tab[id] = dict(bpm=s.bpm, len=round(s.n / SR, 6), pre=PRE / SR, stems=list(st))
        if id in ONCE:
            tab[id]['once'] = True
        tot = sum(st.values())
        print(f'{id} {s.n / SR:.2f} 秒 {lufs(tot):.2f} LUFS 山 {db(true_peak(tot)):.2f} dBTP ({time.time() - t:.0f} 秒で)', flush=True)
        save_tunes(tab)


if __name__ == '__main__':
    a = sys.argv[1:]
    if not a or a[0] == 'se':
        pack_se('--wav' not in a)
    if not a or a[0] == 'bgm':
        pack_bgm(a[1:])
