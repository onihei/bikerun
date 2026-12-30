"""楽器の棚。録音 (VSCO 2 CE・VCSL = CC0、MuseScore General = MIT) を、同じ形の「音の粒」にそろえる。

粒 = 波形 + 録ったときの高さ + 立ち上がりの位置 + 大きさ。player.py がこれを読んで鳴らす。
"""
import glob
import os
import re

import numpy as np
import soundfile as sf

from dsp import rms
from sf2 import Sf2

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
ART = os.path.join(ROOT, 'art', 'audio')
DL = os.path.join(ART, 'dl')
VSCO = os.path.join(DL, 'vsco2-ce')
VCSL = os.path.join(DL, 'vcsl')
CACHE = os.path.join(ART, 'cache')

SEMI = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}


def note(s):
    """'C4' → 60"""
    m = re.fullmatch(r'([A-G])([#b]?)(-?\d)', s)
    return SEMI[m[1]] + {'#': 1, 'b': -1, '': 0}[m[2]] + 12 * (int(m[3]) + 1)


class Zone:
    __slots__ = ('x', 'sr', 'key', 'on', 'pat', 'lay', 'rr', 'lev', 'loop', 'name', 'st')

    def __init__(self, x, sr, key, lay=0, rr=0, loop=None, name='', st=None):
        self.x, self.sr, self.key, self.lay, self.rr, self.loop, self.name, self.st = x, sr, key, lay, rr, loop, name, st
        self.on = self.pat = 0
        self.lev = 1.0


def pitch_of(x, sr, near, span=1.5):
    """near (半音) の近くで、いちばんはっきりした高さを探す"""
    n = min(len(x), int(sr * 0.5))
    if n < sr * 0.04:
        return None
    w = np.hanning(n)
    X = np.fft.rfft((x[:n] - x[:n].mean()) * w, 4 * n)
    ac = np.fft.irfft(np.abs(X) ** 2)
    ac = ac / (ac[0] + 1e-20)
    lo = sr / (440 * 2 ** ((near + span - 69) / 12))
    hi = sr / (440 * 2 ** ((near - span - 69) / 12))
    a, b = max(2, int(lo)), int(np.ceil(hi)) + 1
    seg = ac[a:b]
    if len(seg) < 3:
        return None
    i = int(np.argmax(seg))
    if i in (0, len(seg) - 1) or seg[i] < 0.5:
        return None
    y0, y1, y2 = seg[i - 1:i + 2]
    d = 0.5 * (y0 - y2) / (y0 - 2 * y1 + y2)
    return 69 + 12 * np.log2(sr / (a + i + d) / 440)


def analyse(z, sustained):
    """立ち上がりの頭 (on) と、耳が「鳴った」と感じる点 (pat)、大きさをそろえる倍率 (lev)"""
    x, sr = z.x, z.sr
    h = max(1, int(sr * 0.002))
    m = len(x) // h
    e = np.sqrt((x[:m * h].reshape(m, h) ** 2).mean(1))
    head = e[:int(0.6 / 0.002)] if sustained else e[:int(0.25 / 0.002)]
    pk = head.max() if len(head) else e.max()
    k = int(np.argmax(e > pk * 0.5))
    j = k
    floor = max(pk * 0.02, np.median(e[-20:]) * 1.5)
    while j > 0 and e[j] > floor:
        j -= 1
    z.on = max(0, (j - 1) * h)
    z.pat = k * h
    if sustained:
        a = z.on + int(0.25 * sr)
        b = min(len(x), a + int(1.0 * sr))
        r = rms(x[a:b]) if b - a > sr * 0.1 else rms(x[z.on:])
    else:
        r = rms(x[z.pat:z.pat + int(0.08 * sr)])
    z.lev = 0.1 / max(r, 1e-6)
    return z


class Inst:
    """粒の集まり"""

    def __init__(self, zones, sustained, name=''):
        self.z, self.sus, self.name = zones, sustained, name
        self.layers = sorted({z.lay for z in zones})
        self._turn = {}

    def pick(self, key, v=0.6, rng=None, avoid=None):
        """高さと強さに合う粒。同じ音が続くときは、別の録音に替える"""
        lay = self.layers[min(len(self.layers) - 1, int(v * len(self.layers)))]
        c = [z for z in self.z if z.lay == lay]
        d = min(abs(z.key - key) for z in c)
        near = [z for z in c if abs(z.key - key) < d + 0.6]
        if avoid is not None and len(near) == 1:
            near = [z for z in c if abs(z.key - key) < d + 3.4] or near
        if avoid is not None and len(near) > 1:
            near = [z for z in near if z is not avoid] or near
        k = (lay, round(near[0].key))
        i = self._turn.get(k, 0)
        self._turn[k] = i + 1
        return near[i % len(near)]


