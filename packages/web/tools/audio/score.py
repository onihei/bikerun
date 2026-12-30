"""譜面の書き方。

旋律: seq("A4q.~ G4e G4q C5q | A4q G4h rq")
  高さ + 長さ + 記号。長さ w h q e s x (全 2 4 8 16 32 分)、. で 1.5 倍、t = 3 連の 8 分、T = 3 連の 4 分、+ でつなぐ
  和音は [C4,E4,G4]q、休みは rq。| は小節の数え間違いを見つけるためだけの印
  記号: ~ 次の音へなめらかに  ' 短く  > 強く入る  ^ しゃくり上げ  v 落とし  / せり上げ  % 深いビブラート
        = ビブラートなし  < だんだん強く  * 回し (上の音に一瞬触れる)  & 下からの前打音  , 上からの前打音  @ 震わせ (上の音と行き来)
        :70 強さ
打楽器: grid("9...5...") 1 文字 = 1 刻み。数字は強さ、. は休み
"""
import re

import numpy as np

SEMI = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}
DUR = {'w': 4.0, 'h': 2.0, 'q': 1.0, 'e': 0.5, 's': 0.25, 'x': 0.125, 't': 1 / 3, 'T': 2 / 3}
PENTA = (0, 2, 4, 7, 9)


class Note:
    __slots__ = ('t', 'd', 'p', 'v', 'a', 'raw')

    def __init__(self, t, d, p, v=0.75, a='', raw=False):
        self.t, self.d, self.p, self.v, self.a, self.raw = t, d, p, v, a, raw

    def copy(self, **k):
        n = Note(self.t, self.d, self.p, self.v, self.a, self.raw)
        for a, b in k.items():
            setattr(n, a, b)
        return n


def pitch(s):
    m = re.fullmatch(r'([A-G])([#b]?)(-?\d)', s)
    return SEMI[m[1]] + {'#': 1, 'b': -1, '': 0}[m[2]] + 12 * (int(m[3]) + 1)


def step(p, k, scale=PENTA):
    """音階の上を k 段動く"""
    s = 1 if k > 0 else -1
    for _ in range(abs(k)):
        p += s
        while p % 12 not in scale:
            p += s
    return p


_tok = re.compile(r"(\[[^\]]+\]|[A-G][#b]?-?\d|r)((?:[whqesxtT]\.?)(?:\+[whqesxtT]\.?)*)([~'>^v/%=<*&,@]*)(?::(\d+))?([~'>^v/%=<*&,@]*)$")


def seq(text, v=0.75, tr=0, bar=4.0, scale=PENTA, t0=0.0):
    out = []
    t = 0.0
    for tok in text.split():
        if tok == '|':
            if abs(t / bar - round(t / bar)) > 1e-6:
                raise ValueError(f'小節の長さが合わない: {t} 拍 …「{text[:60]}」')
            continue
        m = _tok.match(tok)
        if not m:
            raise ValueError(f'読めない音: {tok}')
        d, raw = 0.0, False
        for part in m[2].split('+'):
            d += DUR[part[0]] * (1.5 if part.endswith('.') else 1)
            raw |= part[0] in 'tT'
        if m[1] != 'r':
            ps = [pitch(x) for x in m[1].strip('[]').split(',')]
            w = int(m[4]) / 100 if m[4] else v
            for p in ps:
                out.append(Note(t0 + t, d, p + tr, w, m[3] + m[5], raw))
        t += d
    return ornament(out, scale)


def length(text):
    n = 0.0
    for tok in text.split():
        if tok != '|':
            for part in _tok.match(tok)[2].split('+'):
                n += DUR[part[0]] * (1.5 if part.endswith('.') else 1)
    return n


