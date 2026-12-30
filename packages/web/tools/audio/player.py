"""譜面の音を、人が弾いたように鳴らす。

時刻は秒。書き込み先は 1 周ぶんの輪 (dsp.add_circ)。circ=False なら、ふつうの 1 本の帯。
強さ v は 0〜1。記号 (art) は score.py を見る。
"""
import numpy as np
import scipy.signal as ss

from dsp import SR, add_at, add_circ, eq, fade, midi_hz, onepole, read, smooth_noise, undb


class Ev:
    __slots__ = ('t', 'd', 'p', 'v', 'a')

    def __init__(self, t, d, p, v, a=''):
        self.t, self.d, self.p, self.v, self.a = t, d, p, v, a


def vel(v, span=20.0):
    """強さ → 倍率。1 で 0 dB、0.5 で −10 dB"""
    return undb(-span * (1 - v))


def _wave(z, need, start):
    """粒の波形。繰り返しの印がある物は、要る長さまで伸ばす"""
    x = z.x
    if z.loop and start + need > z.loop[1] - 8:
        a, b = z.loop
        if b - a > 8:
            n = int(np.ceil((start + need - b) / (b - a))) + 2
            x = np.concatenate([x[:b], np.tile(x[a:b], max(1, n))])
    return x


def _rd(z, p, start, mult):
    """粒 z を、高さ p・揺れ mult で、start から読む"""
    ratio = 2 ** ((p - z.key) / 12) * z.sr / SR
    pos = start + np.concatenate([[0.0], np.cumsum(ratio * mult[:-1])])
    return read(_wave(z, pos[-1] - start + 32, start), pos) * z.lev


def put(buf, y, t, circ):
    (add_circ if circ else add_at)(buf, y, round(t * SR))


def _level(y, skip, amount, target=0.1):
    """録音ごとの息の揺れをならす。amount 1 で完全に平ら"""
    w = int(0.05 * SR)
    p = np.convolve(y ** 2, np.ones(w) / w, mode='same')
    e = np.sqrt(p + 1e-10)
    g = (target / e) ** amount
    k = min(skip, len(y) - 1)
    g[:k] = g[k]
    return y * np.clip(g, 0.25, 4.0)


