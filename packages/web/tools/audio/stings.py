"""短い合いの手 7 つ。主題の頭「ソ・ミミ・ド」を崩したもの。音は C D E G A だけなので、どの曲の上でも濁らない。

時刻は秒で書く (1 拍 = 1 秒の曲として組む)。make が返すのはモノラルの波形。
"""
import numpy as np

import band
from dsp import SR
from mix import Song
from score import Note, pitch

ST = {}


def st(sec, lv):
    def f(g):
        ST['st.' + g.__name__.strip('_')] = (g, sec, lv)
        return g
    return f


def P(text, v=.8, a='', tr=0):
    """「秒 長さ 音 [強さ] [記号]」を ; で並べる。音は C5 か C4,E4,G4"""
    out = []
    for r in text.split(';'):
        w = r.split()
        if not w:
            continue
        vv, aa = v, a
        for x in w[3:]:
            if x.replace('.', '').isdigit():
                vv = float(x)
            else:
                aa = x
        for p in w[2].split(','):
            out.append(Note(float(w[0]), float(w[1]), pitch(p) + tr, vv, aa, True))
    return out


def H(text, p=60, v=.9, a=''):
    """たたく物:「秒:強さ」を並べる"""
    out = []
    for w in text.split():
        t, _, q = w.partition(':')
        out.append(Note(float(t), .3, p, float(q) if q else v, a, True))
    return out


def song(sec, room='club', seed=5):
    return Song('st', 60, 1, swing=.5, room=room, circ=False, tail=sec - 4 + .35, seed=seed, breathe=0)


def brass(s, notes, lv, inst='trumpet', x=.2, dist=1.5, **kw):
    k = dict(jit=2, vj=.03, lag=0, tilt=10, rel=.09, attack=.002, early=.02, vib=(5.6, 16, .2, .04))
    k.update(kw)
    s.add(f'{inst}{len(s.parts)}', 'base', notes, 'line_poly', inst, lv, x, dist, **k)


def hit(s, notes, inst, lv, x=0., dist=1.6, how='struck', **kw):
    k = dict(jit=1, vj=.03)
    if how == 'struck':
        k.update(let=True, early=.004)
    k.update(kw)
    s.add(f'{inst}{len(s.parts)}', 'base', notes, how, inst, lv, x, dist, **k)


@st(0.70, -13.5)
def go():
    """勢い。ソラドレ、ミ! と駆け上がる"""
    s = song(.7)
    up = '0 .07 G4 .74 ; .065 .07 A4 .78 ; .13 .07 C5 .82 ; .195 .07 D5 .86'
    brass(s, P(up + ' ; .26 .22 E5,G4,C5 .95 >'), -17, 'trumpet_st', early=.012)
    brass(s, P('.26 .24 C3,G3,C4 .9 >'), -20, 'trombone_st', x=-.2, early=.012)
    hit(s, P(up + ' ; .26 .2 G5,C6 .9', tr=12), 'xylo', -22)
    hit(s, P('0 .1 C4 .8 ; .26 .3 C4 1'), 'bd_giant', -17, cut=.05, bend=(1.5, .04), eq=[('hp', 60)])
    hit(s, H('.26:.95'), 'crash_tight', -25, damp=.2)
    hit(s, H('0:.8 .065:.6 .13:.65 .195:.7', 91, a="'") + H('.26:1', 91), 'kane', -25, how='synth')
    return s


@st(0.90, -12.0)
def save():
    """ジャン! (拍子木・鼓・トランペット)。頭で全員がそろい、鼓がポンと締める"""
    s = song(.9, 'hall')
    brass(s, P('0 .34 G4,C5,E5,G5 1 >%'), -16, 'trumpet', early=.004, attack=.001, stac='trumpet_st', rel=.16)
    brass(s, P('0 .30 G4,C5,E5,G5 1 >'), -19, 'trumpet_st', early=.004, attack=.001, rel=.12)
    brass(s, P('0 .34 C3,G3,E4 1 >'), -19, 'trombone', x=-.2, early=.004, attack=.001, stac='trombone_st', rel=.16)
    hit(s, P('0 .3 C5,E5,G5 1 >'), 'violins_pizz', -24)
    hit(s, H('0:1', 96), 'hyoshigi', -17, how='synth', dist=1.2)
    hit(s, H('.085:.9', 96), 'hyoshigi', -22, how='synth', dist=1.2)
    hit(s, H('0:1', 60), 'bd_giant', -18, bend=(1.6, .04), eq=[('hp', 50)])
    hit(s, H('0:.9'), 'crash_loose', -24, damp=.5)
    hit(s, H('.27:1', 67), 'ethnic_h', -19, bend=(-3.8, .05), dist=1.3, eq=[('hp', 170)])
    return s


