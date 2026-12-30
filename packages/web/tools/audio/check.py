"""書き出した AAC を復号して、数で確かめる。元の wav と並べて、位置・大きさ・山・直流・継ぎ目・頭の遅れを見る。

    python -I tools/audio/check.py          # 表を出す。だめな物があれば、終わりにまとめて出す
    python -I tools/audio/check.py --md     # docs/audio.md に貼る形で
"""
import json
import os
import subprocess
import sys

import numpy as np
import scipy.signal as ss
import soundfile as sf

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from dsp import SR, db, lufs, momentary, true_peak  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
MD = '--md' in sys.argv
# 音そのものが、ゆっくりふくらむ物 (5 ms の決まりの外)
SWELL = {'noren', 'unfold', 'slide', 'release', 'crow', 'slurp', 'wind', 'steam', 'thunder_far', 'meow1', 'meow2', 'meow3', 'purr', 'creak2', 'tram', 'st.curtain', 'yukisuberi', 'paper1'}
bad = []


def decode(p, ch):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', p, '-f', 'f32le', '-ac', str(ch), '-ar', str(SR), '-'], check=True, capture_output=True).stdout
    return np.frombuffer(raw, '<f4').reshape(-1, ch).astype(float)


def lag(a, b, r=400):
    """b が a より何標本おくれているか"""
    m = min(len(a), len(b))
    c = ss.correlate(b[:m], a[:m], 'full', 'fft')[m - 1 - r:m + r]
    return int(np.argmax(c)) - r


def seam(x, s, n, w=2000):
    """輪の継ぎ目。終わりの続き (x[s+n] から) と、頭 (x[s] から) は同じ波形のはず。

    返すのは、その食い違い (まわりの音に対する dB) と、つないだ所の段差 (その音がふだん 1 標本で動く幅を 1 とする)
    """
    x = x if x.ndim == 2 else x[:, None]
    e = x[s - w:s + w] - x[s + n - w:s + n + w]
    return float(db(np.sqrt(np.mean(e ** 2)) / np.sqrt(np.mean(x[s:s + n] ** 2)))), float((np.abs(x[s] - x[s + n]) / np.abs(np.diff(x[s:s + n], axis=0)).max(0)).max())


def need(ok, msg):
    if not ok:
        bad.append(msg)


def row(*c):
    print('| ' + ' | '.join(c) + ' |' if MD else '  '.join(c))


def check_se(name='se'):
    tab = json.load(open(os.path.join(ROOT, 'src', 'audio', name + '.json')))
    x = decode(os.path.join(ROOT, 'media', 'audio', name + '.m4a'), 1)[:, 0]
    if MD:
        row('id', '秒', '大きさ (LUFS)', '山 (dBTP)', '立ち上がり (ms)', '継ぎ目'), row(*['---'] * 6)
    for id, r in tab.items():
        s, n = round(r[0] * SR), round(r[1] * SR)
        y = x[s:s + n]
        src = sf.read(os.path.join(ROOT, 'art', 'audio', 'se', id + '.wav'))[0]
        d = lag(src, y)
        pk = float(db(true_peak(y[:, None])))
        w = .4 if id.startswith('st.') and id != 'st.curtain' else .1
        m = float(momentary(y, win=w, hop=.0125).max())
        a = np.abs(y)
        head = int(np.argmax(a > a.max() * .25)) / SR * 1000
        loop = len(r) > 2
        gap = ''
        if loop:
            e, j = seam(x, s, n)
            gap = f'{j:.2f}'
            need(e < -8 and j < .35, f'{id}: 継ぎ目 {e:.1f} dB 段差 {j:.2f}')
        elif s + n + 4000 < len(x):
            need(np.abs(x[s + n + 1500:s + n + 9000]).max() < .003, f'{id}: あとの無音に音が漏れている')
        need(d == 0, f'{id}: {d} 標本ずれ')
        need(pk <= -1.5, f'{id}: 山 {pk:.1f} dBTP')
        need(abs(y.mean()) < 5e-4, f'{id}: 直流 {y.mean():.5f}')
        need(loop or id in SWELL or head <= 5, f'{id}: 立ち上がり {head:.1f} ms')
        row(f'{id:12s}', f'{n / SR:.2f}', f'{m:6.1f}', f'{pk:5.1f}', '' if loop else f'{head:5.1f}', gap)
    print(f'\n{name}: 効果音 {len(tab)} 個、{len(x) / SR:.1f} 秒\n')


def check_bgm():
    tab = json.load(open(os.path.join(ROOT, 'src', 'audio', 'bgm.json')))
    if MD:
        row('曲', '速さ', '1 周 (秒)', '合計 (LUFS)', '山 (dBTP)', 'base / lead / hot (LUFS)', 'base だけ → +lead → +hot', '3 本のずれ', '継ぎ目', '容量 (MB)'), row(*['---'] * 10)
    for id, t in tab.items():
        p, n = round(t['pre'] * SR), round(t['len'] * SR)
        st, lg, size = {}, [], 0
        for k in t['stems']:
            f = os.path.join(ROOT, 'media', 'audio', 'bgm', f'{id}_{k}.m4a')
            y = decode(f, 2)
            src = sf.read(os.path.join(ROOT, 'art', 'audio', 'bgm', f'{id}_{k}.wav'))[0]
            size += os.path.getsize(f)
            lg.append(lag(src[:SR * 12].mean(1), y[:SR * 12].mean(1)))
            need(len(y) >= p + n + (0 if t.get('once') else p - 64), f'{id}_{k}: 短い')
            st[k] = y
        tot = sum(st.values())
        y = tot[p:p + n]
        acc, steps = 0, []
        for k in t['stems']:
            acc = acc + st[k][p:p + n]
            steps.append(f'{lufs(acc):.1f}')
        l, pk = lufs(y), float(db(true_peak(y)))
        e, j = (-99, 0) if t.get('once') else seam(tot, p, n)
        need(lg == [0] * len(lg), f'{id}: 3 本のずれ {lg}')
        need(abs(l + 17) < .3, f'{id}: {l:.2f} LUFS')
        need(pk <= -2.0, f'{id}: 山 {pk:.2f} dBTP')
        need(e < -8 and j < .35, f'{id}: 継ぎ目 {e:.1f} dB 段差 {j:.2f}')
        need(np.abs(y.mean(0)).max() < 5e-4, f'{id}: 直流')
        need(t.get('once') or len(t['stems']) == 1 or 36 <= t['len'] <= 56, f'{id}: 1 周 {t["len"]} 秒')
        row(f'{id:5s}', str(t['bpm']), f'{t["len"]:.2f}', f'{l:.2f}', f'{pk:.2f}', ' / '.join(f'{lufs(v[p:p + n]):.1f}' for v in st.values()), ' → '.join(steps), ','.join(map(str, lg)), '1 回きり' if t.get('once') else f'{j:.2f}', f'{size / 1e6:.2f}')
    print()


if __name__ == '__main__':
    check_se('se0'), check_se()
    check_bgm()
    print('\n'.join(['だめな所:'] + bad) if bad else '全部よし')
    sys.exit(bool(bad))