_wav = {}


def load_wav(path, mono=True):
    k = (path, mono)
    if k not in _wav:
        x, sr = sf.read(path, always_2d=True)
        x = x - x.mean(0)
        _wav[k] = (x.mean(1) if mono else x, sr)
    return _wav[k]


def folder(path, layer, octave=1, sustained=True, tune=True, lays=None, only=None, name=''):
    """1 つのフォルダの wav を楽器にする。

    layer: ファイル名 → 強さの段 (数) を返す正規表現か関数
    octave: 名前の C3 が 60 なら 1 (VSCO の流儀)、C4 が 60 なら 0
    """
    zs = []
    for f in sorted(glob.glob(glob.escape(path) + '/*.wav')):
        b = os.path.basename(f)
        if only and not re.search(only, b):
            continue
        m = re.search(r'(?<![A-Za-z])([A-G]#?)(-?\d)(?![0-9a-z])', b.replace('.wav', ''))
        if not m:
            continue
        key = SEMI[m[1][0]] + (1 if '#' in m[1] else 0) + 12 * (int(m[2]) + 1 + octave)
        lay = layer(b) if callable(layer) else int(re.search(layer, b)[1])
        if lay is None or (lays and lay not in lays):
            continue
        x, sr = load_wav(f)
        z = analyse(Zone(x, sr, float(key), lay, name=b), sustained)
        if tune:
            a = z.on + int(0.12 * sr)
            p = pitch_of(x[a:a + int(sr * 0.6)], sr, key)
            if p is not None and abs(p - key) < 0.7:
                z.key = p
        zs.append(z)
    if not zs:
        raise FileNotFoundError(path)
    return Inst(zs, sustained, name or os.path.basename(path))


def hits(pattern, lays=None, base=60, sustained=False):
    """音程のない打楽器。強さは、録音の大きさの順に自動で段にする"""
    fs = sorted(sum((glob.glob(p) for p in ([pattern] if isinstance(pattern, str) else pattern)), []))
    if not fs:
        raise FileNotFoundError(pattern)
    zs = []
    for f in fs:
        x, sr = load_wav(f)
        zs.append(analyse(Zone(x, sr, float(base), 0, name=os.path.basename(f)), sustained))
    n = lays or min(4, len(zs))
    for i, z in enumerate(sorted(zs, key=lambda z: -z.lev)):
        z.lay = i * n // len(zs)
    return Inst(zs, sustained, os.path.basename(fs[0]))


_sf = None


def gm(preset, bank=0, sustained=True, keys=range(24, 104), vels=(100,), name=''):
    """サウンドフォントの楽器"""
    global _sf
    if _sf is None:
        _sf = Sf2(os.path.join(DL, 'musescore-general', 'MuseScore_General.sf2'))
    zs, seen = [], set()
    for li, v in enumerate(vels):
        for k in keys:
            for d in _sf.zones(bank, preset, k, v):
                tag = (d['a'], li)
                if tag in seen:
                    continue
                seen.add(tag)
                z = Zone(_sf.data(d), d['sr'], d['key'], li, loop=d['loop'], name=d['name'])
                zs.append(analyse(z, sustained))
    return Inst(zs, sustained, name or f'gm{preset}')


def drumkit(key, preset=0, vels=(40, 80, 120), sustained=False):
    """サウンドフォントの打楽器を 1 つ"""
    global _sf
    if _sf is None:
        _sf = Sf2(os.path.join(DL, 'musescore-general', 'MuseScore_General.sf2'))
    zs, seen = [], set()
    for li, v in enumerate(vels):
        for d in _sf.zones(128, preset, key, v):
            if d['a'] in seen:
                continue
            seen.add(d['a'])
            z = Zone(_sf.data(d), d['sr'], 60.0 + (d['key'] - key) * d['scale'], li, name=d['name'])
            z = analyse(z, sustained)
            zs.append(z)
    return Inst(zs, sustained, f'kit{preset}-{key}')


def found(table, sustained, name=''):
    """Freesound の CC0 の録音 (found.py の表) を楽器にする"""
    import found as F
    zs = []
    for i, key in table.items():
        x, sr = F.load(i)
        z = analyse(Zone(x, sr, float(key), name=str(i)), sustained)
        a = z.on + int(0.10 * sr)
        p = pitch_of(x[a:a + int(sr * 0.6)], sr, key, 1.0)
        if p is not None and abs(p - key) < 0.6:
            z.key = p
        zs.append(z)
    return Inst(zs, sustained, name)