def line(buf, evs, inst, rng, *, circ=True, vib=(5.6, 16.0, 0.22, 0.05), slur=0.042, rel=0.07, attack=0.004,
         shape=1.0, tilt=9.0, stac=None, stac_below=0.17, scoop=150.0, drift=3.5, early=0.045, bias=0.0,
         even=0.6, hpf=0.72, mixat=(0.050, 0.105), fall=420.0, layer=None):
    """吹く・こする楽器の 1 声。前の音と「~」でつながれば、舌を突かずに指だけで移る。

    頭は「短く吹いた録音」、伸ばす所は「長く吹いた録音」を、山と谷をそろえてつなぐ。
    vib: 速さ Hz・深さ (100 分の 1 半音)・かかり始めるまでの秒・音量の揺れ
    shape: 音の中の強弱 (ふくらみと、尻のしぼみ) の深さ
    even: 録音ごとの大きさのばらつきを、どれだけならすか
    """
    prev = None
    n = len(evs)
    for i, e in enumerate(evs):
        a = e.a
        nxt = evs[i + 1] if i + 1 < n else None
        tied_in = prev is not None and '~' in prev[0].a and e.t - (prev[0].t + prev[0].d) < 0.06
        tied_out = nxt is not None and '~' in a and nxt.t - (e.t + e.d) < 0.06
        end = (nxt.t + slur / 2) if tied_out else (e.t + e.d)
        dur = end - e.t
        same = prev is not None and abs(prev[0].p - e.p) < 0.5
        lv = e.v if layer is None else layer
        short = stac is not None and not tied_in and not tied_out and dur < stac_below
        z = inst.pick(e.p + bias, lv, avoid=prev[1] if same else None)
        zs = stac.pick(e.p + bias, e.v, avoid=prev[2] if same else None) if stac is not None and not tied_in else None
        zh = zs or z
        kh = 2 ** ((e.p - zh.key) / 12)  # 1 秒あたり、録音の何秒ぶん進むか
        if tied_in:
            t0 = e.t - slur / 2
        else:
            lead = min((zh.pat - zh.on) / zh.sr / kh, early)
            t0 = e.t - lead
        r = slur if tied_out else rel
        if short:
            r = max(rel, 0.09)
        m = max(8, int((end - t0) * SR) + int(r * SR))
        t = np.arange(m) / SR
        rt = t - (e.t - t0)  # 拍の頭から測った時刻
        c = drift * smooth_noise(m, 2.2, rng)
        # 頭のしゃくり
        if '^' in a:
            c -= scoop * np.exp(-np.maximum(rt, 0) / 0.045)
        elif not tied_in:
            c -= 16 * np.exp(-np.maximum(rt, 0) / 0.025)
        # つなぎ目で、前の高さから滑り込む・次の高さへ滑り出す
        if tied_in:
            gap = (prev[0].p - e.p) * 100
            k = min(1.0, 220.0 / max(abs(gap), 1))
            c += gap * k * 0.5 * (1 - np.tanh((rt + slur * 0.08) / (slur * 0.20))) * (rt < slur * 2)
        if tied_out:
            gap = (nxt.p - e.p) * 100
            k = min(1.0, 220.0 / max(abs(gap), 1))
            q = t - (nxt.t - t0)
            c += gap * k * 0.5 * (1 + np.tanh((q - slur * 0.08) / (slur * 0.20))) * (q > -slur * 2)
        if 'v' in a:  # 落とし
            q = np.clip((t - (end - t0) + 0.16) / 0.20, 0, 1.4)
            c -= fall * q ** 1.7
        if '/' in a:  # せり上げ
            q = np.clip((t - (end - t0) + 0.18) / 0.20, 0, 1.2)
            c += 300 * q ** 1.6
        am = np.ones(m)
        if vib and dur > 0.26 and '=' not in a:
            f, dep, wait, am_d = vib
            if '%' in a:
                dep, wait = dep * 1.7, wait * 0.5
            on = np.clip((rt - wait) / 0.28, 0, 1) * min(1.0, dur / 0.55)
            ph = 2 * np.pi * np.cumsum(f * (1 + 0.05 * smooth_noise(m, 2.0, rng))) / SR + rng.random() * 6.28
            c += dep * on * np.sin(ph)
            am = 1 + am_d * on * np.sin(ph + 0.6)
        mult = 2 ** (c / 1200)
        if tied_in:
            y = _rd(z, e.p, z.on + (0.13 + 0.10 * rng.random()) * z.sr, mult)
        else:
            y = _rd(zh, e.p, max(0.0, zh.pat - lead * zh.sr * kh), mult)
            if zs is not None and not short:
                # 伸ばす録音の、山と谷がそろう所を探してつなぐ
                i0, i1 = int((e.t - t0 + mixat[0]) * SR), int((e.t - t0 + mixat[1]) * SR)
                i1 = min(i1, m)
                if i1 - i0 > 64:
                    k2 = 2 ** ((e.p - z.key) / 12) * z.sr / SR
                    st0 = z.on + (0.16 + 0.12 * rng.random()) * z.sr
                    per = z.sr / midi_hz(z.key)
                    ref = y[i0:i1]
                    best, bs = st0, -1e9
                    off = np.concatenate([[0.0], np.cumsum(k2 * mult[:i1 - 1])])[i0:i1]
                    for q in np.arange(24) / 24 * per:
                        cand = read(z.x, st0 + q + off)
                        sc = float(np.dot(ref, cand)) / (np.linalg.norm(cand) + 1e-9)
                        if sc > bs:
                            best, bs = st0 + q, sc
                    y2 = _rd(z, e.p, best, mult)
                    w = np.clip((np.arange(m) - i0) / (i1 - i0), 0, 1)
                    # 大きさもそろえてから
                    ga = np.linalg.norm(ref) / (np.linalg.norm(y2[i0:i1]) + 1e-9)
                    gg = np.clip(ga, 0.5, 2.0) ** (1 - w)
                    y = y * np.cos(w * np.pi / 2) ** 2 + y2 * gg * np.sin(w * np.pi / 2) ** 2
        if hpf:
            y = ss.sosfilt(eq(('hp4', max(30.0, hpf * midi_hz(e.p)))), y)
        if even:
            y = _level(y, int((e.t - t0 + 0.05) * SR) if not tied_in else 0, even if not short else even * 0.5)
        # 強弱
        body = np.clip(rt / max(dur, 1e-3), 0, 1.2)
        if dur > 0.5:
            sw = -2.2 * np.exp(-((body - 0.16) / 0.10) ** 2) + 1.6 * np.exp(-((body - 0.55) / 0.25) ** 2) - 3.0 * np.clip((body - 0.72) / 0.28, 0, 1) ** 1.5
        else:
            sw = -2.6 * np.clip(body, 0, 1)
        if '>' in a:
            sw = sw + 3.0 * np.exp(-np.maximum(rt, 0) / 0.07)
        if '<' in a:
            sw = sw + 8.0 * (np.clip(body, 0, 1) - 0.8)
        g = undb(shape * sw) * am
        fi = max(2, int((slur if tied_in else attack) * SR))
        fi = min(fi, m)
        g[:fi] *= np.sin(0.5 * np.pi * (np.arange(fi) + 0.5) / fi) if tied_in else fade(fi)
        fo = min(int(r * SR), m)
        g[m - fo:] *= np.cos(0.5 * np.pi * (np.arange(fo) + 0.5) / fo) if tied_out else fade(fo)[::-1] ** 1.3
        # 強く吹くほど明るい。音の中でも、しぼむと暗くなる
        br = tilt * (e.v - 0.72) + 0.55 * shape * sw
        lo = onepole(onepole(y, 1700.0), 1700.0)
        y = (lo + (y - lo) * undb(np.clip(br, -14, 7))) * g * vel(e.v)
        put(buf, y, t0, circ)
        prev = (e, z, zs)