def ornament(ns, scale=PENTA):
    out = []
    for n in ns:
        a = n.a
        if '*' in a:
            g = min(0.13, n.d * 0.2)
            up = step(n.p, 1, scale)
            b = a.replace('*', '')
            out += [Note(n.t, g, n.p, n.v, '~=' + ('^' if '^' in b else ''), True), Note(n.t + g, g, up, n.v * 0.92, '~=', True),
                    Note(n.t + 2 * g, n.d - 2 * g, n.p, n.v, b.replace('^', ''), n.raw)]
        elif '&' in a or ',' in a:
            g = 0.11
            q = step(n.p, -1 if '&' in a else 1, scale)
            b = a.replace('&', '').replace(',', '')
            out += [Note(n.t - g, g, q, n.v * 0.85, '~=', True), n.copy(a=b)]
        elif '@' in a:
            b = a.replace('@', '')
            g = 0.125
            k = max(2, int(round(n.d / g / 2)) * 2)
            g = n.d / k
            up = step(n.p, 1, scale)
            for i in range(k):
                out.append(Note(n.t + i * g, g, n.p if i % 2 == 0 else up, n.v * (0.86 + 0.14 * i / k), '~=' if i < k - 1 else '=' + b, True))
        else:
            out.append(n)
    return out


def shift(ns, beats):
    return [n.copy(t=n.t + beats) for n in ns]


def tr(ns, semi):
    return [n.copy(p=n.p + semi) for n in ns]


def scale_v(ns, k):
    return [n.copy(v=float(np.clip(n.v * k, 0.05, 1))) for n in ns]


def cat(*parts, bar=4.0):
    """(譜面の文字列 or 音の並び, 小節数) を順につなぐ"""
    out, t = [], 0.0
    for p, bars in parts:
        out += shift(seq(p) if isinstance(p, str) else p, t)
        t += bars * bar
    return out


def grid(text, step=0.25, p=60, v=1.0, a='', t0=0.0):
    """打楽器の刻み。空白は無視、| は飾り"""
    out = []
    s = text.replace(' ', '').replace('|', '')
    for i, c in enumerate(s):
        if c in '.-':
            continue
        out.append(Note(t0 + i * step, step, p, int(c) / 9 * v if c != '0' else 1.0 * v, a))
    return out


# ---- 和音 ----

QUAL = {
    '': (0, 4, 7), '6': (0, 4, 7, 9), '69': (0, 4, 7, 9, 14), 'maj7': (0, 4, 7, 11), '7': (0, 4, 7, 10), '9': (0, 4, 10, 14, 7),
    '13': (0, 4, 10, 14, 21), '7b9': (0, 4, 7, 10, 13), '7#9': (0, 4, 10, 15), '7alt': (0, 4, 10, 15, 20),
    'm': (0, 3, 7), 'm6': (0, 3, 7, 9), 'm7': (0, 3, 7, 10), 'm9': (0, 3, 10, 14, 7), 'mM7': (0, 3, 7, 11), 'm7b5': (0, 3, 6, 10),
    'dim7': (0, 3, 6, 9), 'sus4': (0, 5, 7), '7sus4': (0, 5, 7, 10), '9sus4': (0, 5, 10, 14), '5': (0, 7), 'aug': (0, 4, 8), 'add9': (0, 4, 7, 14),
}


class Chord:
    __slots__ = ('t', 'd', 'name', 'root', 'pcs', 'bass')

    def __init__(self, t, d, name):
        m = re.fullmatch(r'([A-G][#b]?)([^/]*)(?:/([A-G][#b]?))?', name)
        self.t, self.d, self.name = t, d, name
        r = lambda s: (SEMI[s[0]] + {'#': 1, 'b': -1}.get(s[1:], 0)) % 12
        self.root = r(m[1])
        self.pcs = [(self.root + q) % 12 for q in QUAL[m[2]]]
        self.bass = r(m[3]) if m[3] else self.root


def chords(text, bar=4.0):
    """"C6 | Am7 D7 | ..." 小節の中は等分"""
    out, t = [], 0.0
    for b in text.split('|'):
        ns = b.split()
        if not ns:
            continue
        for i, n in enumerate(ns):
            out.append(Chord(t + i * bar / len(ns), bar / len(ns), n))
        t += bar
    return out


def at(cs, t):
    for c in cs:
        if c.t - 1e-6 <= t < c.t + c.d - 1e-6:
            return c
    return cs[-1]


