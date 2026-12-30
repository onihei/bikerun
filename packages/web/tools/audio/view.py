"""音を絵にして、目で確かめる (上が波形、下がスペクトル。縦は 70 Hz〜20 kHz)。

    python -I tools/audio/view.py 出力.png tram crash_l wind        # 効果音 (AAC から復号した物)
    python -I tools/audio/view.py 出力.png leg0_base leg0_lead      # 曲の 1 本
"""
import json
import os
import sys

import matplotlib
import numpy as np
import scipy.signal as ss

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
matplotlib.use('Agg')
import matplotlib.pyplot as plt  # noqa: E402
from check import ROOT, decode  # noqa: E402
from dsp import SR  # noqa: E402

if __name__ == '__main__':
    out, ids = sys.argv[1], sys.argv[2:]
    tab = json.load(open(os.path.join(ROOT, 'src', 'audio', 'se.json')))
    se = decode(os.path.join(ROOT, 'media', 'audio', 'se.m4a'), 1)[:, 0]
    cols = min(3, len(ids))
    rows = -(-len(ids) // cols)
    fig, ax = plt.subplots(rows * 2, cols, figsize=(6 * cols, 3.2 * rows), squeeze=False, gridspec_kw=dict(height_ratios=[1, 3] * rows))
    for a in ax.flat:
        a.axis('off')
    for k, id in enumerate(ids):
        if id in tab:
            s, n = round(tab[id][0] * SR), round(tab[id][1] * SR)
            x = se[s:s + n]
            x = np.tile(x, 2) if len(tab[id]) > 2 else x  # 輪は 2 周ならべて、継ぎ目を見る
        else:
            x = decode(os.path.join(ROOT, 'media', 'audio', 'bgm', id + '.m4a'), 2).mean(1)
        t = len(x) / SR
        a, b = ax[k // cols * 2, k % cols], ax[k // cols * 2 + 1, k % cols]
        a.axis('on'), b.axis('on')
        a.plot(np.arange(len(x)) / SR, x, lw=.4)
        a.set_xlim(0, t), a.set_title(id, fontsize=9)
        w = 2048 if t > 1.2 else 1024
        f, m, p = ss.spectrogram(x, SR, nperseg=w, noverlap=w * 7 // 8 if t < 10 else 0)
        p = 10 * np.log10(p + 1e-14)
        b.pcolormesh(m, f + 1, p, vmin=p.max() - 75, vmax=p.max(), cmap='magma', shading='auto')
        b.set_yscale('log'), b.set_ylim(70, 20000)
        b.set_yticks([100, 300, 1000, 3000, 10000]), b.set_yticklabels(['100', '300', '1k', '3k', '10k'])
    fig.tight_layout(pad=.4)
    fig.savefig(out, dpi=70)
