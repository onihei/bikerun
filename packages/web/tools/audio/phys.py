"""物の振動から作る音。録音の手に入らない和楽器 (三味線・鉦・拍子木など) と、瀬戸物・鐘・木。

弦: 遅れの輪 (Karplus–Strong) を、長い分母の線形フィルタとして解く。皮・板・瀬戸物・鐘: 固有の振動の足し合わせ。
関数の形は make(高さ, 長さ, 強さ, 記号, rng) → 波形。頭が拍の位置、はじめの 80 ms の大きさは 0.1 にそろえる。
"""
import functools

import numpy as np
import scipy.signal as ss

from dsp import SR, fade, filt, fix_len, midi_hz, modal, onepole, read, rms, undb


def _norm(y, target=0.1, win=0.08):
    r = rms(y[:int(win * SR)])
    return y * (target / max(r, 1e-9))


def _loop_fir(frac, g, a):
    """小数の遅れ (3 次の補間) と、高い音ほど早く消える 3 点のならし"""
    d = frac + 1.0
    lag = np.array([-(d - 1) * (d - 2) * (d - 3) / 6, d * (d - 2) * (d - 3) / 2, -d * (d - 1) * (d - 3) / 2, d * (d - 1) * (d - 2) / 6])
    return g * np.convolve(lag, [a, 1 - 2 * a, a])


def string(f, dur, t60, t60hi, exc, hi=4000.0):
    """弦 1 本。t60: 低い側の消える秒、t60hi: hi Hz での秒"""
    per = SR / f
    g = 10 ** (-3 * per / SR / t60)
    gh = 10 ** (-3 * per / SR / t60hi)
    w = 2 * np.pi * hi / SR
    a = np.clip((1 - gh / g) / (2 * (1 - np.cos(w))), 0, 0.25)
    D = per - 1.0 - 1.0  # ならしの 1 点と、補間の 1 点ぶんを引く
    N = int(np.floor(D))
    h = _loop_fir(D - N, g, a)
    den = np.zeros(N + len(h))
    den[0] = 1.0
    den[N:N + len(h)] -= h
    n = int(dur * SR)
    return ss.lfilter([1.0], den, fix_len(exc, n))


def _modes_ir(freqs, t60, gains, n, seed=3):
    rng = np.random.default_rng(seed)
    return modal(n, freqs, t60, np.array(gains) * rng.choice([-1, 1], len(gains)))


@functools.lru_cache(maxsize=8)
def _sha_body():
    # 皮 (猫・犬) を張った花梨の胴。低い所は空気、上は皮の節
    fr = [255, 398, 530, 655, 842, 1040, 1290, 1610, 2050, 2640, 3420, 4600]
    td = [.090, .080, .075, .070, .055, .048, .040, .034, .027, .021, .016, .011]
    ga = [.50, .85, 1.0, .80, .95, .75, .70, .60, .48, .36, .26, .15]
    h = _modes_ir(fr, td, ga, int(.12 * SR))
    h /= np.sqrt(np.sum(h ** 2))
    return h


def _loop_partials(z):
    """短い繰り返しの所を、倍音に分ける。→ (倍音の番号ごとの周波数, 複素数の大きさ)"""
    a, b = z.loop
    seg = z.x[a:b]
    n = len(seg)
    F = np.fft.rfft(seg) / n * 2
    f = np.fft.rfftfreq(n, 1 / z.sr)
    return f[1:], F[1:]


_parts = {}


def ring_on(z, p, dur, t60, bend=None, slope=1.1, fh=1800.0):
    """頭だけの録音を、弦らしく鳴り終わらせる。

    録音の終わりの波形を倍音に分け、それぞれを別の速さで消していく (高い倍音ほど早い)。
    山と谷も大きさもそのまま続くので、つなぎ目は聞こえない。
    """
    k = 2 ** ((p - z.key) / 12)  # 録音を何倍の速さで読むか
    n = int(dur * SR)
    rate = np.full(n, k * z.sr / SR)
    if bend is not None:
        rate = rate * 2 ** (bend[:n] / 12)
    pos = np.concatenate([[0.0], np.cumsum(rate[:-1])])  # 録音の中の位置 (標本)
    a, b = z.loop
    y = read(z.x[:b], pos)
    key = (z.name, a)
    if key not in _parts:
        _parts[key] = _loop_partials(z)
    f, A = _parts[key]
    xf = int(0.004 * z.sr)
    m0 = int(np.searchsorted(pos, a - xf))
    if m0 >= n - 8:
        return y
    q = (pos[m0:] - a) / z.sr  # 録音の時刻で、つなぎ目から何秒
    out = np.zeros(n - m0)
    real = f * k  # 鳴っている高さ
    keep = (real < 16000) & (np.abs(A) > np.abs(A).max() * 1e-4)
    t = np.maximum(q, 0) / k
    for fk, ak, rk in zip(f[keep], A[keep], real[keep]):
        td = t60 / (1 + (rk / fh) ** slope)
        w = 2 * np.pi * fk * q
        out += (ak.real * np.cos(w) - ak.imag * np.sin(w)) * np.exp(-6.908 * t / td)
    w = np.clip((pos[m0:] - (a - xf)) / xf, 0, 1)
    y[m0:] = y[m0:] * (1 - w) * (pos[m0:] < a) + out * w
    return y


@functools.lru_cache(maxsize=1)
def _sha_zones():
    from bank import gm
    return gm(106, sustained=False).z


