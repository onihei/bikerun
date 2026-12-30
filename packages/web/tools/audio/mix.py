"""曲を組み立てる。奏者ごとの揺らぎ・置き場所・大きさを決めて、3 本 (base / lead / hot) に混ぜる。

大きさは「倍率」ではなく「どのくらいの大きさに聞こえてほしいか (LUFS)」で書く。鳴らしてから測って合わせる。
"""
import multiprocessing as mp
import zlib
from concurrent.futures import ProcessPoolExecutor

import numpy as np

import band
import player
import room
from dsp import SR, circ_filt, circ_saturate, comp_gain, db, limit_gain, lufs, momentary, read, rms, true_peak, undb
from score import swing as sw

STEMS = ('base', 'lead', 'hot')


def loop_samples(sec):
    """1 周の長さ。44.1 kHz でも 48 kHz でも、半端の出ない数にする"""
    return int(round(sec * SR / 147)) * 147


def periodic_noise(n, rate, rng):
    """1 周で元に戻る、なめらかな揺らぎ"""
    m = max(4, int(round(n / SR * rate)))
    k = rng.standard_normal(m)
    x = np.arange(n) * m / n
    i = x.astype(int)
    f = x - i
    f = f * f * (3 - 2 * f)
    return k[i % m] * (1 - f) + k[(i + 1) % m] * f


class Part:
    def __init__(self, name, stem, notes, how, inst, lv, x, dist, lag=0.0, jit=5.0, vj=0.05, accent=0.0, eq=(), wet=0.0, dyn=None,
                 swing=None, sat=0.0, width=1.0, room=None, post=None, ride=(), body=None, **kw):
        self.__dict__.update({k: v for k, v in locals().items() if k not in ('self', 'kw')})
        self.kw = kw


