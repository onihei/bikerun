"""音の計算の土台。numpy と scipy だけで動く。

配列はすべて float64。モノラルは (n,)、ステレオは (n, 2)。
「輪」と書いてある物は、曲の 1 周ぶんの配列を輪とみなして計算する (残響の尾や
フィルタの余韻が、周の終わりから頭へ回り込む)。
"""
import numpy as np
import scipy.fft as sfft
import scipy.signal as ss

SR = 44100


def db(x):
    return 20 * np.log10(np.maximum(np.abs(x), 1e-12))


def undb(d):
    return 10 ** (np.asarray(d) / 20)


def midi_hz(m):
    return 440.0 * 2 ** ((np.asarray(m, dtype=float) - 69) / 12)


def rms(x):
    return float(np.sqrt(np.mean(np.square(x)) + 1e-30))


# ---- 読み出し (音の高さを変えて鳴らす) ----

_PH = 1024
_TAP = 16
_k = np.arange(_TAP) - (_TAP // 2 - 1)
_f = np.arange(_PH + 1)[:, None] / _PH
_u = _k[None, :] - _f
_SINC = np.sinc(_u) * np.i0(7.5 * np.sqrt(np.clip(1 - (_u / (_TAP / 2)) ** 2, 0, 1))) / np.i0(7.5)
_SINC /= _SINC.sum(1, keepdims=True)


def read(x, pos):
    """x の中の、小数の位置 pos を読む (窓付き sinc)。外は 0"""
    n = len(x)
    out = np.zeros(len(pos))
    ok = (pos > -_TAP) & (pos < n + _TAP)
    if not ok.any():
        return out
    p = pos[ok]
    i = np.floor(p).astype(np.int64)
    ph = (p - i) * _PH
    a = ph.astype(np.int64)
    w = (ph - a)[:, None]
    tab = _SINC[a] * (1 - w) + _SINC[np.minimum(a + 1, _PH)] * w
    pad = _TAP * 2
    xp = np.concatenate([np.zeros(pad), x, np.zeros(pad)])
    idx = np.clip(i[:, None] + _k[None, :] + pad, 0, len(xp) - 1)
    out[ok] = np.einsum('ij,ij->i', xp[idx], tab)
    return out


def resample(x, src, dst):
    if src == dst:
        return x
    g = np.gcd(int(src), int(dst))
    return ss.resample_poly(x, int(dst) // g, int(src) // g, axis=0)


# ---- フィルタ ----


def _biquad(kind, f, q=0.7071, gain=0.0, sr=SR):
    """RBJ の 2 次フィルタ。gain は dB"""
    f = float(np.clip(f, 5, sr * 0.49))
    A = 10 ** (gain / 40)
    w = 2 * np.pi * f / sr
    c, s = np.cos(w), np.sin(w)
    al = s / (2 * q)
    if kind == 'lp':
        b = [(1 - c) / 2, 1 - c, (1 - c) / 2]
        a = [1 + al, -2 * c, 1 - al]
    elif kind == 'hp':
        b = [(1 + c) / 2, -(1 + c), (1 + c) / 2]
        a = [1 + al, -2 * c, 1 - al]
    elif kind == 'bp':
        b = [al, 0, -al]
        a = [1 + al, -2 * c, 1 - al]
    elif kind == 'notch':
        b = [1, -2 * c, 1]
        a = [1 + al, -2 * c, 1 - al]
    elif kind == 'pk':
        b = [1 + al * A, -2 * c, 1 - al * A]
        a = [1 + al / A, -2 * c, 1 - al / A]
    elif kind == 'ls':
        r = 2 * np.sqrt(A) * al
        b = [A * ((A + 1) - (A - 1) * c + r), 2 * A * ((A - 1) - (A + 1) * c), A * ((A + 1) - (A - 1) * c - r)]
        a = [(A + 1) + (A - 1) * c + r, -2 * ((A - 1) + (A + 1) * c), (A + 1) + (A - 1) * c - r]
    elif kind == 'hs':
        r = 2 * np.sqrt(A) * al
        b = [A * ((A + 1) + (A - 1) * c + r), -2 * A * ((A - 1) + (A + 1) * c), A * ((A + 1) + (A - 1) * c - r)]
        a = [(A + 1) - (A - 1) * c + r, 2 * ((A - 1) - (A + 1) * c), (A + 1) - (A - 1) * c - r]
    else:
        raise ValueError(kind)
    a0 = a[0]
    return np.array([[b[0] / a0, b[1] / a0, b[2] / a0, 1.0, a[1] / a0, a[2] / a0]])


def eq(*bands, sr=SR):
    """eq(('hp', 60), ('pk', 2500, 0.8, -3), ('hs', 9000, 0.7, -4)) → sos"""
    out = []
    for b in bands:
        kind, f = b[0], b[1]
        if kind in ('hp4', 'lp4'):
            for q in (0.5412, 1.3066):
                out.append(_biquad(kind[:2], f, q, 0, sr))
            continue
        q = b[2] if len(b) > 2 else 0.7071
        g = b[3] if len(b) > 3 else 0.0
        out.append(_biquad(kind, f, q, g, sr))
    return np.vstack(out)


def filt(x, *bands, sr=SR):
    return ss.sosfilt(eq(*bands, sr=sr), x, axis=0)


def circ_filt(x, *bands, sr=SR):
    """輪として、フィルタをかける"""
    sos = eq(*bands, sr=sr)
    n = len(x)
    lead = min(n, sr * 2)
    y = ss.sosfilt(sos, np.concatenate([x[-lead:], x]), axis=0)
    return y[lead:]


def onepole(x, fc, sr=SR):
    a = np.exp(-2 * np.pi * fc / sr)
    return ss.lfilter([1 - a], [1, -a], x, axis=0)


def tilt_dyn(x, bright, fc=1800.0):
    """明るさを時間で動かす。bright は dB (高い側の持ち上げ・押さえ)"""
    lo = onepole(onepole(x, fc), fc)
    return lo + (x - lo) * undb(bright)


def linphase(x, freqs, gains_db, taps=1023):
    """周波数と dB の折れ線で決める、位相のずれないフィルタ (輪ではない)"""
    h = ss.firwin2(taps, np.asarray(freqs) / (SR / 2), undb(gains_db))
    if x.ndim == 1:
        return ss.fftconvolve(x, h, mode='same')
    return np.stack([ss.fftconvolve(x[:, c], h, mode='same') for c in range(x.shape[1])], 1)


# ---- 輪の畳み込み ----


def circ_conv(x, h):
    """輪 x に、短い応答 h をかける。モノラル x × ステレオ h → ステレオ"""
    n = len(x)
    if len(h) > n:
        pad = n - len(h) % n if len(h) % n else 0
        h = np.concatenate([h, np.zeros((pad,) + h.shape[1:])]).reshape((-1, n) + h.shape[1:]).sum(0)
    X = sfft.rfft(x, axis=0, workers=2)
    if h.ndim == 1:
        H = sfft.rfft(h, n, workers=2)
        return sfft.irfft(X * (H if x.ndim == 1 else H[:, None]), n, axis=0, workers=2)
    H = sfft.rfft(h, n, axis=0, workers=2)
    if x.ndim == 1:
        X = X[:, None]
    return sfft.irfft(X * H, n, axis=0, workers=2)


def add_circ(buf, y, at):
    """輪 buf の at から y を足す。端を越えた分は頭へ"""
    n = len(buf)
    at = int(at) % n
    i = 0
    while i < len(y):
        m = min(len(y) - i, n - at)
        buf[at:at + m] += y[i:i + m]
        i += m
        at = 0


def add_at(buf, y, at):
    """ふつうに足す。はみ出した分は捨てる"""
    at = int(at)
    if at < 0:
        y = y[-at:]
        at = 0
    m = min(len(y), len(buf) - at)
    if m > 0:
        buf[at:at + m] += y[:m]


# ---- 飽和・音量 ----


def saturate(x, drive=1.0, bias=0.0, over=4):
    """真空管・テープふうの、やわらかいつぶれ。小さい音はそのまま通る"""
    up = ss.resample_poly(x, over, 1, axis=0)
    y = np.tanh(up * drive + bias) - np.tanh(bias)
    y /= drive * (1 - np.tanh(bias) ** 2)
    return ss.resample_poly(y, 1, over, axis=0)[:len(x)]


def circ_saturate(x, drive=1.0, bias=0.0, over=4):
    p = 512
    y = saturate(np.concatenate([x[-p:], x, x[:p]]), drive, bias, over)
    return y[p:p + len(x)]


def kweight(x, sr=SR):
    """BS.1770 の耳の重み。sr が 44.1 kHz でも合うように、設計し直す"""
    f0, g, q = 1681.974450955533, 3.999843853973347, 0.7071752369554196
    k = np.tan(np.pi * f0 / sr)
    vh = 10 ** (g / 20)
    vb = vh ** 0.4996667741545416
    a0 = 1 + k / q + k * k
    b1 = np.array([(vh + vb * k / q + k * k) / a0, 2 * (k * k - vh) / a0, (vh - vb * k / q + k * k) / a0])
    a1 = np.array([1, 2 * (k * k - 1) / a0, (1 - k / q + k * k) / a0])
    f0, q = 38.13547087602444, 0.5003270373238773
    k = np.tan(np.pi * f0 / sr)
    a0 = 1 + k / q + k * k
    b2 = np.array([1, -2, 1])
    a2 = np.array([1, 2 * (k * k - 1) / a0, (1 - k / q + k * k) / a0])
    y = ss.lfilter(b1, a1, x, axis=0)
    return ss.lfilter(b2, a2, y, axis=0)


def lufs(x, sr=SR, gate=True):
    """BS.1770-4 の、まとめた大きさ"""
    x = x if x.ndim == 2 else x[:, None]
    y = kweight(x, sr)
    n, hop = int(0.4 * sr), int(0.1 * sr)
    if len(y) < n:
        y = np.concatenate([y, np.zeros((n - len(y), y.shape[1]))])
    c = np.concatenate([np.zeros((1, y.shape[1])), np.cumsum(y ** 2, 0)])
    st = np.arange(0, len(y) - n + 1, hop)
    z = ((c[st + n] - c[st]) / n).sum(1)
    l = -0.691 + 10 * np.log10(z + 1e-15)
    if not gate:
        return float(-0.691 + 10 * np.log10(np.mean(z) + 1e-15))
    z1 = z[l > -70]
    if not len(z1):
        return -99.0
    rel = -0.691 + 10 * np.log10(np.mean(z1)) - 10
    z2 = z[(l > -70) & (l > rel)]
    return float(-0.691 + 10 * np.log10(np.mean(z2) + 1e-15))


def momentary(x, sr=SR, win=0.4, hop=0.1):
    x = x if x.ndim == 2 else x[:, None]
    y = kweight(x, sr)
    n, h = int(win * sr), int(hop * sr)
    c = np.concatenate([np.zeros((1, y.shape[1])), np.cumsum(y ** 2, 0)])
    st = np.arange(0, max(1, len(y) - n + 1), h)
    e = np.minimum(st + n, len(y))
    return -0.691 + 10 * np.log10(((c[e] - c[st]) / n).sum(1) + 1e-15)


def true_peak(x, over=4):
    y = ss.resample_poly(x, over, 1, axis=0)
    return float(np.max(np.abs(y)) + 1e-12)


def _smooth_gain(want, attack, release, sr):
    """かかり始めは attack、戻りは release。want は dB (0 以下)。粗い刻みで計算する"""
    a = np.exp(-1 / (attack * sr))
    r = np.exp(-1 / (release * sr))
    out = np.empty_like(want)
    g = want[0]
    for i, w in enumerate(want):
        k = a if w < g else r
        g = k * g + (1 - k) * w
        out[i] = g
    return out


def comp_gain(x, thresh, ratio, attack=0.02, release=0.2, knee=6.0, circ=False, win=0.01):
    """圧縮の利得 (倍率) を、音と同じ長さで返す。x は合計の音。何本にも同じ利得をかけられる"""
    hop = 32
    p = (x ** 2).mean(1) if x.ndim == 2 else x ** 2
    n = len(p)
    m = int(np.ceil(n / hop))
    p = np.concatenate([p, np.zeros(m * hop - n)]).reshape(m, hop).mean(1)
    a = np.exp(-hop / (win * SR))
    rep = 3 if circ else 1
    pr = np.tile(p, rep)
    lev = 10 * np.log10(ss.lfilter([1 - a], [1, -a], pr) + 1e-15)
    o = lev - thresh
    over = np.where(o <= -knee / 2, 0, np.where(o >= knee / 2, o, (o + knee / 2) ** 2 / (2 * knee)))
    g = _smooth_gain(-over * (1 - 1 / ratio), attack, release, SR / hop)
    if circ:
        g = g[m:2 * m]
        t = np.arange(n) / hop
        return undb(np.interp(t, np.arange(m + 1), np.append(g, g[0])))
    return undb(np.interp(np.arange(n) / hop, np.arange(m), g))


def limit_gain(x, ceil_db, look=0.004, release=0.09, circ=False):
    """真のピークを ceil_db で止める利得。先読みで、角を丸めてから下げる"""
    c = undb(ceil_db)
    n = len(x)
    y = np.abs(ss.resample_poly(x, 4, 1, axis=0))
    y = y.max(1) if y.ndim == 2 else y
    y = y[:n * 4].reshape(-1, 4).max(1)
    need = np.minimum(1.0, c / np.maximum(y, 1e-9))
    w = int(look * SR)
    if circ:
        ext = np.concatenate([need[-SR:], need, need[:SR]])
    else:
        ext = np.concatenate([np.ones(SR), need, np.ones(SR)])
    import scipy.ndimage as ndi
    m = ndi.minimum_filter1d(ext, 2 * w + 1)
    # 戻りはゆっくり (後ろへ向けた 1 次の追いかけ)
    hop = 16
    k = len(m) // hop
    mm = m[:k * hop].reshape(k, hop).min(1)
    r = np.exp(-hop / (release * SR))
    out = np.empty(k)
    g = 1.0
    for i, v in enumerate(mm):
        g = min(v, 1 - (1 - g) * r)
        out[i] = g
    gg = np.interp(np.arange(len(ext)), np.arange(k) * hop + hop / 2, out)
    gg = np.minimum(gg, m)
    h = np.hanning(2 * w + 1)
    gg = ss.fftconvolve(gg, h / h.sum(), mode='same')
    return np.minimum(gg[SR:SR + n], 1.0)


# ---- 形 ----


def fade(n):
    return 0.5 - 0.5 * np.cos(np.pi * (np.arange(n) + 0.5) / max(n, 1))


def taper(x, a=0.001, r=0.01):
    """頭と尻のプツッを取る"""
    y = np.array(x, dtype=float)
    na, nr = max(1, int(a * SR)), max(1, int(r * SR))
    na, nr = min(na, len(y)), min(nr, len(y))
    fa, fr = fade(na), fade(nr)[::-1]
    if y.ndim == 2:
        fa, fr = fa[:, None], fr[:, None]
    y[:na] *= fa
    y[-nr:] *= fr
    return y


def curve(n, pts):
    """(秒, 値) の折れ線"""
    t = np.arange(n) / SR
    return np.interp(t, [p[0] for p in pts], [p[1] for p in pts])


def smooth_noise(n, rate, rng):
    """なめらかな揺らぎ (−1〜1 くらい)。rate は 1 秒あたりの節の数"""
    m = int(n / SR * rate) + 4
    k = rng.standard_normal(m)
    x = np.arange(n) / SR * rate
    i = x.astype(int)
    f = x - i
    f = f * f * (3 - 2 * f)
    return k[i] * (1 - f) + k[i + 1] * f


def modal(n, freqs, decays, amps, phases=None, sr=SR):
    """固有の振動の足し合わせ。decays は 60 dB 落ちるまでの秒"""
    t = np.arange(n) / sr
    y = np.zeros(n)
    for i, (f, d, a) in enumerate(zip(freqs, decays, amps)):
        if f >= sr * 0.48 or a == 0:
            continue
        m = min(n, int(d * 1.4 * sr) + 1)
        p = 0.0 if phases is None else phases[i]
        y[:m] += a * np.exp(-6.908 * t[:m] / d) * np.sin(2 * np.pi * f * t[:m] + p)
    return y


def fix_len(x, n):
    if len(x) >= n:
        return x[:n]
    return np.concatenate([x, np.zeros((n - len(x),) + x.shape[1:])])