def voicing(c, lo, hi, n=3, prev=None, rootless=False):
    """和音を、lo〜hi の中に n 音で積む。前の形からの動きがいちばん小さい物を選ぶ"""
    import itertools
    pcs = list(dict.fromkeys(c.pcs))
    if rootless and len(pcs) > 3:
        pcs = [p for p in pcs if p != c.root]
    cand = [p for p in range(lo, hi + 1) if p % 12 in pcs]
    want = min(n, len(pcs))
    # 3 度と 7 度 (6 度) は必ず入れる
    must = {c.pcs[1]} if len(c.pcs) > 1 else set()
    if len(c.pcs) > 3 and n >= 3:
        must.add(c.pcs[3] if c.pcs[3] in pcs else c.pcs[2])
    best, bs = None, 1e9
    for k in itertools.combinations(cand, n):
        s = {p % 12 for p in k}
        if len(s) < want or not must <= s:
            continue
        gaps = [b - a for a, b in zip(k, k[1:])]
        if any(g > 9 or g < 2 for g in gaps) or (gaps and gaps[0] < 3 and k[0] < 55):
            continue
        if any((b - a) in (13, 25) for a, b in itertools.combinations(k, 2)):  # 短 9 度は濁る
            continue
        spread = abs(sum(k) / n - (lo + hi) / 2) * 0.35
        move = sum(abs(a - b) for a, b in zip(k, prev)) if prev and len(prev) == n else 0
        sc = spread + move + 0.5 * sum(g < 3 for g in gaps)
        if sc < bs:
            best, bs = k, sc
    if best is None:
        return voicing(c, lo - 2, hi + 2, max(2, n - 1), None, False) if n > 2 else tuple(cand[:n])
    return best


def comp(cs, rhythm, bars, lo=52, hi=67, n=3, v=0.6, step=0.5, a="'", gate=0.9, bar=4.0, rootless=False, legato=False):
    """和音を刻む。rhythm は grid と同じ書き方で、小節ごとに回す (リストなら順ぐり)"""
    rs = [rhythm] if isinstance(rhythm, str) else rhythm
    out, prev = [], None
    for b in range(bars):
        r = rs[b % len(rs)].replace(' ', '')
        for i, ch in enumerate(r):
            if ch in '.-':
                continue
            t = b * bar + i * step
            c = at(cs, t)
            k = voicing(c, lo, hi, n, prev, rootless)
            prev = k
            j = i + 1
            while legato and j < len(r) and r[j] == '-':
                j += 1
            for q in k:
                out.append(Note(t, step * (j - i) * gate, q, int(ch) / 9 * v, a))
    return out


def bass_note(pc, lo=28, hi=43, near=None):
    c = [p for p in range(lo, hi + 1) if p % 12 == pc]
    return min(c, key=lambda p: abs(p - (near if near is not None else (lo + hi) / 2)))


def swing(t, s):
    b = np.floor(t + 1e-9)
    f = t - b
    return b + (f * 2 * s if f < 0.5 else s + (f - 0.5) * 2 * (1 - s))


def mono_line(ns):
    """旋律の 1 声: 重なりを直し、時刻の順に並べる"""
    ns = sorted(ns, key=lambda n: n.t)
    for a, b in zip(ns, ns[1:]):
        if a.t + a.d > b.t + 1e-6:
            a.d = max(0.03, b.t - a.t)
    return ns


def clash(parts, cs, warn=0.4):
    """ぶつかり (半音・短 9 度) が長く続く所を探す。[(拍, 長さ, 音, 音)]"""
    al = [(n.t, n.t + n.d, n.p, k) for k, ns in parts.items() for n in ns]
    al.sort()
    out = []
    for i, x in enumerate(al):
        for y in al[i + 1:]:
            if y[0] >= x[1]:
                break
            o = min(x[1], y[1]) - y[0]
            if o >= warn and abs(x[2] - y[2]) % 12 in (1, 11) and abs(x[2] - y[2]) != 11:
                out.append((round(y[0], 2), round(o, 2), x[3], x[2], y[3], y[2]))
    return out