@st(1.60, -13.0)
def deliver():
    """お届け。ソーミミドー、のあとに自転車のベルのような返事"""
    s = song(1.6)
    m = '0 .20 G4 .84 ; .235 .07 E4 .78 \' ; .345 .07 E4 .8 \' ; .455 .52 C5 .95 >%'
    brass(s, P(m), -17, 'trumpet', stac='trumpet_st')
    brass(s, P(m, tr=12), -20, 'clarinet', x=-.3, stac='clarinet_st')
    brass(s, P('.455 .5 E4,G4 .8'), -22, 'trumpet', x=.4, stac='trumpet_st')
    brass(s, P('.455 .5 C3,G3,E4 .8'), -21, 'trombone', x=-.1, stac='trombone_st')
    hit(s, P("0 .1 C2 .8 ; .235 .1 G1 .7 ; .455 .5 C2 .95"), 'bass_pizz', -20, early=.01)
    hit(s, P(m.replace('.52', '.3'), tr=12), 'xylo', -25)
    hit(s, P('.80 .3 G5 .6 ; .87 .3 C6 .66 ; .94 .3 E6 .72 ; 1.01 .5 G6 .8 ; 1.12 .5 C7 .74'), 'glock', -21, x=.3)
    hit(s, H('0:.8 .455:1'), 'bd_giant', -19, bend=(1.5, .04), eq=[('hp', 60)])
    hit(s, H('.455:.9'), 'crash_tight', -26, damp=.25)
    hit(s, H('.80:.7 .94:.6', 88, a="'") + H('1.12:.9', 88), 'kane', -28, how='synth')
    return s


@st(1.20, -14.5)
def short():
    """すかし。ソーミミ……と来て、上がるはずのドが、下で小さくポク"""
    s = song(1.2)
    m = "0 .13 G4 .84 ; .165 .07 E4 .78 ' ; .275 .07 E4 .8 '"
    brass(s, P(m), -17, 'clarinet_st')
    brass(s, P(m, tr=-12), -20, 'trombone_st', x=-.2)
    hit(s, P(m, tr=-12), 'bass_pizz', -20, early=.01)
    hit(s, H('0:.7 .275:.6'), 'bd2', -23, eq=[('hp', 60)])
    brass(s, P('.60 .30 D4 .62 v'), -21, 'trumpet_harmon', x=.3, fall=520, attack=.012, stac=None, post=wah([(.60, .30)]))
    hit(s, H('.60:.62', 48), 'woodblock', -20, dist=1.2)
    hit(s, P('.60 .2 A2 .55'), 'bass_pizz', -23, early=.01)
    hit(s, H('.90:.42', 45), 'woodblock', -26, dist=1.2)
    return s


@st(2.00, -12.0)
def best():
    """新記録。駆け上がって、町じゅうで「ジャーン」"""
    s = song(2.0, 'hall')
    m = "0 .12 G4 .8 ; .15 .06 E4 .76 ' ; .245 .06 E4 .78 ' ; .34 .17 C5 .88 > ; .53 .07 D5 .84 ' ; .625 .07 E5 .88 '"
    brass(s, P(m + ' ; .72 .80 G5 1 >%'), -16, 'trumpet', stac='trumpet_st', rel=.2)
    brass(s, P('.34 .15 E4,G4 .8 ; .72 .80 G4,C5,E5 .95 >'), -19, 'trumpet', x=.45, stac='trumpet_st', rel=.2)
    brass(s, P('.34 .15 C3,G3 .8 ; .53 .07 G2,D3 .8 \' ; .625 .07 A2,E3 .84 \' ; .72 .80 C3,G3,E4 .95 >'), -19, 'trombone', x=-.1, stac='trombone_st', rel=.2)
    brass(s, P('.72 .82 C6 .9 %'), -22, 'clarinet', x=-.4, stac='clarinet_st', rel=.2)
    gl = ' ; '.join(f'{.30 + i * .042:.3f} .6 {n} {.4 + .05 * i:.2f}' for i, n in enumerate('C4 D4 E4 G4 A4 C5 D5 E5 G5 A5'.split()))
    hit(s, P(gl), 'koto', -21, x=-.3)
    hit(s, P('.72 1 G6 .7 ; .79 1 C7 .74 ; .86 1 E7 .7 ; .98 1 G6 .6 ; 1.05 1 C7 .64 ; 1.12 1 E7 .6'), 'glock', -23, x=.35)
    hit(s, H('0:.85 .34:.9 .53:.7 .625:.8 .72:1'), 'bd_giant', -17, cut=.08, bend=(1.6, .04), eq=[('hp', 50)])
    hit(s, H(' '.join(f'{.36 + i * .045:.3f}:{.35 + .065 * i:.2f}' for i in range(8)), 65), 'snare1_ns', -22, cut=.03)
    hit(s, H('.72:1'), 'crash_loose', -21, damp=.9)
    hit(s, H('.72:1', 91) + H(' '.join(f'{.86 + i * .07:.3f}:{.62 - .04 * i:.2f}' for i in range(8)), 91, a="'"), 'kane', -27, how='synth')
    hit(s, H('.72:.95', 96), 'hyoshigi', -23, how='synth')
    return s