def shamisen(p, d, v, a, rng):
    """三味線。撥が糸をはじくと同時に、皮をたたく。余韻は短い。

    頭は録音 (サウンドフォントの 0.2 秒ほどの粒)、余韻は倍音ごとに消していく。
    ' で押さえて止める、^ で糸をすり上げる、v で「ハジキ」(左手。撥の音なし)
    """
    p = p + rng.normal(0, 0.035)
    left = 'v' in a
    dur = min(max(d, 0.05) + 0.12, 1.8) if "'" not in a else 0.12
    n = int(dur * SR)
    zs = sorted(_sha_zones(), key=lambda z: abs(z.key - p))
    # いつも同じ録音にならないよう、ときどき隣の粒を使う
    z = zs[1] if abs(zs[1].key - p) < 4.2 and rng.random() < 0.3 else zs[0]
    m = np.arange(n) / SR
    bend = 0.10 * np.exp(-m / 0.018) * (0.4 + v)  # 強くはじくと、頭がわずかに高い
    if '^' in a:
        bend = bend - 2.0 * np.exp(-m / 0.05)
    t60 = float(np.interp(p, [48, 60, 72, 84], [2.0, 1.35, 0.85, 0.5]))
    s = ring_on(z, p, dur, t60, bend)
    s = s / (np.max(np.abs(s)) + 1e-9)
    # さわり: 糸が棹に触れて鳴るジーンという唸り。低い糸ほど強い
    e = onepole(np.abs(s), 18.0) + 0.02
    buzz = filt(np.tanh(4.0 * s / np.sqrt(e)), ('hp', max(1400, midi_hz(p) * 4), 0.7), ('lp', 6000, 0.7)) * np.sqrt(e)
    s = s + buzz * (1 - np.exp(-m / 0.04)) * float(np.interp(p, [50, 62, 74], [0.26, 0.15, 0.05]))
    if left:
        s = filt(s, ('lp', 2600, .6))
        s[:int(.004 * SR)] *= fade(int(.004 * SR))
    else:
        # 撥先が皮に当たる「ペシッ」。打つたびに少し違う
        k = int(0.006 * SR)
        hit = rng.standard_normal(k) * np.exp(-np.arange(k) / (0.0011 * SR))
        hit = ss.fftconvolve(fix_len(hit, n), _sha_body())[:n]
        s = s + hit / (np.max(np.abs(hit)) + 1e-9) * (0.10 + 0.42 * v ** 2)
    y = filt(s, ('hp', 140, .7), ('hs', 4200, .7, -7 + 9 * (v - .5)))
    r = int(min(0.06, dur * 0.35) * SR)
    y[-r:] *= fade(r)[::-1]
    return _norm(y)


def kane(p, d, v, a, rng):
    """当たり鉦 (摺り鉦)。' で手のひらを当てて止めた「チキ」。鹿の角の撞木で打つ"""
    f0 = midi_hz(p)
    mute = "'" in a
    n = int((0.16 if mute else 1.1) * SR)
    ra = np.array([1, 1.013, 1.547, 2.02, 2.034, 2.63, 3.17, 3.21, 3.92, 4.55, 5.31, 6.2, 7.1])
    ga = np.array([1, .7, .55, .9, .5, .7, .6, .45, .5, .35, .3, .2, .12]) * (1 + 0.25 * rng.standard_normal(13))
    td = np.array([.95, .9, .62, .70, .66, .5, .42, .4, .3, .25, .2, .16, .12])
    if mute:
        td = 0.05 + td * 0.07
    # 強く打つほど、上の節がよく鳴る
    ga = ga * undb(-(1 - v) * 9 * np.log2(ra + 1e-9))
    y = modal(n, f0 * ra * (1 + 0.0006 * rng.standard_normal(13)), td, ga, rng.random(13) * 6.28)
    y *= 1 - np.exp(-np.arange(n) / (0.00025 * SR))
    m = int(0.004 * SR)
    y[:m] += filt(rng.standard_normal(m), ('hp', 3000, .7)) * np.exp(-np.arange(m) / (0.0008 * SR)) * 0.7 * np.max(np.abs(y))
    r = int(0.02 * SR)
    y[-r:] *= fade(r)[::-1]
    return _norm(y, win=0.05)


def hyoshigi(p, d, v, a, rng):
    """拍子木。樫の角棒 2 本 (長さ 25 cm・3.5 cm 角なら、曲げの節は 2.1 kHz から)。詰まった木なので、0.1 秒で消える「チョン」"""
    f0 = midi_hz(p)
    n = int(0.35 * SR)
    y = np.zeros(n)
    k = 2093 / f0
    for s in (0, 1):  # 2 本の、わずかに違う木
        q = f0 * (1 + (0.006 if s else -0.005) + 0.002 * rng.standard_normal())
        ra = np.array([1, 2.32, 3.85, 5.5])
        td = np.array([.105, .042, .022, .013]) * k
        ga = np.array([1, .75, .5, .3]) * undb(-(1 - v) * 8 * np.arange(4) / 2)
        y += modal(n, q * ra, td, ga, rng.random(4) * 1.2)
    # 手の中の空洞と、握った手
    y += modal(n, [f0 * .31, f0 * .47, f0 * .62], [.030, .026, .022], [.45, .5, .35], rng.random(3))
    y *= 1 - np.exp(-np.arange(n) / (0.00012 * SR))
    m = int(0.003 * SR)
    y[:m] += filt(rng.standard_normal(m), ('hp', 900, .7)) * np.exp(-np.arange(m) / (0.0005 * SR)) * 1.6
    return _norm(y, win=0.03)