class Song:
    def __init__(self, id, bpm, bars, *, swing=0.5, room='studio', circ=True, tail=0.0, seed=1, breathe=3.0, crank=None, bar=4):
        self.id, self.bpm, self.bars, self.sw, self.room, self.circ, self.bar = id, bpm, bars, swing, room, circ, bar
        beats = bars * bar
        if circ:
            self.n = loop_samples(beats * 60 / bpm)
            self.beat = self.n / SR / beats
        else:
            self.beat = 60 / bpm
            self.n = int((beats * self.beat + tail) * SR)
        self.beats, self.seed, self.parts = beats, seed, []
        rng = np.random.default_rng(seed)
        # 楽団みんなで揺れる分 (ミリ秒)。3 本で同じ
        g = np.interp(np.arange(4096), np.linspace(0, 4096, 33), np.append(k := rng.standard_normal(32), k[0]))
        self._br = g * breathe / 1000
        self.crank = crank
        self.tempo = None
        self.tone = ()  # 仕上げの音色の、曲ごとの足し引き
        self.ceil = -2.4  # 山の上限 (dBTP)

    # ---- 時刻 ----
    def sec(self, b, raw=False, s=None):
        s = self.sw if s is None else s
        q = b if raw or s == 0.5 else sw(b, s)
        t = q * self.beat if self.tempo is None else self.tempo(q)
        if self.circ:
            t += float(np.interp((b / self.beats * 4096) % 4096, np.arange(4096), self._br))
        if self.crank:
            # 手回し: 1 回転に 1 度、ほんの少し速くなって遅くなる
            per, dep = self.crank
            t += dep * per * self.beat / (2 * np.pi) * np.sin(2 * np.pi * b / per)
        return t

    def add(self, name, stem, notes, how, inst, lv, x, dist, **kw):
        self.parts.append(Part(name, stem, notes, how, inst, lv, x, dist, **kw))

    # ---- 演奏 ----
    def events(self, p):
        rng = np.random.default_rng(zlib.crc32(f'{self.id}/{p.name}/{self.seed}'.encode()))
        out, wander = [], 0.0
        last = None
        for n in sorted(p.notes, key=lambda n: (n.t, n.p)):
            if last is None or abs(n.t - last) > 1e-6:
                wander = 0.6 * wander + rng.normal(0, 0.8)
                j = np.clip(wander, -2.2, 2.2) * p.jit / 1000
                vj = rng.normal(0, p.vj)
            last = n.t
            a = self.sec(n.t, n.raw, p.swing)
            b = self.sec(n.t + n.d, n.raw, p.swing)
            v = n.v * (1 + vj + rng.normal(0, p.vj * 0.4))
            if p.accent:
                f = n.t % self.bar
                v *= 1 + p.accent * (1.0 if f < 0.02 else (0.45 if abs(f - 2) < 0.02 else (0.0 if abs(f - round(f)) < 0.02 else -0.6)))
            if p.dyn:
                v *= np.interp(n.t, [q[0] for q in p.dyn], [q[1] for q in p.dyn])
            e = player.Ev(a + p.lag / 1000 + j, max(0.02, b - a), n.p, float(np.clip(v, 0.08, 1.0)), n.a)
            out.append(e)
        out.sort(key=lambda e: (e.t, e.p))
        return out, rng

    def play(self, p):
        """1 人ぶんを鳴らして、部屋に置く前の音を返す"""
        ev, rng = self.events(p)
        buf = np.zeros(self.n)
        if p.how == 'line':
            kw = dict(p.kw)
            st = kw.pop('stac', None)
            player.line(buf, ev, band.get(p.inst), rng, circ=self.circ, stac=band.get(st) if st else None, **kw)
        elif p.how == 'line_poly':
            # 和音を、声部ごとに分けて伸ばす
            left = list(ev)
            kw = dict(p.kw)
            st = kw.pop('stac', None)
            while left:
                v, rest, end = [], [], -9.0
                for e in left:
                    if e.t > end - 0.12 and not (v and abs(e.t - v[-1].t) < 0.10):
                        v.append(e)
                        end = e.t + e.d
                    else:
                        rest.append(e)
                player.line(buf, v, band.get(p.inst), rng, circ=self.circ, stac=band.get(st) if st else None, **kw)
                left = rest
        elif p.how == 'struck':
            player.struck(buf, ev, band.get(p.inst), rng, circ=self.circ, **p.kw)
        elif p.how == 'synth':
            import phys
            player.synth(buf, ev, getattr(phys, p.inst), rng, circ=self.circ)
        elif p.how == 'raw':
            p.inst(self, buf, ev, rng)
        else:
            raise ValueError(p.how)
        return buf

    def fader(self, ride):
        """小節ごとの上げ下げ [(何小節目から, 何小節目まで, dB)]。変わり目は 0.12 秒でなめらかに"""
        c = np.zeros(self.n)
        for a, b, d in ride:
            i, j = (int(max(0.0, self.sec(q * self.bar)) * SR) for q in (a - 1, b))
            c[i:self.n if b >= self.bars else j] += d
        k = np.hanning(int(.12 * SR))
        w = len(k)
        e = np.concatenate([c[-w:], c, c[:w]]) if self.circ else np.concatenate([np.full(w, c[0]), c, np.full(w, c[-1])])
        return undb(np.convolve(e, k / k.sum(), 'same')[w:w + self.n])

    def render_part(self, i):
        p = self.parts[i]
        y = self.play(p)
        if p.eq:
            y = circ_filt(y, *p.eq)
        if p.sat:
            r = rms(y[np.abs(y) > 1e-4]) if np.any(np.abs(y) > 1e-4) else 1
            k = 0.25 / max(r, 1e-6)
            y = circ_saturate(y * k, p.sat) / k
        if p.body is not None:
            y = y + overtones(y) * undb(p.body)
        if p.post:
            y = p.post(y)
        rm = p.room or self.room
        if y.ndim == 1:
            s = room.place(y, p.x, p.dist, rm, p.wet, p.width)
        else:
            s = room.place_wide(y, p.dist, rm, p.wet, p.x)
        m = momentary(s, win=0.4, hop=0.1)
        m = m[m > m.max() - 20]
        lv = 10 * np.log10(np.mean(10 ** (m / 10)))
        g = undb(p.lv - lv)
        if p.ride:
            s = s * self.fader(p.ride)[:, None]
        return s * g, float(db(g)), float(true_peak(s * g))

    def render(self, only=None, jobs=8, log=True):
        idx = [i for i, p in enumerate(self.parts) if only is None or p.name in only or p.stem in only]
        global _song
        _song = self
        res = {}
        if jobs > 1 and len(idx) > 1:
            # 先に粒を読んでおくと、子どもの側で読み直さずに済む
            for i in idx:
                q = self.parts[i]
                if q.how in ('line', 'line_poly', 'struck'):
                    band.get(q.inst)
                    if q.kw.get('stac'):
                        band.get(q.kw['stac'])
            with ProcessPoolExecutor(jobs, mp_context=mp.get_context('fork')) as ex:
                for i, r in zip(idx, ex.map(_work, idx)):
                    res[i] = r
        else:
            for i in idx:
                res[i] = self.render_part(i)
        st = {k: np.zeros((self.n, 2)) for k in STEMS}
        self.solo = {}
        for i in idx:
            y, g, pk = res[i]
            p = self.parts[i]
            st[p.stem] += y
            self.solo[p.name] = y
        return st