@st(2.00, -15.0)
def curtain():
    """場面替え。拍子木の刻みがだんだん詰まり、間をおいて、最後に 1 打"""
    from dsp import read
    from sefx import N, air, finish, mixat
    from sfx import clapper
    r = np.random.default_rng(11)

    def clap(v, g):  # 1 打ずつ山を整えてから並べる。並べてから押さえると、最後の 1 打が埋もれる
        return finish(air(clapper(96, v, r), 'club', 1.5), -14.5, sec=.4, tail=.12), g
    t, gap, it = 0.0, .27, []
    while t < 1.42:
        q = t / 1.42
        it.append((t, *clap(.62 + .25 * q, -15 + 7 * q + r.normal(0, .4))))
        t += gap
        gap = max(.050, gap * .84)
    z = band.get('bd_giant').pick(60, .9)
    n = int(.38 * SR)
    drum = read(z.x, z.on + np.arange(n) * 1.1 * z.sr / SR) * np.linspace(1, 0, n) ** 2
    it += [(1.60, *clap(1, 0)), (1.60, N(drum), -5)]
    y = mixat(2.0, *it)
    return y + .35 * air(y, 'hall', 5.0, 0)


def wah(spans, lo=480., hi=1750., q=2.4):
    """手をラッパの口にかぶせて開ける「ワゥ」。spans: [(始まり, 長さ)]"""
    def f(y):
        n = len(y)
        c = np.full(n, lo)
        for i, (a, d) in enumerate(spans):
            k = np.arange(n) / SR - a
            o = np.clip(k / .07, 0, 1) * np.clip((d - k) / (d * .6), 0, 1) ** .8
            if d > .5:  # 終わりの長い音は、ワゥワゥワゥと何度も開け閉めする
                o = np.clip(k / .07, 0, 1) * (.55 + .45 * np.cos(2 * np.pi * 5.2 * (k - .07))) * np.clip((d + .1 - k) / d, 0, 1)
            m = (k >= 0) & (k < d + .12)
            c[m] = lo + (hi - lo) * o[m]
        # 山の動く帯域通過 (state variable filter)
        g = np.tan(np.pi * np.clip(c, 80, 8000) / SR)
        r = 1 / q
        s1 = s2 = 0.0
        out = np.empty(n)
        for i in range(n):
            gi = g[i]
            hp = (y[i] - (r + gi) * s1 - s2) / (1 + gi * (gi + r))
            bp = gi * hp + s1
            s1 = gi * hp + bp
            lp = gi * bp + s2
            s2 = gi * bp + lp
            out[i] = 1.5 * r * bp + .55 * lp + .18 * hp
        return out
    return f


@st(1.60, -14.0)
def fail():
    """情けない 4 音。ミ、レ、ド、ラァ〜〜"""
    s = song(1.6)
    t = [(0, .20), (.245, .20), (.49, .20), (.735, .74)]
    m = "0 .20 E4 .84 ^ ; .245 .20 D4 .82 ^ ; .49 .20 C4 .8 ^ ; .735 .74 A3 .86 ^%v"
    brass(s, P(m), -16, 'trombone', x=-.1, dist=1.3, early=.012, scoop=90, fall=520, vib=(5.2, 34, .02, .10), post=wah(t))
    brass(s, P(m, tr=12), -21, 'trumpet_harmon', x=.3, dist=1.4, early=.012, scoop=90, fall=520, vib=(5.2, 34, .02, .10), stac=None, post=wah(t, 700, 2200))
    hit(s, P("0 .15 A2 .8 ; .245 .15 G2 .76 ; .49 .15 E2 .74 ; .735 .5 A1 .85"), 'bass_pizz', -20, early=.008)
    hit(s, H('0:.7 .245:.62 .49:.6 .735:.8', 50), 'woodblock', -25)
    return s


def make(id):
    from sefx import finish
    g, sec, lv = ST[id]
    y = g()
    if not isinstance(y, np.ndarray):
        y = sum(y.render(jobs=1).values()).mean(1)
    return finish(y, lv, win=.1 if id == 'st.curtain' else .4, sec=sec, tail=min(.35, sec * .3), drive=.8)


if __name__ == '__main__':
    import sys

    import soundfile as sf

    from sefx import loud, onset
    for k in sys.argv[2:] or ST:
        y = make(k)
        sf.write(f'{sys.argv[1]}/{k}.wav', y, SR)
        print(k, f'{len(y) / SR:.2f} 秒 目標 {ST[k][2]} → {loud(y, .4):.1f}  peak {20 * np.log10(np.abs(y).max()):.1f}  頭 {onset(y, .25) / SR * 1000:.1f} ms')