def struck(buf, evs, inst, rng, *, circ=True, damp=0.09, let=False, tilt=8.0, cents=4.0, early=0.012, body=None,
           cut=None, layer=None, attack=0.0008, bend=None):
    """はじく・たたく楽器。let=True なら、鳴り終わるまで伸ばす。

    cut: 同じ物を次にたたいたとき、前の余韻を止めるまでの秒
    bend: (半音, 秒) 頭の高さのずれと、戻る速さ (太鼓の皮)
    """
    last = None
    for i, e in enumerate(evs):
        z = inst.pick(e.p, e.v if layer is None else layer, avoid=last)
        last = z
        ratio = 2 ** ((e.p + rng.normal(0, cents / 100) - z.key) / 12) * z.sr / SR
        k = ratio * SR / z.sr
        lead = min((z.pat - z.on) / z.sr / k, early)
        start = max(0.0, z.pat - lead * z.sr * k)
        full = (len(z.x) - start - 2) / ratio / SR if not z.loop else 1e9
        d = full if let and full < 1e8 else min(full, lead + max(0.03, e.d) + damp)
        if "'" in e.a:
            d = min(d, lead + 0.07 + damp)
        if cut is not None:
            for f in evs[i + 1:i + 6]:
                if abs(f.p - e.p) < 0.3 and f.t > e.t:
                    d = min(d, f.t - e.t + lead + cut)
                    break
        m = max(16, int(d * SR))
        rate = np.full(m, ratio)
        if 'v' in e.a:
            q = np.clip((np.arange(m) / SR - (d - 0.22)) / 0.22, 0, 1)
            rate = rate * 2 ** (-3.2 * q ** 1.6 / 12)
        if '^' in e.a:
            rate = rate * 2 ** (-1.4 * np.exp(-np.arange(m) / SR / 0.05) / 12)
        if bend:
            rate = rate * 2 ** (bend[0] * np.exp(-np.arange(m) / SR / bend[1]) / 12)
        pos = start + np.concatenate([[0.0], np.cumsum(rate[:-1])])
        y = read(_wave(z, pos[-1] - start + 32, start), pos) * z.lev
        f = min(int((damp if d < full else 0.02) * SR), m)
        y[m - f:] *= fade(f)[::-1] ** 1.5
        h = min(max(2, int(attack * SR)), m)
        y[:h] *= fade(h)
        br = tilt * (e.v - 0.75)
        lo = onepole(y, 2000.0)
        y = (lo + (y - lo) * undb(np.clip(br, -12, 5))) * vel(e.v)
        if body is not None:
            y = body(y, e, rng)
        put(buf, y, e.t - lead, circ)


def synth(buf, evs, make, rng, *, circ=True):
    """物理の模型 (phys.py) で鳴らす。make(高さ, 長さ, 強さ, 記号, rng) → 波形 (頭が拍)"""
    for e in evs:
        y = make(e.p, e.d, e.v, e.a, rng)
        put(buf, y * vel(e.v), e.t, circ)
