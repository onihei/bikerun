"""効果音の道具: 録音の切り出し・伸び縮み・継ぎ目消し・粒の並べ方・仕上げ"""
import functools

import numpy as np
import scipy.signal as ss

import found as F
import room
from dsp import SR, add_at, add_circ, circ_conv, db, fade, filt, fix_len, limit_gain, momentary, read, rms, saturate, true_peak, undb

# ---- 切り出し ----


@functools.lru_cache(maxsize=64)
def _raw(i):
    return F.load(i)


def C(i, a=0.0, b=None, semi=0.0):
    """録音 i の a〜b 秒を、semi 半音ずらして (そのぶん長さも変わる) 44.1 kHz で"""
    x, sr = _raw(i)
    lo = max(0, int(a * sr))
    x = x[lo:int(b * sr) if b else None]
    k = 2 ** (semi / 12) * sr / SR
    n = int(len(x) / k) - 1
    if semi > 1:  # 上げるときは、折り返しを先に落とす
        x = ss.sosfiltfilt(ss.butter(6, min(.95, .95 / 2 ** (semi / 12)), output='sos'), x)
    return read(x, np.arange(n) * k)


def N(y, g=0.0, win=.04):
    """いちばん大きい所の実効値を −20 dB にそろえてから、g dB"""
    w = min(len(y), int(win * SR))
    e = np.sqrt(np.convolve(y ** 2, np.ones(w) / w, 'same').max() + 1e-15)
    return y * undb(-20 + g) / e


