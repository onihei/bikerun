"""listen.ts で録った音を、絵と数字にする。

    python tools/audio/hear.py shots/sound/名前 出力.png [始め 終わり]

上: 曲・効果音・声の大きさ (0.4 秒ごと、LUFS)。中: 全部の音の声紋。下: 何がいつ鳴ったか。
数字: 全体の大きさ、山、声が出ているあいだに声がどれだけ前に出ているか (300〜4000 Hz)
"""
import json
import os
import subprocess
import sys

import matplotlib
import numpy as np
import scipy.signal as ss

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
matplotlib.use('Agg')
import matplotlib.pyplot as plt  # noqa: E402
from dsp import SR, db, kweight, lufs, true_peak  # noqa: E402

BUS = [('bgm', '#2a7f9e', '曲'), ('se', '#c98a12', '効果音'), ('voice', '#c8372d', '声')]


def load(p):
    r = subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', p, '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-'], check=True, capture_output=True)
    return np.frombuffer(r.stdout, '<f4').reshape(-1, 2).astype(float)


def curve(x, win=0.4, hop=0.05):
    y = (kweight(x) ** 2).sum(1)
    n, h = int(win * SR), int(hop * SR)
    c = np.concatenate([[0], np.cumsum(y)])
    i = np.arange(0, len(y), h)
    a, b = np.clip(i - n // 2, 0, len(y)), np.clip(i + n // 2, 0, len(y))
    return i / SR, -0.691 + 10 * np.log10(np.maximum((c[b] - c[a]) / n, 1e-9))


def band(x, hop=0.05):
    """300〜4000 Hz の大きさ (dB)。言葉の聞き取りに効くところ"""
    y = ss.sosfilt(ss.butter(4, [300, 4000], 'bandpass', fs=SR, output='sos'), x, axis=0)
    h = int(hop * SR)
    m = len(y) // h
    return 10 * np.log10((y[: m * h].reshape(m, h, 2) ** 2).mean((1, 2)) + 1e-10)


def main():
    d, out = sys.argv[1:3]
    a = float(sys.argv[3]) if len(sys.argv) > 3 else 0
    log = json.load(open(f'{d}/log.json'))
    xs = {n: load(f'{d}/{n}.webm') for n in ('all', 'bgm', 'se', 'voice')}
    m = min(map(len, xs.values()))
    b = float(sys.argv[4]) if len(sys.argv) > 4 else m / SR
    xs = {n: x[:m] for n, x in xs.items()}
    print(f"長さ {m / SR:.1f} 秒  全体 {lufs(xs['all']):.1f} LUFS  山 {db(true_peak(xs['all'])):.1f} dBTP  曲 {lufs(xs['bgm']):.1f}  効果音 {lufs(xs['se']):.1f}  声 {lufs(xs['voice']):.1f}")
    v, rest = band(xs['voice']), 10 * np.log10(10 ** (band(xs['bgm']) / 10) + 10 ** (band(xs['se']) / 10))
    for t, k, id, vol, ln in (e for e in log if e[1] == 'say' and e[4]):
        i, j = int(t / 0.05), int((t + ln) / 0.05)
        s = v[i:j]
        if len(s) < 3:
            continue
        on = s > s.max() - 20
        print(f'  {t:6.2f} 秒 {id:16s} 声 {s[on].mean():6.1f} dB  まわりより {(s - rest[i:j])[on].mean():+5.1f} dB')
    miss = [f'{e[0]:.1f}:{e[2]}' for e in log if e[1] == 'say' and not e[4]]
    print('  鳴らなかった声:', ' '.join(miss) or 'なし')

    plt.rcParams['font.family'] = ['Hiragino Sans', 'sans-serif']
    fig, ax = plt.subplots(3, 1, figsize=(20, 11), sharex=True, gridspec_kw=dict(height_ratios=[2, 2, 1.6]))
    for n, c, ja in BUS:
        ax[0].plot(*curve(xs[n]), c=c, lw=1.4, label=ja)
    ax[0].plot(*curve(xs['all']), c='#222', lw=.7, label='全部')
    ax[0].set_ylim(-60, -5), ax[0].grid(alpha=.3), ax[0].legend(loc='lower right'), ax[0].set_ylabel('LUFS (0.4 秒)')
    x = xs['all'].mean(1)
    f, t, p = ss.spectrogram(x, SR, nperseg=2048, noverlap=1024)
    p = 10 * np.log10(p + 1e-13)
    ax[1].pcolormesh(t, f + 1, p, vmin=p.max() - 80, vmax=p.max(), cmap='magma', shading='auto', rasterized=True)
    ax[1].set_yscale('log'), ax[1].set_ylim(60, 18000)
    ax[1].set_yticks([100, 300, 1000, 3000, 10000]), ax[1].set_yticklabels(['100', '300', '1k', '3k', '10k'])
    lane = {'tune': 0, 'scratch': 0, 'speed': 1, 'mark': 1, 'say': 2}
    used = {}
    for e in sorted(log, key=lambda e: e[0]):
        k = lane.get(e[1], 6)
        if not a <= e[0] <= b:
            continue
        rows = 4 if e[1] == 'say' else 9 if e[1] == 'se' else 1
        r = min(range(rows), key=lambda r: used.get((k, r), -9))
        used[k, r] = e[0] + (b - a) * 0.012 * max(2, len(str(e[2])) * 0.62)
        c = {'say': '#c8372d' if e[1] == 'say' and e[4] else '#bbb', 'se': '#8a5c00', 'tune': '#2a7f9e'}.get(e[1], '#555')
        ax[2].text(e[0], -(k + r), f'|{e[2]}', fontsize=8, color=c, va='center', clip_on=True)
    ax[2].set_ylim(-15.6, .8), ax[2].set_yticks([]), ax[2].set_xlim(a, b), ax[2].grid(axis='x', alpha=.3)
    fig.tight_layout(pad=.5)
    fig.savefig(out, dpi=80)


if __name__ == '__main__':
    main()
