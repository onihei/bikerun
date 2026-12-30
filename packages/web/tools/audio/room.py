"""奏者を部屋に座らせる。小さな録音室の、直接の音・壁の跳ね返り・尾。

跳ね返りは、壁に映した鏡の像 (image source) で数える。尾は、帯域ごとに消える速さの違う雑音。
"""
import functools

import numpy as np
import scipy.signal as ss

from dsp import SR, circ_conv, eq, undb

C = 343.0

ROOMS = {
    # 幅・奥行き・高さ (m)、壁の跳ね返し、尾の長さ (低・中・高、秒)、
    # 2 m 離れたときの、直接の音に対する跳ね返りと尾の大きさ (dB)
    'studio': dict(dim=(7.4, 9.2, 3.5), refl=0.74, t60=(0.70, 0.60, 0.34), early=-7.0, tail=-12.0),
    'club': dict(dim=(8.6, 11.0, 3.2), refl=0.72, t60=(0.95, 0.85, 0.45), early=-7.0, tail=-10.0),
    'hall': dict(dim=(11.0, 15.0, 5.5), refl=0.80, t60=(1.5, 1.3, 0.70), early=-7.5, tail=-8.5),
    'yard': dict(dim=(13.0, 18.0, 7.0), refl=0.62, t60=(1.5, 1.25, 0.65), early=-9.0, tail=-11.5),
}


def _frac_add(h, t, a):
    i = int(np.floor(t))
    f = t - i
    if 1 <= i < len(h) - 3:
        # 4 点の 3 次で、小数の位置に置く
        h[i - 1] += a * (-f * (f - 1) * (f - 2) / 6)
        h[i] += a * ((f + 1) * (f - 1) * (f - 2) / 2)
        h[i + 1] += a * (-(f + 1) * f * (f - 2) / 2)
        h[i + 2] += a * ((f + 1) * f * (f - 1) / 6)


@functools.lru_cache(maxsize=256)
def ir(x, dist, room='studio', wet=0.0, width=1.0):
    """x: 左右 −1〜1、dist: マイクからの距離 (m)、wet: 尾の足し引き (dB)。→ (n, 2)"""
    R = ROOMS[room]
    Lx, Ly, Lz = R['dim']
    mx, my, mz = Lx * 0.5, Ly * 0.18, 1.75
    src = np.array([np.clip(mx + x * width * min(2.9, 0.75 * dist + 0.6), 0.4, Lx - 0.4), min(my + dist, Ly - 0.4), 1.25])
    n = int((max(R['t60']) * 1.15 + 0.05) * SR)
    early = int(0.085 * SR)
    ears = [np.array([mx - 0.09, my, mz]), np.array([mx + 0.09, my, mz])]
    # 左右に 50° ずつ開いた単一指向
    face = [np.array([-np.sin(0.87), np.cos(0.87), 0]), np.array([np.sin(0.87), np.cos(0.87), 0])]
    d0 = np.linalg.norm(src - np.array([mx, my, mz]))
    base = d0 / C * SR - 24
    groups = {}
    K = 5
    for ix in range(-K, K + 1):
        px = (ix * Lx + (src[0] if ix % 2 == 0 else Lx - src[0]))
        for iy in range(-K, K + 1):
            py = (iy * Ly + (src[1] if iy % 2 == 0 else Ly - src[1]))
            for iz in range(-K, K + 1):
                pz = (iz * Lz + (src[2] if iz % 2 == 0 else Lz - src[2]))
                o = abs(ix) + abs(iy) + abs(iz)
                p = np.array([px, py, pz])
                if o > 9 or np.linalg.norm(p - src) / C > 0.11:
                    continue
                g = groups.setdefault(min(o, 9), np.zeros((n, 2)))
                for c in (0, 1):
                    v = p - ears[c]
                    r = np.linalg.norm(v)
                    dirc = 0.5 + 0.5 * np.dot(v, face[c]) / r
                    # 床と天井は、よく吸う
                    b = R['refl'] ** (abs(ix) + abs(iy)) * (R['refl'] * 0.78) ** abs(iz)
                    _frac_add(g[:, c], r / C * SR - base, b * (0.12 + 0.88 * dirc) * d0 / r)
    far = 3.0 * np.log2(max(dist, 0.8) / 2.0)
    E = lambda q: np.sqrt(np.sum(q ** 2) + 1e-20)
    direct = groups.pop(0)
    # 遠い人ほど、少しだけこもる
    direct = ss.sosfilt(eq(('hs', 6500, 0.6, -0.9 * max(dist - 1.0, 0))), direct, axis=0)
    direct /= E(direct)
    h = np.zeros((n, 2))
    for o, g in groups.items():
        h += ss.sosfilt(eq(('lp', max(2600, 13500 / (1 + 0.55 * o)), 0.6), ('hp', 130, 0.6)), g, axis=0)
    fadeout = np.ones(n)
    k = np.arange(n)
    fadeout[k > early] = np.exp(-(k[k > early] - early) / (0.012 * SR))
    h *= fadeout[:, None]
    h = direct + h / E(h) * undb(R['early'] + far)
    # 尾
    rng = np.random.default_rng(5821)
    t = k / SR
    tail = np.zeros((n, 2))
    lo, mid, hi = R['t60']
    bands = [(60, 250, lo, 0.75), (250, 700, (lo + mid) / 2, 0.35), (700, 2000, mid, 0.1), (2000, 5000, (mid + hi) / 2, 0.0), (5000, 12000, hi, 0.0)]
    gains = [0.7, 1.0, 1.0, 0.72, 0.42]
    for (a, b, rt, co), gg in zip(bands, gains):
        w = rng.standard_normal((n, 3))
        w = ss.sosfilt(ss.butter(2, [a, b], 'bandpass', fs=SR, output='sos'), w, axis=0)
        w /= np.sqrt(np.mean(w ** 2)) + 1e-12
        s = np.sqrt(1 - co) * w[:, :2] + np.sqrt(co) * w[:, 2:3]
        tail += gg * s * np.exp(-6.908 * t / rt)[:, None]
    rise = np.clip((k - 0.010 * SR) / (0.055 * SR), 0, 1) ** 1.5
    tail *= rise[:, None]
    return (h + tail / E(tail) * undb(R['tail'] + wet + far)) * undb(-1.5)


def place(y, x, dist, room='studio', wet=0.0, width=1.0):
    """モノラルの輪を、部屋に置く → ステレオの輪"""
    return circ_conv(y, ir(round(float(x), 3), round(float(dist), 2), room, float(wet), float(width)))


def place_wide(y2, dist, room='studio', wet=0.0, spread=0.55):
    """もともとステレオの録音 (弦の合奏など) を、左右 2 点に置く"""
    a = circ_conv(y2[:, 0], ir(-spread, round(float(dist), 2), room, float(wet)))
    b = circ_conv(y2[:, 1], ir(spread, round(float(dist), 2), room, float(wet)))
    return a + b