def cut(y, a=.001, r=.02):
    """頭と尻をなめらかに"""
    y = np.array(y, float)
    na, nr = min(len(y) // 2, max(2, int(a * SR))), min(len(y) // 2, max(2, int(r * SR)))
    y[:na] *= fade(na)
    y[-nr:] *= fade(nr)[::-1]
    return y


def env(y, *pts):
    """(秒, 倍率) の折れ線で、強弱をつける"""
    t = np.arange(len(y)) / SR
    return y * np.interp(t, [p[0] for p in pts], [p[1] for p in pts])


def decay(y, t60, hold=0.0):
    t = np.maximum(0, np.arange(len(y)) / SR - hold)
    return y * np.exp(-6.908 * t / t60)


def mixat(sec, *items):
    """(秒, 波形[, dB]) を重ねる"""
    buf = np.zeros(int(sec * SR))
    for it in items:
        add_at(buf, it[1] * undb(it[2] if len(it) > 2 else 0), int(round(it[0] * SR)))
    return buf


def warp(y, rate):
    """読む速さを変える (rate: 標本ごとの倍率)。テープが遅れたり速まったりする"""
    pos = np.concatenate([[0.0], np.cumsum(rate[:-1])])
    return read(y, pos[pos < len(y) - 1])


def stretch(x, r, win=.030, seek=.010):
    """高さを変えずに r 倍に伸ばす (WSOLA)"""
    w, h, s = int(win * SR), int(win * SR) // 2, int(seek * SR)
    n = int(len(x) * r)
    out, nm = np.zeros(n + w), np.zeros(n + w)
    k = np.hanning(w)
    y = np.concatenate([np.zeros(s), x, np.zeros(w + 2 * s + h)])
    prev = None
    for t in range(0, n, h):
        p = int(t / r) + s
        if prev is not None:
            ref = y[prev + h:prev + h + w]
            c = ss.correlate(y[p - s:p + s + w], ref, 'valid')
            e = np.sqrt(np.convolve(y[p - s:p + s + w] ** 2, np.ones(w), 'valid')) + 1e-9
            p = p - s + int(np.argmax(c / e))
        p = min(p, len(y) - w - h - 1)
        out[t:t + w] += y[p:p + w] * k
        nm[t:t + w] += k
        prev = p
    return (out / np.maximum(nm, .3))[:n]


def hush(x, noise, amt=1.6, floor=.12):
    """録音の地の雑音を引く。noise は静かな所の切れ端"""
    f, t, S = ss.stft(x, SR, nperseg=1024, noverlap=768)
    _, _, Z = ss.stft(noise, SR, nperseg=1024, noverlap=768)
    p = np.mean(np.abs(Z) ** 2, 1, keepdims=True)
    import scipy.ndimage as ndi
    e = ndi.uniform_filter(np.abs(S) ** 2, (3, 3))
    g = np.sqrt(np.clip(1 - amt * p / (e + 1e-15), floor ** 2, 1))
    return fix_len(ss.istft(S * g, SR, nperseg=1024, noverlap=768)[1], len(x))


def air(y, rm='yard', dist=3.0, wet=0.0, tail=0.0, circ=False):
    """その場の響きを付ける (モノラル)"""
    h = room.ir(0.0, round(float(dist), 2), rm, float(wet)).mean(1)
    if circ:
        return circ_conv(y, h)
    return ss.fftconvolve(np.concatenate([y, np.zeros(int(tail * SR))]), h)[:len(y) + int(tail * SR)]


# ---- 継ぎ目なし ----


def loopy(x, n, xf=.30):
    """長めの録音から、n 標本の輪を作る。尻を頭に重ねる"""
    m = int(xf * SR)
    assert len(x) >= n + m, (len(x), n + m)
    y = x[:n].copy()
    k = np.arange(m) / m
    a, b = np.sin(k * np.pi / 2), np.cos(k * np.pi / 2)  # 雑音どうしなので、力の和をそろえる
    y[:m] = x[:m] * a + x[n:n + m] * b
    return y


def circle(n, *items):
    """輪に、粒を並べる。(秒, 波形[, dB])"""
    buf = np.zeros(n)
    for it in items:
        add_circ(buf, it[1] * undb(it[2] if len(it) > 2 else 0), int(round(it[0] * SR)))
    return buf


def flat(x, amt=.7, win=.25):
    """ゆっくりした大きさのむらをならす (輪)"""
    w = int(win * SR)
    k = np.hanning(w)
    e = np.sqrt(circ_conv(x ** 2, k / k.sum()).clip(1e-12))
    # circ_conv は後ろへずれるので、半分もどす
    e = np.roll(e, -w // 2)
    return x * (rms(x) / e) ** amt


# ---- 仕上げ ----


def onset(y, th=.05):
    """音の立ち上がり (山の th 倍を初めて越える所)"""
    a = np.abs(y)
    return int(np.argmax(a > a.max() * th))


def loud(y, win=.1):
    """いちばん大きく聞こえる 0.1 秒の大きさ (LUFS)"""
    if len(y) < int(win * SR):
        y = np.pad(y, (0, int(win * SR) - len(y)))
    return float(momentary(y, win=win, hop=.0125).max())


def finish(y, lv, *, ceil=-2.6, win=.1, tail=.02, sec=None, drive=0.0, push=7.0, loop=False, th=.05):
    """lv: 聞こえてほしい大きさ。山が ceil を越える分は、短く押さえる (push dB まで。それ以上なら大きさをあきらめる)"""
    y = np.array(y, float)
    if loop:
        y = y - y.mean()
    else:
        y = filt(y, ('hp', 28, .7))
        y = y[max(0, onset(y, th) - int(.0010 * SR)):]
        if sec:
            y = fix_len(y, int(round(sec * SR))).copy()
        r = min(int(tail * SR), len(y) // 2)
        y[-r:] *= fade(r)[::-1]
        a = int(.0007 * SR)
        y[:a] *= fade(a)
    if drive:
        k = .5 / max(np.max(np.abs(y)), 1e-9)
        y = (saturate(np.concatenate([y[-512:], y, y[:512]]) * k, drive)[512:512 + len(y)] if loop else saturate(y * k, drive)) / k
    for _ in range(4):
        y = y * undb(lv - loud(y, win))
        over = float(db(true_peak(y[:, None]))) - ceil
        if over > push:
            y = y * undb(-(over - push))
        g = limit_gain(y[:, None], ceil, look=.0015, release=.05, circ=loop)
        y = y * g
        if over <= .05 or over > push:
            break
    p = float(db(true_peak(y[:, None])))
    if p > ceil:
        y = y * undb(ceil - p)
    if loop:
        y = y - y.mean()
    else:
        h = np.hanning(len(y))
        y = y - y.sum() * h / h.sum()
    return y