def overtones(y):
    """低音の倍音 (240〜1800 Hz)。低い所が鳴らない電話のスピーカーでも、音の高さが分かるようにする。大きさは元の低音にそろえる"""
    lo = circ_filt(y, ('lp', 260, .7))
    a = np.abs(lo) > .05 * np.abs(lo).max()
    r = rms(lo[a])
    h = circ_saturate(lo * (.5 / r), 2.0, .35)  # 左右ふぞろいにつぶすと、偶数倍と奇数倍の両方が出る
    h = circ_filt(h, ('hp', 240, .7), ('hp', 240, .7), ('lp', 1800, .7))
    return h * (r / max(rms(h[a]), 1e-9))


_song = None


def _work(i):
    return _song.render_part(i)


# ---- 仕上げ ----


def tape_warp(n, rng, cents=3.0, circ=True):
    """回転のわずかなむら。読み出す位置を返す"""
    w = periodic_noise(n, 0.55, rng) * cents + periodic_noise(n, 5.0, rng) * cents * 0.25
    d = np.cumsum(w - w.mean()) * (np.log(2) / 1200)
    return np.arange(n) + d - d.mean()


def circ_read(x, pos):
    p = 64
    y = np.concatenate([x[-p:], x, x[:p]])
    return np.stack([read(y[:, c], pos + p) for c in range(x.shape[1])], 1)


def master(st, target=-17.0, ceil=-2.4, *, circ=True, drive=0.9, warm=0.0, dip=-3.0, top=10000, tone=(), warp=3.0, seed=7, comp=(3.0, 2.0), hot=-23.5, verbose=False):
    """3 本に同じ手当てをする。合計の大きさと、いちばん高い山をそろえる"""
    keys = list(st)
    rng = np.random.default_rng(seed)
    n = len(st[keys[0]])
    # 声の通り道 (1.5〜4 kHz) を空け、その上に張りを戻し、10 kHz からなだらかに落とす
    bands = [('hp', 34, 0.7), ('pk', 350, 0.7, -1.0), ('pk', 2500, 0.62, dip), ('pk', 6500, 0.55, 5.5), ('hs', top, 0.6, -4.5), ('lp', 16000, 0.6)] + list(tone)
    if warm:
        bands.append(('ls', 180, 0.7, warm))
    out = {}
    pos = tape_warp(n, rng, warp) if warp else None
    for k in keys:
        y = circ_filt(st[k], *bands)
        if pos is not None:
            y = circ_read(y, pos)
        out[k] = y
    if 'hot' in out and np.any(out['hot']):
        # 合いの手は、足したときにはっきり分かる大きさにする (合計から見て hot - target)
        for _ in range(3):
            out['hot'] *= undb((hot - target) - (lufs(out['hot']) - lufs(sum(out.values()))))
    tot = sum(out.values())
    g = undb(target - lufs(tot))
    # 全体を軽くまとめる
    th, ra = comp
    lev = 20 * np.log10(rms(tot * g) + 1e-12)
    gc = comp_gain(tot * g, lev + th, ra, 0.025, 0.22, 8.0, circ=circ)
    for k in keys:
        out[k] = out[k] * (g * gc)[:, None]
    # テープふうの飽和。合計に対するひずみが 1 % くらいになるように
    if drive:
        for k in keys:
            out[k] = circ_saturate(out[k], drive, 0.06)
            out[k] -= out[k].mean(0)
    for _ in range(3):
        tot = sum(out.values())
        g = undb(target - lufs(tot))
        lg = limit_gain(tot * g, ceil, circ=circ)
        for k in keys:
            out[k] = out[k] * (g * lg)[:, None]
        if abs(lufs(sum(out.values())) - target) < 0.05 and true_peak(sum(out.values())) <= undb(ceil + 0.05):
            break
    if verbose:
        print('limiter max', round(float(db(lg.min())), 1), 'comp max', round(float(db(gc.min())), 1))
    return out
