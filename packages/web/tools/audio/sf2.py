"""サウンドフォント (SF2) を読む。鳴らすのは player.py"""
import struct

import numpy as np

SIGNED = {5, 6, 7, 10, 11, 13, 17, 51, 52, 31, 32, 39, 40, 21, 22, 23, 24, 25, 26, 27, 28, 30, 33, 34, 35, 36, 38, 8, 9, 29, 37, 48}
# 足し算で重ねる物の初期値
DEFAULT = {8: 13500, 21: -12000, 23: -12000, 25: -12000, 26: -12000, 27: -12000, 28: -12000, 30: -12000,
           33: -12000, 34: -12000, 35: -12000, 36: -12000, 38: -12000, 56: 100}
# プリセット側には置けない (置いてあっても読まない) 物
INST_ONLY = {0, 1, 2, 3, 4, 12, 45, 46, 47, 50, 54, 57, 58}


def tc(v):
    """タイムセント → 秒"""
    return 2.0 ** (v / 1200.0)


class Sf2:
    def __init__(self, path):
        with open(path, 'rb') as f:
            raw = f.read()
        assert raw[:4] == b'RIFF' and raw[8:12] == b'sfbk'
        ch = {}
        self._walk(raw, 12, len(raw), ch)
        self.pcm = np.frombuffer(raw, dtype='<i2', count=ch[b'smpl'][1] // 2, offset=ch[b'smpl'][0])
        g = lambda k: raw[ch[k][0]:ch[k][0] + ch[k][1]]
        self.phdr = [struct.unpack('<20sHHHIII', g(b'phdr')[i:i + 38]) for i in range(0, len(g(b'phdr')), 38)]
        self.pbag = [struct.unpack('<HH', g(b'pbag')[i:i + 4]) for i in range(0, len(g(b'pbag')), 4)]
        self.pgen = [struct.unpack('<Hh', g(b'pgen')[i:i + 4]) for i in range(0, len(g(b'pgen')), 4)]
        self.inst = [struct.unpack('<20sH', g(b'inst')[i:i + 22]) for i in range(0, len(g(b'inst')), 22)]
        self.ibag = [struct.unpack('<HH', g(b'ibag')[i:i + 4]) for i in range(0, len(g(b'ibag')), 4)]
        self.igen = [struct.unpack('<Hh', g(b'igen')[i:i + 4]) for i in range(0, len(g(b'igen')), 4)]
        self.shdr = [struct.unpack('<20sIIIIIBbHH', g(b'shdr')[i:i + 46]) for i in range(0, len(g(b'shdr')), 46)]
        self.presets = {}
        for i, p in enumerate(self.phdr[:-1]):
            self.presets[(p[2], p[1])] = (i, p[0].split(b'\0')[0].decode('latin1'))

    def _walk(self, raw, a, b, out):
        while a + 8 <= b:
            k, n = raw[a:a + 4], struct.unpack('<I', raw[a + 4:a + 8])[0]
            if k == b'LIST':
                self._walk(raw, a + 12, a + 8 + n, out)
            else:
                out[k] = (a + 8, n)
            a += 8 + n + (n & 1)

    @staticmethod
    def _gens(bags, gens, a, b, last):
        """袋ごとの設定。先頭が共通の設定なら、下に敷く"""
        base = {}
        for i in range(a, b):
            d = {}
            for op, v in gens[bags[i][0]:bags[i + 1][0]]:
                d[op] = v
            if last not in d:
                if i == a:
                    base = d
                continue
            m = dict(base)
            m.update(d)
            yield m

    @staticmethod
    def _in(d, op, v):
        if op not in d:
            return True
        r = d[op] & 0xffff
        return (r & 255) <= v <= (r >> 8)

    def zones(self, bank, preset, key, vel):
        i, _ = self.presets[(bank, preset)]
        out = []
        for pz in self._gens(self.pbag, self.pgen, self.phdr[i][3], self.phdr[i + 1][3], 41):
            if not (self._in(pz, 43, key) and self._in(pz, 44, vel)):
                continue
            k = pz[41]
            for iz in self._gens(self.ibag, self.igen, self.inst[k][1], self.inst[k + 1][1], 53):
                if not (self._in(iz, 43, key) and self._in(iz, 44, vel)):
                    continue
                d = dict(DEFAULT)
                d.update(iz)
                for op, v in pz.items():
                    if op in INST_ONLY or op in (41, 43, 44, 53):
                        continue
                    d[op] = d.get(op, 0) + v
                out.append(self._zone(d))
        return out

    def _zone(self, d):
        s = self.shdr[d[53]]
        a = s[1] + d.get(0, 0) + 32768 * d.get(4, 0)
        b = s[2] + d.get(1, 0) + 32768 * d.get(12, 0)
        la = s[3] + d.get(2, 0) + 32768 * d.get(45, 0)
        lb = s[4] + d.get(3, 0) + 32768 * d.get(50, 0)
        root = d[58] if d.get(58, -1) >= 0 else s[6]
        return dict(
            name=s[0].split(b'\0')[0].decode('latin1'), a=a, b=b, sr=s[5],
            # この音の高さで録ってある (小数の半音)
            key=root - d.get(51, 0) - (d.get(52, 0) + s[7]) / 100.0,
            scale=d.get(56, 100) / 100.0,
            loop=(la - a, lb - a) if (d.get(54, 0) & 3) in (1, 3) else None,
            atten=max(0, d.get(48, 0)) / 10.0 * 0.4, pan=d.get(17, 0) / 500.0,
            attack=tc(d[34]), hold=tc(d[35]), decay=tc(d[36]), sustain=min(100, max(0, d.get(37, 0) / 10.0)), release=tc(d[38]),
            fc=8.176 * 2 ** (min(13500, d.get(8, 13500)) / 1200.0), q=d.get(9, 0) / 10.0,
            mod_fc=d.get(11, 0), mod_attack=tc(d[26]), mod_hold=tc(d[27]), mod_decay=tc(d[28]), mod_sustain=d.get(29, 0) / 1000.0,
            keyrange=d.get(43), velrange=d.get(44))

    def data(self, z):
        return self.pcm[z['a']:z['b']].astype(np.float64) / 32768.0
