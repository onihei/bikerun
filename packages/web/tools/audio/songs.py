"""7 曲の譜面と編曲。make('leg0') → mix.Song"""
import numpy as np

from mix import Song
from score import *
from theme import CH_A, CH_A2, CH_B, CM_A, CM_B

J = lambda *a: ' | '.join(x.strip().strip('|').strip() for x in a)
SONGS = {}


def song(f):
    SONGS[f.__name__] = f
    return f


def make(name):
    return SONGS[name]()


def bars(*ps, step=0.5, p=60, v=1.0, a='', bar=4.0):
    """1 小節ずつの刻みを並べる"""
    out = []
    for i, s in enumerate(ps):
        out += grid(s, step, p, v, a, i * bar)
    return out


def rep(ps, n):
    """ps を n 小節になるまで繰り返す"""
    return [ps[i % len(ps)] for i in range(n)]


def swap(ps, **at):
    """決まった小節だけ差し替える: swap(x, b4='...')"""
    q = list(ps)
    for k, s in at.items():
        q[int(k[1:]) - 1] = s
    return q


def gate(ns, g, lo=0.0):
    return [n.copy(d=max(lo, n.d * g)) for n in ns]


def only(ns, a, b):
    """a 小節目の頭から b 小節目の終わりまで (1 から数える)"""
    return [n for n in ns if (a - 1) * 4 - 0.3 <= n.t < b * 4 - 0.3]


def dodge(ns, *mel):
    """旋律と半音でぶつかる和音の音を、抜く"""
    m = [x for q in mel for x in q]
    return [n for n in ns if not any(abs(x.p - n.p) in (1, 13) and min(x.t + x.d, n.t + n.d) - max(x.t, n.t) > .12 for x in m)]


def harm(ns, cs, below=True, lo=48):
    """旋律の下 (上) に、和音の音でハモる"""
    out = []
    for n in ns:
        c = at(cs, n.t + 0.01)
        q = n.p + (-3 if below else 3)
        for _ in range(9):
            if q % 12 in c.pcs and abs(q - n.p) >= 3:
                break
            q += -1 if below else 1
        out.append(n.copy(p=q))
    return out


# ==== 1 軒目: 昼の商店街 ====


@song
def leg0():
    """ちんどん屋。クラリネットが歌い、トランペットが受け、2 周目は入れ替わる"""
    s = Song('leg0', 132, 24, swing=0.605, room='yard', seed=11, breathe=4)
    cs = chords(J(CH_A, CH_A2, CH_B))

    # ---- base: 大太鼓とシンバル (ゴロス)・鉦と平太鼓・チューバ ----
    bd = swap(rep(['9...8...', '9...8..4'], 24), b4='9..6.8.8', b8='9.9.9...', b12='9..68..8', b16='9.9.9.7.', b20='9..6.8.8', b24='9.8.9.98')
    s.add('bd', 'base', bars(*bd), 'struck', 'bd_big', -25.5, 0.05, 2.6, jit=4, lag=-2, let=True, cut=0.06, bend=(1.2, 0.03),
          eq=[('hp', 45), ('pk', 65, 1.0, 2.5), ('pk', 320, 0.9, -5), ('hs', 2500, .7, -3)])
    s.add('cym', 'base', bars(*swap(rep(['..5...6.'], 24), b8='..5...9.', b16='..5.7.7.', b24='..5.6.77')), 'struck', 'crash_tight', -36, 0.14, 2.6, early=0.03,
          jit=6, damp=0.16, eq=[('hp', 700), ('hs', 7000, .7, -7)])
    kO = swap(rep(['9...8...', '9.......'], 24), b4='9...9.8.', b8='9.......', b12='9...9.8.', b16='9...9...', b20='9...9.8.', b24='9...8.9.')
    kM = swap(rep(['..65..65', '..65.565'], 24), b4='.665....', b8='..655656', b12='.665....', b16='..65.65.', b20='.665....', b24='.665.6.6')
    s.add('kane', 'base', bars(*kO, p=88) + bars(*kM, p=88, v=.92, a="'"), 'synth', 'kane', -33.5, -0.42, 2.0, jit=5, eq=[('hp', 900), ('hs', 6000, .7, -8), ('pk', 2600, .9, -3)])
    dr = swap(rep(['......57', '....7.46'], 24), b4='5.657.7.', b8='7.7.7..5', b12='5.657.7.', b16='.57.7.76', b20='5.657.7.', b24='75657.77')
    s.add('hira', 'base', bars(*dr, p=62), 'struck', 'snare1_ns', -30.5, -0.34, 2.1, jit=6, let=True, cut=0.05, eq=[('hp', 120), ('pk', 240, 1, 3), ('hs', 4500, .7, -5)])
    tu = J('C2q rq G1q rq | C2q rq E2q rq | G1q rq D2q rq | F1q rq A1q rq | C2q rq G1q rq | D2q rq A1q rq | G1q rq B1q rq | G1q B1q C2q rq',
           'C2q rq G1q rq | C2q rq E2q rq | D2q rq G1q rq | F1q rq C2q D2q | E2q rq C2q rq | A1q rq D2q rq | G1q rq B1q rq | G1q B1q C2q B1q',
           'A1q rq E2q rq | F1q rq C2q rq | D2q rq A1q rq | E2q rq B1q rq | D2q rq A1q rq | A1q rq E2q rq | D2q rq F#2q rq | G1q B1q D2q F2q')
    s.add('tuba', 'base', gate(seq(tu, .78), .72), 'line', 'tuba', -24.5, 0.16, 3.0, stac='tuba_st', stac_below=0.55, vib=None, jit=9, lag=6, accent=.08, rel=.06,
          eq=[('hp', 38), ('pk', 240, .8, -2.5), ('hs', 1800, .7, -4)])

    # ---- lead ----
    cl = J("""G4q.^~ E4e E4e' C5q.%, | A4q~ G4q% rh | A4q.^~ G4e G4e' D5q.%, | C5q~ A4q% rh |
              E4e~ G4e~ A4q G4e~ A4e~ C5q | A4e~ C5e~ D5q C5e~ D5e~ E5q% | D5q.^~ C5e~ A4e~ G4e E4q* | D4q, E4e~ D4e C4h%""",
           # 2 周目はトランペットに節を渡して、上で飾りを吹く
           """rq E4e:62~ G4e:64~ A4e:66~ G4e:64~ E4e:62~ D4e:62 | E4q:64 rq G4e:72~ A4e:74~ C5e:76~ E5e:78 | D5q.%:72~ B4e:68~ G4q:66 rq | rh A4e:72~ C5e:74~ D5e:76~ C5e:74 |
              C5h@:66 E5h@:68 | rh C5e:76~ D5e:78~ E5q:80 | D5q.^:80~ C5e:78~ A4e:76~ G4e:74 E4q*:72 | D4q:74 E4e:74~ D4e:72 C4q':74 G4e:72~ B4e:76""",
           """C5h^%~ E5q D5q, | C5q.~ A4e~ A4h% | A4h^%~ C5q A4q, | G4q.~ E4e~ E4h% |
              rh E5e:68~ D5e:66~ C5e:66~ A4e:66 | rh A5e:72~ G5e:70~ E5e:70~ D5e:68 | E5q.%~ D5e~ C5q, A4q | D5h@:76 G4e:72~ A4e:74~ B4e:76~ D5e:80""")
    cln = mono_line(seq(cl, .82, 12))
    s.add('clarinet', 'lead', cln, 'line', 'clarinet', -21.3, -0.30, 1.6, ride=[(1, 8, .8), (9, 16, -2), (17, 20, .5), (21, 24, -2)], stac='clarinet_st', vib=(6.0, 30, .15, .09), slur=.036, jit=7, lag=4, scoop=170, tilt=7,
          eq=[('pk', 900, .7, 1.5), ('pk', 2600, .8, -2), ('hs', 5500, .7, -4)])
    tp = J("""rw | rh E4e':74 G4e':76 C5q>:80 | rw | rh F4e':74 A4e':76 C5q>:80 | rw | rw | rw | rh rq G4q:70^""",
           """G4q.^~ E4e E4e' C5q. | A4q~ G4q rh | A4q.~ G4e G4e' D5q. | C5q~ A4q rh |
              E4e~ G4e A4q G4e~ A4e C5q | A4e~ C5e D5q C5e~ D5e E5q> | D5q.~ C5e~ A4e~ G4e E4q | D4q E4e~ D4e C4h""",
           """rw | rh E4e':66 A4e':68 C5q:72 | rw | rh B3e':66 E4e':68 G4q:72 |
              D4e~ E4e~ G4q A4h% | C5e~ D5e~ E5q D5h% | E5q.~ D5e~ C5q A4q | D5h.% rq""")
    tpn = mono_line(seq(tp, .80))
    s.add('trumpet', 'lead', tpn, 'line', 'trumpet', -22.3, 0.34, 2.0, ride=[(9, 16, 1.2), (21, 24, 1.2)], stac='trumpet_st', vib=(5.5, 15, .28, .04), jit=7, lag=2, tilt=10, rel=.06,
          eq=[('pk', 1100, .7, 1.0), ('pk', 2900, .8, -4), ('hs', 6000, .7, -4)])
    tb = J('C3h.:62 G3q:62 | E3h:62 rh | B2h.:62 G3q:62 | A3h:64 rq C3q:64^ | E3h:62 G3h:62 | F#3h:64 A3h:64 | G3h:64~ F3h:62 | F3h:62 E3q:64 rq',
           'E3h.:64~ G3q:62 | G3h:64 rq C3q:66^ | F3h:64~ B2h:62 | C3h:64 rq F3q:66^ | G3h:66~ E3h:64 | G3h:66~ F#3h:66 | F3h.:66~ D3q:64 | F3h:64 E3q:66 G3q:70^',
           'A3h.:66 G3q:62 | A3h:64 rq C3q:66^ | F3h.:64 D3q:62 | G3h:64 rq E3q:66^ | F3h:64~ A3h:64 | G3h:66~ C4h:68 | F#3h:68~ A3h:68 | B3h:70~ G3q:68 rq')
    s.add('trombone', 'lead', mono_line(seq(tb, .64)), 'line', 'trombone', -28.5, 0.52, 2.8, stac='trombone_st', slur=.09, vib=(5.2, 12, .3, .03), jit=9, lag=6, scoop=260,
          eq=[('hp', 90), ('pk', 2400, .8, -3), ('hs', 5000, .7, -4)])
    ac = comp(cs, swap(rep(['..6...6.', '..6...65'], 24), b4='..6.6.6.', b8='..6.6...', b16='..6.6...', b24='..5.5.67'), 24, 57, 72, 3, v=.82)
    s.add('accordion', 'lead', dodge(ac, tpn, cln), 'struck', 'accordion', -29.0, 0.12, 2.6, attack=.012, damp=.07, jit=7, lag=3, eq=[('hp', 220), ('pk', 2600, .8, -3.5), ('hs', 6000, .7, -4)])

    # ---- hot: 合いの手 ----
    pc = J("""rw | rh re G5e':70 C6q>:76 | rw | rh re A5e':70 C6q>:76 | re C6e':66 rq re E6e':68 rq | re D6e':68 rq re F#6e':70 rq | D6h@:68 G5e:64~ A5e:66~ B5q:68 | rq B5e:68~ D6e:70 E6q>:76 rq""",
           """E5e:62~ G5e:64~ C6e:66~ G5e:64~ E5e:62~ G5e:64~ C6e:66 re | re E6e:72~ D6e:70~ C6e:68~ A5q':66 rq | A5e:64~ C6e:66~ D6e:68~ A5e:64~ G5e:64~ B5e:66~ D6e:68 re | re C6e:72~ D6e:72~ C6e:70~ A5q':68 rq |
              re C6e':68 rq re E6e':70 rq | re C6e':68 rq re D6e':70 rq | D6h@:70 B5e:68~ D6e:70~ E6q:72 | rq D6e:70~ B5e:68 C6q>:78 rq""",
           """rw | rh A5e:66~ C6e:68~ E6q:72 | rw | rh G5e:66~ B5e:68~ E6q:72 |
              rh A5h@:66 | rh D6h@:70 | re F#5e:66 A5e:68 D6e:72 A5q':68 rq | D6h@:74 G5e:70~ A5e:72~ B5e:74~ D6e:80""")
    s.add('piccolo', 'hot', mono_line(seq(pc, .7)), 'line', 'piccolo', -30.5, -0.52, 2.8, stac='piccolo_st', stac_below=.24, vib=(5.9, 18, .2, .06), jit=8, eq=[('hs', 5000, .7, -4)])
    sb = ['.6.6.6.6', '.6.6.6.6', '.6.6.6.6', '.6.6.665', '.6.6.6.6', '.6.6.6.6', '.6.6.6.6', '.6.66...']
    s.add('tamb', 'hot', bars(*rep(sb, 24)), 'struck', 'tamb', -36.5, 0.62, 2.6, jit=5, let=True, eq=[('hp', 1500), ('hs', 8000, .7, -6)])
    wb = ['8.569.56', '8.56965.', '8.569.56', '85698.8.']
    s.add('wood', 'hot', bars(*rep(wb, 24), step=.5, p=57), 'struck', 'woodblock', -34.5, -0.60, 2.4, jit=4, let=True, cut=.05, eq=[('hp', 300), ('pk', 2200, .9, -3)])
    cp = ['..8...8.', '..8..68.', '..8...8.', '..8.7.8.']
    s.add('claps', 'hot', bars(*rep(cp, 24)), 'raw', claps, -31.5, 0.25, 3.2, jit=6)
    sn = rep(['..454.45', '4545..45', '..454.45', '45457788'], 24)
    s.add('snare', 'hot', bars(*sn), 'struck', 'snare_hi', -34.5, 0.0, 2.8, jit=5, let=True, cut=.03, eq=[('hp4', 190), ('hs', 5000, .7, -5)])
    hr = J("""re [E4,G4]e':72 rq rh | rh rq re [E4,G4,C5]e':82 | re [F4,A4]e':72 rq rh | rh rq re [F4,A4,C5]e':82 | rq [E4,G4]e':76 re rq [G4,C5]e':78 re | rq [F#4,A4]e':78 re rq [A4,D5]e':80 re | rh [F4,B4]e':76 re [F4,B4]e':78 re | rh [E4,G4,C5]e':80 re rq""",
           """re [E4,G4]e':72 rq rh | rh rq re [E4,G4,C5]e':82 | re [F4,A4]e':72 rq rh | rh rq re [F4,A4,C5]e':82 | rq [E4,G4]e':76 re rq [G4,C5]e':78 re | rq [G4,C5]e':78 re rq [F#4,A4]e':80 re | rh [F4,B4]e':76 re [F4,B4]e':78 re | rh [E4,G4,C5]e':80 re rq""",
           """rw | rh [A4,C5]e':74 re [A4,C5]e':78 re | rw | rh [G4,B4]e':74 re [G4,B4]e':78 re | rh re [F4,A4]e':76 rq | rh re [E4,A4]e':78 rq | rq [F#4,A4]e':76 re rq [F#4,A4]e':78 re | [F4,G4,B4]q':80 [F4,G4,B4]q':82 [F4,B4,D5]q':86 rq""")
    s.add('stabs', 'hot', dodge(seq(hr, .8), tpn, cln), 'struck', 'trumpet_st', -30.0, 0.42, 2.9, early=.04, damp=.06, jit=8, eq=[('hp', 200), ('pk', 2800, .8, -4), ('hs', 6000, .7, -4)])
    return s


def claps(song, buf, ev, rng):
    """手拍子 5 人ぶん。短い雑音を、人ごとに高さと間合いを変えて重ねる"""
    from dsp import SR, add_at, add_circ, filt
    from player import vel
    for e in ev:
        for k in range(5):
            r = np.random.default_rng(1000 + k)
            f = 950 + 260 * k + r.normal(0, 60)
            n = int(.09 * SR)
            t = np.arange(n) / SR
            y = rng.standard_normal(n) * np.exp(-t / (.0045 + .0012 * k)) * (1 - np.exp(-t / .0003))
            y = filt(y, ('bp', f, 1.1), ('hp', 500)) * 2.2 + 0.35 * filt(y, ('bp', f * 2.3, 1.4))
            (add_circ if song.circ else add_at)(buf, y * vel(e.v) * (0.8 + .2 * rng.random()), round((e.t + rng.normal(0, .006) + .002 * k) * SR))


# ==== 2 軒目: 夕焼けの川沿い ====

@song
def leg1():
    """アコーディオンとギター。同じ節を短調の和音に乗せる。3-3-2 の軽いマンボ"""
    s = Song('leg1', 138, 24, swing=0.5, room='studio', seed=21, breathe=6)
    cs = chords(J(CM_A, CM_B, CM_A))

    # ---- base ----
    root = lambda c, near: bass_note(c.bass, 28, 43, near)
    ba, prev = [], 33
    for b in range(24):
        c, c2 = at(cs, b * 4), at(cs, b * 4 + 2)
        r = root(c, prev)
        f = root(c2, r) if c2 is not c else (r + 7 if r + 7 <= 43 else r - 5)
        o = r + 12 if r + 12 <= 45 else r
        t = b * 4
        if b % 4 == 3:  # 4 小節目は、次の根音へ歩いて渡す
            nx = root(at(cs, (b + 1) % 24 * 4), r)
            walk = {0: [r, f, o, nx + (2 if nx < o else -2)]}[0]
            ba += [Note(t, 1.0, walk[0], .84), Note(t + 1.5, .9, walk[1], .70), Note(t + 2.5, .5, walk[2], .68), Note(t + 3, .9, walk[3], .78)]
        else:
            ba += [Note(t, 1.4, r, .86), Note(t + 1.5, 1.4, f, .72), Note(t + 3, .85, o if b % 2 else f, .76)]
            if b % 8 == 6:
                ba.append(Note(t + 3.5, .45, r, .6))
        prev = r
    s.add('bass', 'base', ba, 'struck', 'bass_pizz', -23.3, 0.06, 2.0, body=-9, jit=6, lag=3, damp=.10, early=.02, cut=.02, eq=[('hp', 38), ('pk', 90, 1, 1.5), ('pk', 300, .9, -2.5), ('hs', 2200, .7, -3)])
    cl = ['7..7..7.', '..7.7...']
    s.add('clave', 'base', bars(*swap(rep(cl, 24), b8='..7.7.75', b16='..7.7.75', b24='..7.75.7'), p=55), 'struck', 'claves', -35.5, -0.55, 2.8, jit=3, let=True, eq=[('pk', 2600, 1, -4), ('hs', 5000, .7, -5)])
    bh = ['8.4.6.4.', '8.4.6.45', '8.4.6.4.', '8.44655.']
    bl = ['......7.', '......7.', '......7.', '.......7']
    s.add('bongo', 'base', bars(*rep(bh, 24)), 'struck', 'bongo_h', -31.5, -0.36, 2.2, jit=5, vj=.08, let=True, cut=.05, eq=[('hp', 160), ('hs', 5000, .7, -4)])
    s.add('bongo_o', 'base', bars(*rep(bl, 24)), 'struck', 'bongo_l', -31.5, -0.30, 2.2, jit=5, let=True, cut=.08, eq=[('hp', 120)])
    co = ['..5...78', '..5...78', '..5...78', '..5.7.78']
    s.add('conga', 'base', bars(*rep(co, 24)), 'struck', 'conga_n', -29.5, 0.38, 2.6, jit=6, vj=.07, let=True, cut=.08, eq=[('hp', 90), ('pk', 420, .9, -2), ('hs', 4500, .7, -4)])
    s.add('maraca', 'base', bars(*rep(['73536353', '73536355'], 24)), 'struck', 'maraca', -38.5, 0.60, 2.5, jit=5, vj=.10, early=.05, eq=[('hp', 2500), ('hs', 8000, .7, -5)])

    # ---- lead ----
    ac = J("""G4q.^~ E4e~ E4e C5q.%, | A4q~ G4q.%~ E4e:60~ D4e:58~ E4e:60 | A4q.~ G4e~ G4e D5q.%, | C5q~ A4q.%~ G4e:60~ E4e:58~ G4e:60 |
              E4e~ G4e~ A4q G4e~ A4e~ C5q | A4e~ C5e~ D5q C5e~ D5e~ E5q% | D5q.^%~ C5e~ A4e~ G4e E4q, | D4q E4e~ D4e~ C4h%""",
           """E4h:58~ G4h:60 | A4h.%:62 rq | F4h:60~ A4h:60 | B4h.%:62 rq | A4h:60~ F4h:60 | G4h:62~ E4h:60 | F4h:62~ A4h:62 | A4h:64~ B4h%:66""",
           """C4q.:66~ C4e:62~ C4e:62 E4q.:66 | E4q:66~ E4q.%:64~ D4e:60~ E4e:62~ G4e:64 | F4q.:66~ E4e:62~ E4e:62 A4q.:68 | A4q:68~ F4q.%:64~ C4e:60~ D4e:60~ C4e:62 |
              C4e:62~ E4e:64~ E4q:66 E4e:64~ E4e:66~ A4q:68 | F4e:66~ A4e:68~ A4q:70 A4e:70~ A4e:72~ C5q%:74 | B4q.^:74~ A4e:70~ G4e:68~ E4e:66 B3q:64 | B3q:62 B3e:62~ B3e:62~ A3h%:64""")
    acn = mono_line(seq(ac, .80))
    aceq = [('hp', 180), ('pk', 700, .8, 1.5), ('pk', 2500, .8, -3.5), ('hs', 6000, .7, -4)]
    kw = dict(vib=(4.6, 5, .3, .05), slur=.03, stac=None, shape=1.2, rel=.05, attack=.018, even=.15, hpf=0, eq=aceq, lag=3)
    s.add('accordion', 'lead', acn, 'line', 'accordion', -21.6, -0.16, 1.7, ride=[(9, 24, -3)], jit=7, **kw)
    # 左右のリードをわずかにずらして重ねる (ミュゼットの、うねる響き)
    s.add('accordion_m', 'lead', tr(only(acn, 1, 16), .11), 'line', 'accordion2', -27.5, -0.10, 1.7, jit=7, **kw)
    vn = J("""rw | rh re C5e:62~ E5e:66~ G5e:68 | rw | rh re C5e:62~ E5e:66~ A5e:70 | rw | rw | rw | rh re E5e:66~ D5e:66~ B4e:64""",
           """C5h^%~ E5q~ D5q, | C5q.~ A4e~ A4h% | A4h^%~ C5q~ A4q, | G4q.~ E4e~ E4h% |
              D4e~ E4e~ G4q~ A4h% | C5e~ D5e~ E5q~ D5h% | E5q.^%~ D5e~ C5q~ A4q, | D5h.%<~ E5q:84""",
           """G4q.^~ E4e~ E4e C5q.%, | A4q~ G4q% rh | A4q.^~ G4e~ G4e D5q.%, | C5q~ A4q% rh |
              E4e~ G4e~ A4q G4e~ A4e~ C5q | A4e~ C5e~ D5q C5e~ D5e~ E5q% | D5q.^%~ C5e~ A4e~ G4e E4q, | D4q E4e~ D4e~ C4h%""")
    gt = []
    for b in range(24):
        o = [0, 2, 3, 1, 2, 3, 1, 2] if b % 2 == 0 else [0, 2, 3, 2, 1, 3, 2, 1]
        for i, k in enumerate(o):
            v = voicing(at(cs, b * 4 + i * .5), 50, 68, 4, None)
            if len(v) < 4:
                v = tuple(v) + (v[0] + 12,)
            edge = 4 if at(cs, b * 4) is at(cs, b * 4 + 3) else (2 if i < 4 else 4)
            gt.append(Note(b * 4 + i * .5, min(1.3, edge - i * .5), v[k], [.80, .56, .62, .70, .56, .62, .72, .56][i]))
    s.add('guitar', 'lead', dodge(gt, acn, mono_line(seq(vn, .8))), 'struck', 'nylon', -27.0, 0.40, 1.8, jit=6, lag=2, damp=.25, cut=.02, eq=[('hp', 110), ('pk', 220, .9, -2), ('pk', 2600, .8, -3)])
    vnn = seq(vn, .80)
    vnn = [n if n.t < 31.7 else n.copy(p=n.p + (0 if n.t < 63.7 else 12)) for n in vnn]
    s.add('violin', 'lead', mono_line(vnn), 'line', 'violin', -23.6, 0.20, 2.0, ride=[(9, 24, 2)], stac='violins_spic', stac_below=.0, vib=(5.7, 22, .16, .05), slur=.05, jit=9, lag=8, attack=.03, scoop=90, dyn=[(0, .92), (31, .92), (32, 1.06), (96, 1.06)],
          eq=[('hp', 180), ('pk', 2800, .8, -3), ('hs', 6000, .7, -4)])

    # ---- hot ----
    fl = J("""rw | rh A5e:66~ C6e:68~ E6q%:72 | rw | rh C6e:68~ A5e:66~ C6q%:66 | rh re E5e':64 G5e':66 A5e':68 | rh re A5e':66 C6e':68 E6e':72 | B5q.%:70~ A5e:66~ G5q:66 rq | rq E5e:62~ G5e:64~ A5h@:68""",
           """rh E5e:60~ G5e:62~ A5e:64~ C6e:66 | A5h@:66 rh | rh D5e:60~ F5e:62~ A5e:64~ C6e:66 | B5h@:66 rh | rw | rq G5e:64~ A5e:66~ C6e:68~ D6e:70~ E6q:72 | rh A5e:68~ C6e:70~ D6q:72 | E6h@:74 D6e:72~ B5e:70~ A5e:68~ G5e:66""",
           """rh re E5e':64 G5e':66 A5e':68 | rh A5e:68~ C6e:70~ E6q%:74 | rh re D5e':64 A5e':66 C6e':68 | rh C6e:70~ A5e:68~ C6q%:68 | rh re G5e':66 A5e':68 C6e':70 | rh re C6e':68 D6e':70 E6e':74 | rh B5e:70~ D6e:72~ E6q:74 | rq B5e:68~ G5e:66~ A5h@:70""")
    s.add('flute', 'hot', mono_line(seq(fl, .72)), 'line', 'flute', -28.3, -0.46, 2.2, stac='flute_st', vib=(5.2, 14, .2, .09), jit=8, eq=[('hs', 5000, .7, -3)])
    # マンドリンふうの、細かい刻み
    md, prevv = [], None
    for b in range(24):
        c = at(cs, b * 4)
        v = voicing(c, 64, 79, 2, prevv)
        prevv = v
        if b % 2 == 0:
            st = [(0.0, 3.0)] if b % 4 == 0 else [(0.0, 2.0), (2.5, 1.0)]
            for (a0, d0) in st:
                m = int(d0 / .125)
                for i in range(m):
                    for q in v:
                        md.append(Note(b * 4 + a0 + i * .125, .125, q, .50 + .22 * np.sin(np.pi * (i + .5) / m) + (.05 if i % 2 == 0 else 0), raw=True))
    s.add('mandolin', 'hot', dodge(md, vnn), 'struck', 'steel', -31.0, 0.58, 2.0, jit=4, vj=.08, damp=.05, cut=.01, eq=[('hp', 300), ('pk', 2800, .8, -4), ('hs', 6000, .7, -4)])
    s.add('claps', 'hot', bars(*rep(['...7..7.', '...7..76'], 24)), 'raw', claps, -33.0, -0.2, 3.0, jit=7)
    s.add('guiro', 'hot', bars(*rep(['8...5...', '8...5.5.'], 24)), 'struck', 'guiro_h', -36.5, 0.7, 2.6, jit=5, early=.03, let=True, eq=[('hp', 900), ('pk', 2800, .8, -4), ('hs', 6000, .7, -4)])
    qn = ['..5.7..6', '.6..5.77', '..5.7..6', '.6.7.777']
    s.add('quinto', 'hot', bars(*rep(qn, 24)), 'struck', 'quinto_n', -31.5, 0.30, 2.4, jit=5, vj=.08, let=True, cut=.06, eq=[('hp', 180), ('hs', 5000, .7, -4)])
    return s


# ==== 3 軒目: 宵の坂の町 ====


def walk(text, v=.80, ghost=(), slide=()):
    """歩くベース。ghost に入れた拍の裏で、低い弦を引っかける"""
    ns = seq(text, v)
    out = []
    for n in ns:
        k = int(round(n.t))
        out.append(n.copy(d=n.d * .92, v=n.v * (1.0 if k % 2 == 0 else .93)))
        if k % 16 in ghost:
            out.append(Note(n.t + .5, .22, n.p, .42, "'"))
    return out


@song
def leg2():
    """三味線とウッドベースのブギウギ。隙間にはピアノが「コロコロ」と返す"""
    s = Song('leg2', 144, 24, swing=0.645, room='club', seed=31, breathe=3)
    A1, A2 = 'C6 | C7 | G9 | F7 | C6 | D9 | G7 | G7 C6', 'C6 | C7 | G9 | F7 | C6 | Am7 D9 | G7 | G7 C6'
    B1 = 'Am7 | F9 | Dm7 | Em7 | Dm7 | Am7 | D9 | G7'
    cs = chords(J(A1, A2, B1))

    # ---- base ----
    wb = J('C2q E2q G2q A2q | Bb2q A2q G2q E2q | G1q B1q D2q F2q | F2q C2q A1q F1q | C2q E2q G2q E2q | D2q F#2q A2q F#2q | G2q D2q B1q D2q | G1q B1q C2q G1q',
           'C2q C2q E2q G2q | A2q Bb2q A2q G2q | G1q A1q B1q D2q | F2q Eb2q D2q C2q | E2q G2q C2q E2q | A1q C2q D2q F#2q | G2q F2q D2q B1q | G1q B1q C2q B1q',
           'A1q C2q E2q G2q | F2q A2q C3q A2q | D2q F2q A2q F2q | E2q G2q B2q G2q | D2q F2q A2q C3q | A2q G2q E2q C2q | D2q F#2q A2q C3q | B2q G2q D2q G1q')
    s.add('bass', 'base', walk(wb, .82, ghost=(3, 7, 11, 13, 15)), 'struck', 'bass_ac', -22.6, 0.05, 1.8, body=-8, jit=5, lag=-1, damp=.05, cut=.02, vj=.05,
          eq=[('hp', 40), ('pk', 95, 1, 1.5), ('pk', 260, .9, -2), ('pk', 900, .9, 2), ('hs', 2600, .7, -3)])
    s.add('slap', 'base', bars(*rep(['..7...7.', '..7...75', '..7...7.', '..7..57.'], 24)), 'struck', 'cajon', -33.5, 0.05, 1.8, jit=4, let=True, eq=[('hp', 900), ('pk', 2600, .9, -3), ('hs', 6000, .7, -5)])
    s.add('hat', 'base', bars(*swap(rep(['8.758.75'], 24), b8='8.757777', b16='8.757777', b24='8.759.99')), 'struck', 'hat', -36.0, 0.40, 2.3, jit=4, vj=.08, damp=.05, eq=[('hp', 1800), ('hs', 8000, .7, -6)])
    s.add('hat_foot', 'base', bars(*rep(['..7...7.'], 24)), 'struck', 'hat_foot', -38.0, 0.40, 2.3, jit=4, early=.02, let=True, eq=[('hp', 900), ('hs', 8000, .7, -5)])
    s.add('kick', 'base', bars(*swap(rep(['8...7...', '8...7..5'], 24), b8='8..68...', b16='8..68...', b24='8.7.8.88')), 'struck', 'bd2', -28.5, 0.0, 2.2, jit=4, damp=.12, cut=.05, eq=[('hp', 42), ('pk', 70, 1, 2), ('pk', 350, .9, -5), ('hs', 2500, .7, -3)])
    sn = swap(rep(['..6..36.', '..6...63'], 24), b4='..6.456.', b8='..6.5788', b12='..6.456.', b16='..6.5788', b20='..6.456.', b24='..657789')
    s.add('snare', 'base', bars(*sn), 'struck', 'snare_hi', -31.5, 0.12, 2.3, jit=5, vj=.08, damp=.12, cut=.04, eq=[('hp4', 170), ('pk', 2800, .9, -3), ('hs', 6000, .7, -4)])

    # ---- lead: 三味線 ----
    sh = J("""G4e G4e' G4e' E4e E4e' C5q. | A4e A4e' G4q^ rh | A4e A4e' A4e' G4e G4e' D5q. | C5e C5e' A4q^ rh |
              E4e G4e A4e A4e' G4e A4e C5e C5e' | A4e C5e D5e D5e' C5e D5e E5q^ | D5e D5e' D5e' C5e A4e G4e E4e E4e' | D4e D4e' E4e D4e C4e C4e' C4q""",
           """rw | rh C5e:66 A4e:62 G4e:66 A4e:70 | rw | rh C5e:68 D5e:70 C5e:68 A4e:70 | rh G4e:62 A4e:64 C5e:68 E5e:72 | rh C5e:68 D5e:70 E5q^:76 | re D5e':70 re C5e':68 re A4e':66 re G4e':66 | D4e:70 E4e:72 G4e:74 A4e:76 C5e:78 C5e':72 C5q:78""",
           """A3e:62 E4e:64 A4e:66 C5e:70 E5e:74 C5e:68 A4e:66 E4e:62 | A3e:62 C4e:62 F4e:64 A4e:68 C5e:72 A4e:66 F4e:64 C4e:60 | D4e:62 F4e:64 A4e:66 C5e:70 D5e:74 C5e:68 A4e:66 F4e:62 | E4e:62 G4e:64 B4e:66 D5e:70 E5e:74 D5e:68 B4e:66 G4e:62 |
              D4e E4e G4e G4e' A4e A4e' A4e' A4e | C5e D5e E5e E5e' D5e D5e' D5e' D5e | E5e E5e' E5e' D5e C5e C5e' A4e A4e' | D5e> D5e' D5e' D5e G4e:74 A4e:76 B4e:78 D5e:82""")
    shn = seq(sh, .80)
    s.add('shamisen', 'lead', shn, 'synth', 'shamisen', -21.4, -0.18, 1.5, ride=[(1, 8, .5), (9, 16, -2), (17, 24, -3.5)], jit=5, lag=-1, vj=.07, accent=.05, eq=[('hp', 130), ('pk', 2600, .8, -2.5), ('hs', 6000, .7, -3)])
    # テナーサックス: 2 周目の旋律と、B の歌
    sx = J("""rw | rw | rw | rw | rw | rw | rw | rh rq E4e:70~ F#4e:74""",
           """G4q.^~ E4e E4e' C5q.%> | A4q~ G4q.% re rq | A4q.^~ G4e G4e' D5q.%> | C5q~ A4q.% re rq |
              E4e~ G4e A4q' G4e~ A4e C5q' | A4e~ C5e D5q' C5e~ D5e E5q> | D5q.^~ C5e~ A4e~ G4e E4q | D4q^ E4e~ D4e C4h%""",
           """C5h^%~ E5q D5q | C5q.~ A4e~ A4h% | A4h^%~ C5q A4q | G4q.~ E4e~ E4h% |
              D4e~ E4e~ G4q A4h% | C5e~ D5e~ E5q D5h% | E5q.^~ D5e~ C5q A4q | D5h.%v rq""")
    sxn = mono_line(seq(sx, .80))
    s.add('sax', 'lead', sxn, 'line', 'sax', -22.6, 0.24, 1.9, ride=[(9, 16, 1.3), (17, 24, 2)], stac='sax_st', stac_below=.19, vib=(5.3, 24, .22, .07), slur=.045, jit=8, lag=12, scoop=190, tilt=8,
          eq=[('hp', 110), ('pk', 1200, .8, 1), ('pk', 2700, .8, -3.5), ('hs', 6000, .7, -4)])
    # ピアノ: 右手の合いの手と、裏の和音
    pn = comp(cs, swap(rep(['.6..6..6', '..6..6..'], 24), b8='.6.6....', b16='.6.6....', b24='6..6..6.'), 24, 55, 71, 3, v=.72, rootless=True)
    pf = seq(J("""rw | rh G4e:64 C5e:66 E5e:72 [E5,C6]e':80 | rw | rh A4e:66 C5e:70 D5e:74 [F5,C6]e':80 | rw | rw | rw | rh rq G5t:62 E5t:60 C5t:58""",
                  """rw | rh G5t:70 E5t:66 C5t:62 A4t:60 G4t:60 E4t:58 | rw | rh A5t:70 F5t:66 C5t:64 A4t:62 C5t:64 F5t:68 | rw | rw | rw | rh rq E5t:62 G5t:66 C6t:70""",
                  """rw | rh A5t:62 C6t:66 A5t:62 F5t:60 C5t:58 A4t:56 | rw | rh B5t:62 G5t:60 E5t:58 B4t:56 G4t:54 E4t:54 | rw | rw | rw | rh [G4,B4,F5]e':74 [G4,B4,F5]e':76 [G4,D5,G5]q:82"""), .7)
    s.add('piano', 'lead', dodge(pn, sxn, shn) + pf, 'struck', 'piano', -26.6, -0.44, 2.4, jit=6, lag=4, vj=.06, damp=.10, eq=[('hp', 160), ('pk', 380, .8, -2), ('pk', 2700, .8, -3), ('hs', 6000, .7, -4)])

    # ---- hot ----
    s.add('claps', 'hot', bars(*rep(['..9...9.', '..9...98'], 24)), 'raw', claps, -29.5, -0.15, 2.8, jit=6)
    s.add('cowbell', 'hot', bars(*rep(['8.5.7.5.', '8.5.7.65'], 24), p=58), 'struck', 'cowbell_m', -35.5, 0.60, 2.3, jit=4, let=True, eq=[('hp', 400), ('pk', 2600, .9, -4), ('hs', 6000, .7, -4)])
    br = J("""rw | re [E4,G4,Bb4]e':80 re [E4,G4,C5]e':84 rh | rw | re [Eb4,A4,C5]e':80 re [F4,A4,D5]e':84 rh | rh [E4,G4,C5]e':74 re [E4,A4,C5]e':78 re | rh [F#4,A4,C5]e':76 re [F#4,A4,D5]e':82 re | [F4,B4,D5]q':80 rq re [F4,B4,D5]e':84 rq | rh re [E4,G4,C5]e':86 rq""",
           """re [E4,G4,C5]e':74 rq rh | re [E4,G4,Bb4]e':80 re [E4,G4,C5]e':84 rh | re [F4,A4,B4]e':74 rq rh | re [Eb4,A4,C5]e':80 re [F4,A4,D5]e':84 rh | rh [E4,G4,C5]e':74 re [E4,A4,C5]e':78 re | rh [F#4,A4,C5]e':76 re [F#4,A4,D5]e':82 re | [F4,B4,D5]q':80 rq re [F4,B4,D5]e':84 rq | rh re [E4,G4,C5]e':86 rq""",
           """rh re [E4,A4,C5]e':78 rq | rh [Eb4,A4,C5]e':76 re rq | rh re [F4,A4,C5]e':78 rq | rh [G4,B4,D5]e':76 re rq | rh re [F4,A4,C5]e':78 rq | rh re [G4,A4,C5]e':80 rq | [F#4,A4,C5]e':78 re [F#4,A4,C5]e':80 re [F#4,A4,D5]e':82 re [F#4,A4,D5]e':84 re | [F4,B4,D5]q':84 [F4,B4,D5]e':80 [F4,B4,D5]e':84 [F4,B4,G5]q:90 rq""")
    brn = dodge(seq(br, .8), sxn, shn)
    s.add('brass', 'hot', brn, 'struck', 'trumpet_st', -28.6, 0.46, 2.6, early=.04, damp=.05, jit=6, eq=[('hp', 220), ('pk', 2800, .8, -4), ('hs', 6000, .7, -4)])
    s.add('brass_lo', 'hot', tr(brn, -12), 'struck', 'trombone_st', -31.0, 0.34, 2.7, early=.04, damp=.05, jit=8, eq=[('hp', 110), ('hs', 4000, .7, -5)])
    s.add('pon', 'hot', bars(*rep(['........', '......8.', '........', '.....78.'], 24), p=65), 'struck', 'ethnic_h', -31.0, -0.55, 2.6, jit=6, let=True, bend=(-3.5, .045), eq=[('hp', 180), ('hs', 4000, .7, -5)])
    ph = []
    for b in range(24):
        c = at(cs, b * 4)
        k = voicing(c, 74, 88, 2)
        if b % 4 in (0, 2):
            for i in range(12):
                ph.append(Note(b * 4 + i / 3, 1 / 3, k[i % 2] if b % 8 < 4 else k[(i + 1) % 2], .52 + .16 * (i % 3 == 0) + .012 * i, "", raw=True))
    s.add('piano_hi', 'hot', dodge(ph, sxn), 'struck', 'piano', -31.5, -0.52, 2.5, jit=4, damp=.05, cut=.03, eq=[('hp', 400), ('pk', 2700, .8, -3.5), ('hs', 6000, .7, -4)])
    return s


# ==== 4 軒目: 雨の夜の電車通り ====


@song
def leg3():
    """弱音器のトランペットとヴィブラフォン。街灯のにじむマンボ"""
    s = Song('leg3', 152, 32, swing=0.5, room='club', seed=41, breathe=4)
    s.tone = (('pk', 5500, .6, -3.5),)
    A1 = 'Am9 | Am7/G | Dm9 | F9 | Am9 | D9 | E7#9 | E7 Am6'
    B1 = 'Am7 | Fmaj7 | Dm9 | Em7 | Dm9 | Am7 | D9 | E7#9'
    C1 = 'Am7 | D9 | Am7 | D9 | Fmaj7 | Fmaj7 | E7#9 | E7#9'
    cs = chords(J(A1, B1, A1, C1))

    # ---- base: 裏へ裏へと食い込むベース ----
    ba, prev = [], 33
    for b in range(32):
        c, c2 = at(cs, b * 4), at(cs, b * 4 + 2)
        nx = at(cs, ((b + 1) % 32) * 4)
        r = bass_note(c.bass, 28, 43, prev)
        r2 = bass_note(c2.root, 28, 43, r)
        f = r2 if c2 is not c else (bass_note((c.root + 7) % 12, 28, 45, r + 5))
        n1 = bass_note(nx.bass, 28, 43, r)
        t = b * 4
        if b % 8 == 0:
            ba.append(Note(t, 1.2, r, .86))
        elif b % 8 == 7:
            ba += [Note(t, .9, r, .82), Note(t + 1, .45, r, .6)]
        ba.append(Note(t + 1.5, 1.35, f, .78))
        if b % 4 == 3:
            ba.append(Note(t + 2.5, .4, f, .55))
        ba.append(Note(t + 3, 2.35 if (b + 1) % 8 not in (0, 7) else .95, n1, .86))
        prev = n1
    s.add('bass', 'base', mono_line(ba), 'struck', 'bass_ac', -22.4, 0.04, 1.8, body=-8, jit=5, lag=2, damp=.07, cut=.02, eq=[('hp', 38), ('pk', 85, 1, 1.5), ('pk', 280, .9, -2.5), ('pk', 800, .9, 1.5), ('hs', 2200, .7, -4)])
    ht = ['443.343.', '443.343.']
    s.add('conga_h', 'base', bars(*rep(ht, 32)), 'struck', 'conga_tap', -35.5, 0.36, 2.2, jit=5, vj=.10, let=True, cut=.03, eq=[('hp', 120)])
    s.add('conga_s', 'base', bars(*rep(['..8.....', '..8..5..'], 32)), 'struck', 'quinto_m', -33.5, 0.36, 2.2, jit=5, let=True, cut=.05, eq=[('hp', 150), ('hs', 5000, .7, -4)])
    co = swap(rep(['......78', '......78', '......78', '...7..78'], 32), b8='......78', b16='...7.678', b24='......78', b32='..7.7878')
    s.add('conga_o', 'base', bars(*co), 'struck', 'conga_n', -28.6, 0.38, 2.2, jit=5, vj=.06, let=True, cut=.08, eq=[('hp', 85), ('pk', 400, .9, -2), ('hs', 4500, .7, -4)])
    ca = ['8.7.87.7', '8.78.7.7']
    s.add('cascara', 'base', bars(*rep(ca, 32), p=57), 'struck', 'rimclick', -34.5, -0.46, 2.3, jit=4, vj=.07, let=True, eq=[('hp', 300), ('pk', 2500, .9, -4), ('hs', 6000, .7, -5)])
    s.add('clave', 'base', bars(*rep(['..7.7...', '7..7..7.'], 32), p=53), 'struck', 'claves', -37.0, 0.58, 3.0, jit=3, let=True, eq=[('pk', 2600, 1, -4), ('hs', 5000, .7, -5)])
    s.add('swirl', 'base', bars(*rep(['6...5...', '6...5.4.'], 32)), 'struck', 'br_swirl', -36.5, -0.2, 2.4, jit=6, let=True, early=.02, eq=[('hp', 700), ('hs', 8000, .7, -5)])
    s.add('ride', 'base', bars(*swap(rep(['7.5.6.5.'], 32), b8='7.5.....', b16='7.5.8...', b24='7.5.....', b32='7.5.8.8.')), 'struck', 'cym_susp', -38.5, -0.36, 2.4, jit=5, vj=.07, damp=.5, cut=.25, eq=[('hp', 900), ('hs', 8000, .7, -6)])
    tm = swap(['........'] * 32, b8='....7788', b16='..7.8.89', b24='....7788', b32='77888999')
    s.add('timb', 'base', bars(*tm, p=64), 'struck', 'tenor_h', -31.0, -0.40, 2.5, jit=4, let=True, cut=.05, eq=[('hp', 140), ('hs', 5000, .7, -4)])

    # ---- lead ----
    tp = J("""G4q.^~ E4e E4e' C5q.%, | A4q~ G4q.% re rq | A4q.^~ G4e G4e' D5q.%, | C5q~ A4q.% re rq |
              E4e~ G4e~ A4q G4e~ A4e~ C5q | A4e~ C5e~ D5q C5e~ D5e~ E5q% | D5q.^~ C5e~ A4e~ G4e E4q*  | D4q E4e~ D4e~ C4h%v""",
           """rw | rh re C5e:60~ E5e:62~ A5e%:64 | rw | rh re B4e:60~ D5e:62~ G5e%:64 | rw | rh rq E5e:62~ G5e:64 | A5h%:64~ G5q:62 E5q:60 | D5h.%:62 rq""",
           """G4q.^~ E4e E4e' C5q.%, | A4q~ G4q.% re rq | A4q.^~ G4e G4e' D5q.%, | C5q~ A4q.% re rq |
              E4e~ G4e~ A4q G4e~ A4e~ C5q | A4e~ C5e~ D5q C5e~ D5e~ E5q% | D5q.^~ C5e~ A4e~ G4e E4q*  | D4q E4e~ D4e~ C4h%v""",
           """rq A4e' C5e' re D5e'> re C5e'> | rq A4e' C5e' re D5e'> E5q'> | rq A4e' C5e' re D5e'> re C5e'> | A4e~ C5e~ D5e~ E5e~ G5h%> |
              re E5e' E5e' C5e' re D5e'> re C5e'> | re A4e' A4e' G4e' A4e~ C5e~ D5q' | G5q.^~ E5e~ D5e~ C5e D5q'> | E5h.%:84 rq""")
    tpn = mono_line(seq(tp, .80))
    s.add('trumpet', 'lead', tpn, 'line', 'trumpet_harmon', -22.0, -0.20, 1.5, ride=[(1, 8, 1), (17, 24, .8), (25, 32, 1.5)], stac=None, vib=(5.2, 17, .24, .06), slur=.045, jit=8, lag=12, attack=.012, scoop=140, layer=.9,
          eq=[('hp', 220), ('pk', 900, .7, 3), ('pk', 2900, .7, -6), ('hs', 5000, .7, -6)])
    vb = J("""rw | rh re E5e:62 G5e:64 B5e:68 | rw | rh re Eb5e:62 G5e:64 A5e:68 | rw | rw | rh re G4e:60 B4e:62 D5e:66 | rh rq E5e:62 G5e:66""",
           """C5h E5q D5q | C5q. A4e A4h | A4h C5q A4q | G4q. E4e E4h | D4e E4e G4q A4h | C5e D5e E5q D5h | E5q. D5e C5q A4q | D5h. rq""",
           """G5q.:70 E5e:68 E5e:66 C6q.:74 | A5q:70 G5q:68 E5e:62 G5e:64 B5e:66 D6e:70 | A5q.:70 G5e:68 G5e:66 D6q.:74 | C6q:70 A5q:68 G5e:62 Eb5e:62 F5e:64 A5e:68 |
              E5e:66 G5e:68 A5q:70 G5e:66 A5e:68 C6q:72 | A5e:68 C6e:70 D6q:72 C6e:68 D6e:70 E6q:76 | D6q.:74 C6e:70 A5e:68 G5e:66 E5q:66 | D5q:66 E5e:66 D5e:64 C5h:68""",
           """[C5,E5]h:58 [E5,G5]h:60 | [C5,F#5]h:58 [E5,A5]h:60 | [C5,E5]h:58 [E5,G5]h:60 | [C5,F#5]h:58 [E5,A5]h:62 | [A4,E5]h:58 [C5,A5]h:60 | [C5,E5]h:58 [E5,G5]h:60 | [G4,D5]h:60 [D5,G5]h:62 | [D5,G5]q:62 [D5,G5]q:66 [E5,B5]q:70 rq""")
    vbn = seq(vb, .78)
    # B では、下に和音を添えて弾く
    vbn += [n.copy(v=n.v * .72) for n in harm(only(vbn, 9, 16), cs, True)]
    s.add('vibes', 'lead', vbn, 'struck', 'vibes_soft', -23.6, 0.26, 1.7, ride=[(9, 16, 1), (17, 24, -1), (25, 32, -2)], jit=6, lag=5, damp=.30, cut=.10, post=motor, eq=[('hp', 180), ('pk', 2800, .8, -2), ('hs', 6000, .7, -3)])
    pd, pv = [], None
    for c in chords(J(A1, B1, A1, C1).replace('7#9', '7')):
        v = voicing(c, 55, 70, 3, pv, rootless=c.name != 'E7')
        pv = v
        for k in v:
            pd.append(Note(c.t, c.d * .97, k, .60))
    s.add('strings', 'lead', dodge(pd, tpn, vbn), 'line_poly', 'violas', -30.5, 0.0, 3.2, jit=10, lag=-60, vib=None, attack=.12, rel=.25, even=.5, eq=[('hp', 180), ('pk', 2600, .8, -3), ('hs', 4500, .7, -5)])

    # ---- hot ----
    # ピアノのモントゥーノ (両手オクターブ)
    mt = []
    for b in range(32):
        pat = [(0, 'c'), (2, 't'), (3, 'c'), (5, 't'), (7, 'c')] if b % 2 == 0 else [(1, 't'), (3, 'c'), (5, 't'), (7, 'c')]
        for i, k in pat:
            c = at(cs, (b * 4 + i * .5 + (.5 if i == 7 else 0)) % 128)
            v = voicing(c, 57, 69, 3, None, rootless=False)
            ns = [v[0], v[0] + 12] if k == 't' else [v[1], v[-1]]
            for q in ns:
                mt.append(Note(b * 4 + i * .5, .42 if k == 't' else .5, q, .74 if k == 't' else .66))
    s.add('montuno', 'hot', dodge(mt, tpn, vbn, pd), 'struck', 'piano', -27.4, -0.50, 2.2, jit=5, vj=.05, damp=.06, eq=[('hp', 200), ('pk', 380, .8, -2), ('pk', 2700, .8, -3), ('hs', 6000, .7, -4)])
    s.add('cowbell', 'hot', bars(*rep(['8.7.8766', '.78.7.76'], 32), p=56), 'struck', 'cowbell2_m', -34.5, 0.52, 2.4, jit=4, let=True, eq=[('hp', 350), ('pk', 2600, .9, -4), ('hs', 6000, .7, -4)])
    s.add('guiro', 'hot', bars(*rep(['8...6.6.', '8...6.6.'], 32)), 'struck', 'guiro_h', -36.5, 0.68, 2.6, jit=5, early=.03, let=True, eq=[('hp', 900), ('pk', 2800, .8, -4), ('hs', 6000, .7, -4)])
    hr = J("""rw | rh rq re [G4,C5,E5]e':84 | rw | rh rq re [G4,A4,Eb5]e':84 | rw | rw | rh [G4,D5]e':78 re rq | rh [A4,C5,F#5]e':86 re rq""",
           """rw | rh re [A4,C5]e':78 [A4,C5]q':84 | rw | rh re [G4,B4]e':78 [G4,B4]q':84 | rw | rh re [G4,C5]e':78 rq | rh [F#4,C5]e':80 re [F#4,C5]e':84 re | [G4,D5]q':86 [G4,D5]e':80 [G4,D5]e':84 [G#4,D5]q':88 rq""",
           """re [C5,E5]e':74 rq rh | rh rq re [G4,C5,E5]e':84 | re [C5,F5]e':74 rq rh | rh rq re [G4,A4,Eb5]e':84 | rh [G4,C5]e':76 re [A4,E5]e':78 re | rh [F#4,C5]e':78 re [A4,E5]e':82 re | rh [G4,D5]e':78 re rq | rh [A4,C5,F#5]e':86 re rq""",
           """rq [E4,A4]e':76 [G4,C5]e':78 re [A4,D5]e':82 re [G4,C5]e':80 | rq [E4,A4]e':76 [F#4,C5]e':78 re [A4,D5]e':82 [C5,E5]q':86 | rq [E4,A4]e':76 [G4,C5]e':78 re [A4,D5]e':82 re [G4,C5]e':80 | rh [A4,D5]e:80 [C5,F#5]e:84 [D5,G5]q:88 |
              re [A4,E5]e':78 [A4,E5]e':80 [A4,C5]e':78 re [A4,D5]e':82 re [A4,C5]e':80 | re [E4,A4]e':76 [E4,A4]e':78 [E4,G4]e':76 rh | [D5,G5]q.:84 [B4,E5]e:78 [G4,D5]e:78 re [B4,D5]q':86 | [G4,D5]e':80 [G4,D5]e':82 re [G4,D5]e':84 re [G#4,D5]e':86 [B4,E5]q':92""")
    s.add('horns', 'hot', dodge(seq(hr, .8), tpn, pd, vbn), 'struck', 'trumpet_st', -29.0, 0.40, 2.7, early=.04, damp=.05, jit=6, eq=[('hp', 220), ('pk', 2800, .8, -4), ('hs', 6000, .7, -4)])
    s.add('quinto', 'hot', bars(*rep(['...6.7..', '.67..6.8', '...6.7.6', '.6786.88'], 32)), 'struck', 'quinto_n', -32.0, 0.10, 2.4, jit=5, vj=.08, let=True, cut=.05, eq=[('hp', 180), ('hs', 5000, .7, -4)])
    return s


def motor(y):
    """ヴィブラフォンの羽根車。音量がゆっくり波打つ。1 周で元に戻る数に合わせる"""
    from dsp import SR
    n = len(y)
    k = max(1, round(5.1 * n / SR))
    return y * (1 + .22 * np.sin(2 * np.pi * k * np.arange(n) / n))


# ==== 5 軒目: 雪の参道、除夜 ====


@song
def leg4():
    """祭り囃子から、町じゅうの合奏へ。A (笛) → B (弦) → A (みんなで) → C (登りつめる)"""
    s = Song('leg4', 160, 32, swing=0.565, room='hall', seed=51, breathe=3)
    A1 = 'C6 | Am7 | G9sus4 | F6 | C/E | D9sus4 | G7sus4 | G7sus4 C'
    B1 = 'Am7 | Fmaj7 | Dm7 | Em7 | Dm7 | Am7 | D7 | G7sus4'
    A2 = 'C | Am7 | Dm7 G7 | F6 | C/E | Am7 D7 | G7sus4 G7 | G7 C'
    C1 = 'F6 | G6 | Em7 | Am7 | Fmaj7 | Dm7 G7sus4 | C/G G7 | C'
    cs = chords(J(A1, B1, A2, C1))

    # ---- base: 大太鼓・締太鼓・鉦・低い弦 ----
    od = ['9...7.8.', '9..67.8.', '9...7.8.', '9..67878'] * 2 + ['9.......', '......68', '9.......', '......78', '9...7...', '9...7..8', '9.7.8.8.', '89898999'] \
        + ['9..68.8.', '9..67.88', '9..68.8.', '9..67898', '9..68.8.', '9..67.88', '9.8.8.88', '9.9.9...'] + ['9..68.68', '9..68.68', '9..68.68', '9..68989', '9..68.68', '9.8.8.88', '99889988', '9.9.9.99']
    s.add('odaiko', 'base', bars(*od), 'struck', 'bd_giant', -24.4, 0.0, 3.0, ride=[(9, 14, -1.5)], jit=4, lag=-2, let=True, cut=.12, bend=(1.6, .04), early=.012, eq=[('hp', 40), ('pk', 75, 1, 3), ('pk', 420, .9, -3), ('hs', 3000, .7, -3)])
    s.add('odaiko_lo', 'base', bars(*[x.replace('6', '.').replace('7', '.') for x in od]), 'struck', 'bd_big', -26.5, 0.0, 3.0, jit=4, lag=-2, let=True, cut=.12, bend=(1.5, .04), eq=[('hp', 36), ('pk', 60, 1, 2), ('hs', 900, .7, -8)])
    sm = ['9.759.75', '9.7597.7', '9.759.75', '97759775'] * 2 + ['7.5.7.5.', '7.5.7.57', '7.5.7.5.', '7.5.7577', '7.757.75', '7.757577', '75757575', '77788899'] \
        + ['9.759.75', '9.7597.7', '9.759.75', '97759775'] * 2 + ['97759775', '97759775', '97759775', '97759777', '97759775', '97759775', '97979797', '9.9.9.79']
    s.add('shime', 'base', bars(*sm, p=66), 'struck', 'snare1_ns', -29.8, -0.34, 2.4, jit=4, vj=.06, let=True, cut=.03, eq=[('hp', 260), ('pk', 700, .8, 2), ('pk', 2800, .9, -3), ('hs', 6000, .7, -4)])
    kO = rep(['9...9...', '9...9...', '9...9...', '9...9.9.'], 32)
    kM = rep(['..76..76', '..76..76', '..76..76', '..76....'], 32)
    kO[8:12], kM[8:12] = ['9.......'] * 4, ['........'] * 4
    s.add('kane', 'base', bars(*kO, p=90) + bars(*kM, p=90, v=.9, a="'"), 'synth', 'kane', -34.0, 0.44, 2.6, jit=4, eq=[('hp', 900), ('pk', 2700, .9, -3), ('hs', 6000, .7, -8)])
    lo, prev = [], 36
    for b in range(32):
        t = b * 4
        c1, c2 = at(cs, t), at(cs, t + 2)
        r1 = bass_note(c1.bass, 28, 43, prev)
        r2 = bass_note(c2.bass, 28, 43, r1)
        f1 = r1 + 7 if r1 + 7 < 46 else r1 - 5
        if 8 <= b < 12:
            lo.append(Note(t, 3.8, r1, .74, '='))
        elif b < 16:
            lo += [Note(t, .8, r1, .84), Note(t + 1.5, .4, r1, .62), Note(t + 2, .8, r2 if c2 is not c1 else f1, .78), Note(t + 3, .8, r2 if c2 is not c1 else r1, .72)]
        else:
            q = r2 if c2 is not c1 else r1
            lo += [Note(t, .45, r1, .88), Note(t + .5, .4, r1, .62), Note(t + 1, .45, f1 if c2 is c1 else r1, .74), Note(t + 1.5, .4, r1, .62), Note(t + 2, .45, q, .84), Note(t + 2.5, .4, q, .62), Note(t + 3, .45, q + 7 if q + 7 < 46 else q - 5, .76), Note(t + 3.5, .4, q, .66)]
        prev = r2
    s.add('bass', 'base', mono_line(lo), 'struck', 'bass_pizz', -25.0, 0.12, 2.6, body=-9, jit=5, damp=.08, cut=.02, early=.02, eq=[('hp', 36), ('pk', 90, 1, 1.5), ('hs', 1800, .7, -4)])
    ce = []
    for b in range(32):
        c1, c2 = at(cs, b * 4), at(cs, b * 4 + 2)
        for i in range(8):
            c = c1 if i < 4 else c2
            r = bass_note(c.bass, 41, 52)
            ps = [r, r + 7 if (c.bass + 7) % 12 in c.pcs or c.bass == c.root else r + 12, r + 12, r + 7 if c.bass == c.root else r + 12]
            if b >= 8 or i in (0, 3, 4, 6):
                ce.append(Note(b * 4 + i * .5, .42, ps[i % 4], [.80, .58, .64, .58][i % 4] * (.9 if b < 8 else 1)))
    s.add('cellos', 'base', ce, 'struck', 'cellos_spic', -28.6, 0.42, 3.0, jit=6, damp=.05, early=.045, eq=[('hp', 90), ('pk', 2500, .8, -3), ('hs', 5000, .7, -4)])

    # ---- lead: 篠笛 → 弦 → みんなで ----
    fu = J("""G4q.&~ E4e E4e' C5q.%, | A4q~ G4q.%~ A4e:60~ G4e:58~ E4e:58 | A4q.&~ G4e G4e' D5q.%, | C5q~ A4q.%~ C5e:60~ A4e:58~ G4e:58 |
              E4e~ G4e~ A4q& G4e~ A4e~ C5q& | A4e~ C5e~ D5q& C5e~ D5e~ E5q%& | D5q.&~ C5e~ A4e~ G4e E4q* | D4q& E4e~ D4e~ C4h%""",
           """rw | rh A4e:62~ C5e:64~ E5q%:68 | rw | rh G4e:62~ B4e:64~ E5q%:68 | rh A4h@:62 | rh D5h@:64 | rq D5e:66~ E5e:68~ D5e:66~ C5e:66~ A4q:66 | D5h@:70 G4e:70~ A4e:72~ C5e:76~ D5e:80""",
           """G4q.&~ E4e E4e' C5q.%, | A4q~ G4q% A4e:66~ C5e:68~ D5e:70~ E5e:74 | A4q.&~ G4e G4e' D5q.%, | C5q~ A4q% C5e:68~ D5e:70~ E5e:72~ G5e:76 |
              E4e~ G4e~ A4q& G4e~ A4e~ C5q& | A4e~ C5e~ D5q& C5e~ D5e~ E5q%& | D5q.&~ C5e~ A4e~ G4e E4q* | D4q& E4e~ D4e~ C4h%""",
           """A4e~ C5e~ D5q& C5e~ D5e~ E5q%& | D5e~ E5e~ G5q& E5e~ G5e~ A5q%& | G5q.%~ E5e~ D5q, C5q | E5h.%~ D5q | C5e~ D5e~ E5q& D5e~ C5e~ A4q | G4e~ A4e~ C5q D5h% | E5q.%&~ D5e~ C5e~ A4e G4q* | C5h@ C5q'> rq""")
    fun = mono_line(seq(fu, .80, 12))
    s.add('fue', 'lead', fun, 'line', 'flute', -21.2, -0.22, 1.9, ride=[(1, 8, 1.8), (9, 16, -1)], stac='flute_st', stac_below=.16, vib=(5.8, 22, .20, .14), slur=.028, jit=6, lag=2, tilt=10, post=breath,
          eq=[('hp', 380), ('pk', 1300, .8, 1.5), ('pk', 2900, .8, -2), ('hs', 6500, .7, -3)])
    vi = J("""rw | rw | rw | rw | rw | rw | rw | rw""",
           """C5h^%~ E5q~ D5q | C5q.~ A4e~ A4h% | A4h^%~ C5q~ A4q | G4q.~ E4e~ E4h% | D4e~ E4e~ G4q~ A4h% | C5e~ D5e~ E5q~ D5h% | E5q.^%~ D5e~ C5q~ A4q | D5h.%<~ D5q""",
           """G4q.~ E4e~ E4e C5q.% | A4q~ G4q.% re rq | A4q.~ G4e~ G4e D5q.% | C5q~ A4q.% re rq | E4e~ G4e~ A4q G4e~ A4e~ C5q | A4e~ C5e~ D5q C5e~ D5e~ E5q% | D5q.%~ C5e~ A4e~ G4e~ E4q | D4q~ E4e~ D4e~ C4h%""",
           """A4e~ C5e~ D5q C5e~ D5e~ E5q% | D5e~ E5e~ G5q E5e~ G5e~ A5q% | G5q.%~ E5e~ D5q~ C5q | E5h.%~ D5q | C5e~ D5e~ E5q D5e~ C5e~ A4q | G4e~ A4e~ C5q~ D5h% | E5q.%~ D5e~ C5e~ A4e~ G4q | C5h.% rq""")
    vin = seq(vi, .82)
    vin = [n if n.t >= 64 - .3 else n for n in vin]
    kwv = dict(stac='violins_spic', stac_below=.0, mixat=(.03, .16), vib=None, slur=.07, attack=.03, rel=.14, even=.55, jit=8, lag=-8)
    s.add('violins', 'lead', mono_line(vin), 'line', 'violins', -23.8, -0.40, 2.8, ride=[(9, 16, 2.2)], eq=[('hp', 180), ('pk', 2800, .8, -2.5), ('hs', 6000, .7, -3)], **kwv)
    s.add('violins2', 'lead', mono_line(tr(only(vin, 17, 32), 12)), 'line', 'violins', -26.5, -0.30, 3.0, eq=[('hp', 300), ('pk', 2800, .8, -3), ('hs', 6000, .7, -4)], **kwv)
    # 和音の弦。はじめは長く、後半は刻む
    pdl, pv = [], None
    for c in cs:
        v = voicing(c, 50, 66, 3, pv)
        pv = v
        for k in v:
            pdl.append(Note(c.t, c.d * .98, k, .50 if c.t < 32 else (.62 if c.t < 64 else .70)))
    s.add('violas', 'lead', dodge(pdl, vin, tr(fun, -12)), 'line_poly', 'violas', -30.0, 0.30, 3.2, jit=10, lag=-60, vib=None, attack=.10, rel=.22, even=.5, eq=[('hp', 130), ('pk', 2600, .8, -3), ('hs', 5000, .7, -4)])
    tpn = mono_line(seq(J("""rw | rw | rw | rw | rw | rw | rw | rw""", """rw | rw | rw | rw | rw | rw | rw | rh rq G4q:74<""",
                             """G4q.> E4e E4e' C5q.%> | A4q G4q.% re rq | A4q.> G4e G4e' D5q.%> | C5q A4q.% re rq | E4e' G4e' A4q' G4e' A4e' C5q' | A4e' C5e' D5q' C5e' D5e' E5q> | D5q.%~ C5e A4e G4e E4q' | D4q' E4e' D4e' C4h%""",
                             """rw | rh rq E5q:80> | G4q.:74 E4e:72 D4q:72 E4q:74 | A4h.%:78 G4q:74 | A4h:74 C5h:76 | A4q:74 C5q:76 D5h%:80 | E5q.%>~ D5e C5e A4e G4q | C5h.%> rq"""), .82))
    s.add('trumpet', 'lead', tpn, 'line', 'trumpet', -24.2, 0.30, 2.8, stac='trumpet_st', vib=(5.4, 14, .28, .04), jit=7, lag=2, tilt=10, eq=[('pk', 1100, .7, 1), ('pk', 2900, .8, -4), ('hs', 6000, .7, -4)])
    tb = []
    for c in cs:
        if c.t >= 64:
            v = voicing(c, 48, 62, 2)
            tb += [Note(c.t, c.d * .94, k, .70) for k in v]
    s.add('trombones', 'lead', dodge(tb, tpn, vin), 'line_poly', 'trombone', -28.8, 0.46, 3.2, jit=10, lag=-15, vib=None, attack=.02, rel=.09, even=.5, eq=[('hp', 100), ('pk', 2400, .8, -3), ('hs', 4500, .7, -5)])

    # ---- hot ----
    s.add('suzu', 'hot', bars(*rep(['8.6.7.6.', '8.6.7676'], 32)), 'struck', 'sleigh', -35.0, -0.5, 2.6, jit=5, vj=.08, early=.06, damp=.10, eq=[('hp', 2500), ('hs', 9000, .7, -5)])
    sh = ['5757575757575757', '5757575757575757', '5757575757575757', '5757777788889999']
    s.add('shime16', 'hot', bars(*rep(sh, 32), step=.25, p=69), 'struck', 'snare1_ns', -35.5, 0.36, 2.5, jit=3, vj=.08, swing=.5, let=True, cut=.02, eq=[('hp', 400), ('pk', 2800, .9, -3), ('hs', 6000, .7, -4)])
    # 三三七拍子
    s.add('claps', 'hot', bars(*rep(['9.9.9...', '9.9.9...', '9.9.9.9.', '9.9.9...'], 32)), 'raw', claps, -30.0, 0.1, 3.4, jit=7)
    pi = J("""rw | rh C5e:70~ E5e:72~ G5e:74~ E5e:72 | rw | rh C5e:70~ F5e:72~ A5e:74~ F5e:72 | rh E5e':68 re G5e':70 re | rh F5e':68 re A5e':70 re | G5h@:70 D5e:68~ F5e:70~ G5q:72 | rq G5q@:70 G5q'>:76 rq""",
           """A5h@:66 rh | A5h@:66 rh | A5h@:68 rh | B5h@:68 rh | rh D5e:68~ F5e:70~ A5q:72 | rh E5e:70~ G5e:72~ C6q:74 | F#5e:70~ A5e:72~ D6q:74 rh | G5h@:74 G5e:74~ A5e:76~ C6e:78~ D6e:80""",
           """C6q:70 G5q:66 E5e:64~ G5e:66~ C6e:68 re | re C6e:72~ G5e:70~ E5e:68~ G5q':70 rq | A5e:66~ C6e:68~ D6e:70 re B5e:66~ D6e:70 re re | re C6e:72~ A5e:70~ F5e:68~ A5q':70 rq | rh G5e:68~ C6e:72~ E6q:74 | rh A5e:70~ D6e:74~ F#5q:70 | G5h@:72 B5q@:74 D6q:76 | rq B5e:72~ D6e:74 C6q>:80 rq""",
           """rh A5e:70~ C6e:72~ D6q:74 | rh B5e:72~ D6e:74~ E6q:76 | B5h@:72 G5h@:70 | C6h@:72 A5h@:70 | rh A5e:70~ C6e:72~ E6q:76 | rq F5e:68~ A5e:70~ G5h@:72 | C6h@:74 B5h@:74 | C6h@:78 C6q'>:84 rq""")
    s.add('piccolo', 'hot', mono_line(seq(pi, .74)), 'line', 'piccolo', -31.5, 0.50, 2.8, stac='piccolo_st', stac_below=.2, vib=(6.0, 18, .18, .08), slur=.026, jit=7, eq=[('hp', 700), ('hs', 6000, .7, -4)])
    tm, pv = [], None
    for c in cs:
        v = voicing(c, 67, 81, 2, pv)
        pv = v
        for k in v:
            tm.append(Note(c.t, c.d * .98, k, .60))
    s.add('trem', 'hot', dodge(tm, vin, fun, seq(pi, .74)), 'line_poly', 'violins_trem', -30.5, -0.2, 3.2, jit=10, lag=-50, vib=None, attack=.10, rel=.2, even=.4, eq=[('hp', 350), ('pk', 2800, .8, -3), ('hs', 6000, .7, -4)])
    cy = swap(['........'] * 32, b1='9.......', b9='7.......', b17='9.......', b21='7.......', b25='9.......', b29='8.......', b32='9.9.9...')
    s.add('cym', 'hot', bars(*cy), 'struck', 'crash_loose', -33.0, 0.2, 3.4, jit=5, early=.05, damp=.9, let=True, eq=[('hp', 500), ('hs', 8000, .7, -5)])
    return s


def breath(y):
    """笛の息の音。音の大きさに合わせて、風の成分を薄く足す"""
    from dsp import circ_filt, onepole, rms
    rng = np.random.default_rng(77)
    e = onepole(np.abs(y), 14.0)
    w = circ_filt(rng.standard_normal(len(y)), ('bp', 2300, .5), ('lp', 7000, .7))
    w *= e / (rms(w) + 1e-9)
    return y + w * .10


# ==== 店先 ====


@song
def title():
    """湯気の朝。足踏みオルガンと低い弦の上で、クラリネットがのんびり歌う。2 周目はオルゴールが受け持つ"""
    s = Song('title', 100, 16, swing=0.60, room='studio', seed=61, breathe=8, crank=(4, .016))
    s.tone = (('pk', 7500, .55, 3.0),)
    s.ceil = -3.2  # 山の多い曲なので、AAC にしたときの伸びを見込む
    A1 = 'C6 | C6 | G9 | F6 | C/E | Am7 D9 | G7 | G7 C'
    A2 = 'C6 | Am7 | Dm7 G7 | F6 | C/E | Am7 D9 | Dm7 G7 | C'
    cs = chords(J(A1, A2))
    pb = J('C2q rq G1q rq | C2q rq E2q G1q | G1q rq D2q rq | F1q rq C2q A1q | E2q rq C2q rq | A1q rq D2q rq | G1q rq B1q D2q | G1q B1q C2q rq',
           'C2q rq G1q rq | A1q rq E2q rq | D2q rq G1q rq | F1q rq C2q D2q | E2q rq C2q rq | A1q rq D2q rq | D2q rq G1q B1q | C2q G1q C2q B1q')
    s.add('bass', 'base', gate(seq(pb, .76), .85), 'struck', 'bass_pizz', -24.5, 0.10, 2.0, body=-10, jit=9, lag=4, damp=.10, early=.02, eq=[('hp', 38), ('hs', 1800, .7, -4)])
    s.add('tick', 'base', bars(*rep(['6...5...', '6...5..4'], 16), p=52), 'struck', 'woodblock', -36.0, -0.5, 2.8, jit=6, let=True, eq=[('hp', 250), ('pk', 2200, .9, -4), ('hs', 5000, .7, -5)])
    s.add('swirl', 'base', bars(*rep(['..5...5.', '..5...54'], 16)), 'struck', 'br_swirl', -36.0, 0.45, 2.6, jit=8, let=True, early=.02, eq=[('hp', 700), ('hs', 7000, .7, -6)])
    og, pv = [], None
    for c in cs:
        v = voicing(c, 48, 64, 3, pv)
        pv = v
        n = int(round(c.d / 2))
        for i in range(n):  # 足で踏み直すので、2 拍ごとに息が入る
            for k in v:
                og.append(Note(c.t + i * 2, 1.9, k, .62 if i == 0 else .56, '='))
    cl = J("""G4q.^~ E4e~ E4e C5q.%, | A4q~ G4h%~ rq | A4q.^~ G4e~ G4e D5q.%, | C5q~ A4h% rq |
              E4e~ G4e~ A4q G4e~ A4e~ C5q | A4e~ C5e~ D5q C5e~ D5e~ E5q% | D5q.^%~ C5e~ A4e~ G4e~ E4q* | D4q~ E4e~ D4e~ C4h%""",
           """E4h:62~ G4h:62 | C4h:62~ E4q:62~ D4q:60 | F4h:62~ D4h:62 | C4h.%:62 rq | G3e:62~ C4e:64~ E4q:66~ G4h:66 | A4h:66~ F#4h:66 | A4h%:66~ G4e:64~ F4e:62~ D4q:62 | C4h.%:64 rq""")
    cln = mono_line(seq(cl, .74))
    s.add('organ', 'base', dodge(og, cln), 'line_poly', 'harmonium', -28.6, -0.30, 2.6, jit=8, lag=-30, vib=None, attack=.06, rel=.10, even=.3, eq=[('hp', 120), ('pk', 1500, .7, -4), ('hs', 3000, .7, -8)])
    s.add('clarinet', 'base', cln, 'line', 'clarinet', -21.6, 0.06, 1.5, ride=[(9, 16, -3.0)], stac='clarinet_st', vib=(5.0, 13, .30, .05), slur=.055, jit=10, lag=10, scoop=90, shape=1.2, eq=[('pk', 2600, .8, -2), ('hs', 5500, .7, -4)])
    mb = J("""rw | rh C6e:60 E6e:62 G6e:66 re | rw | rh C6e:60 D6e:62 F6e:66 re | rw | rw | rw | rh rq G6e:60 A6e:62""",
           """G5q. E5e E5e C6q. | A5q G5q C6e:58 E6e:60 G6q:64 | A5q. G5e G5e D6q. | C6q A5q C6e:58 D6e:60 F6q:64 | E5e G5e A5q G5e A5e C6q | A5e C6e D6q C6e D6e E6q | D6q. C6e A5e G5e E5q | D5q E5e D5e C5h""")
    s.add('mbox', 'base', seq(mb, .74), 'struck', 'mbox', -26.0, 0.38, 1.9, ride=[(9, 16, 3.0)], jit=6, let=True, damp=.4, eq=[('pk', 3000, .8, -2), ('hs', 7000, .7, -4)])
    ac = comp(cs, rep(['..5...5.', '..5...5.'], 16), 16, 57, 71, 3, v=.6)
    s.add('accordion', 'base', dodge(ac, cln), 'struck', 'accordion', -32.0, -0.45, 2.8, attack=.02, damp=.09, jit=9, eq=[('hp', 220), ('pk', 2600, .8, -4), ('hs', 5000, .7, -5)])
    return s


# ==== 初日の出 ====


@song
def dawn():
    """琴が夜を明け、弦が主題を大きく歌う。終わりはクラリネットが 1 人で「いま出ました」"""
    s = Song('dawn', 84, 12, swing=0.5, room='hall', circ=False, tail=3.6, seed=71, breathe=0)
    s.tone = (('pk', 8000, .5, 4.5),)
    # 終わりへ向けて、だんだんゆっくりになる
    bt = 60 / 84

    def tempo(q):
        t = .12 + q * bt
        if q > 34:
            t += (q - 34) ** 2 * .012
        return t
    s.tempo = tempo
    s.n = int((tempo(48) + 3.0) * 44100)
    cs = chords('Cadd9 | Cadd9 | Am7 | G9sus4 | Fmaj7 | C/E | Dm9 | Dm7 G7sus4 | G7sus4 Cadd9 | Cadd9 | Cadd9 | Cadd9')
    ko = J("""C3s:64 G3s:60 C4s:62 D4s:62 E4s:64 G4s:66 A4s:68 C5s:70 D5e:76 C5s:66 A4s:64 G4s:62 E4s:60 D4s:58 G3s:56 |
              C3e:58 G3e:56 C4e:58 E4e:60 G4e:62 E4e:58 C4e:56 G3e:54 | A2e:58 E3e:56 A3e:58 C4e:60 E4e:62 C5e:68 A4e:64 E4e:58 | G2e:58 D3e:56 G3e:58 A3e:60 D4e:62 A3e:58 G3e:56 D3e:54 | F2e:58 C3e:56 F3e:58 A3e:60 C4e:62 E4e:66 C5e:70 A4e:64 |
              E3e:60 G3e:58 C4e:60 E4e:62 G4e:66 E4e:62 C4e:60 G3e:58 | D3e:60 A3e:58 C4e:60 F4e:64 A4e:68 F4e:62 C4e:60 A3e:58 | D3e:62 F3e:60 A3e:62 D4e:66 G2e:62 D3e:60 G3e:62 C4e:66 | G2e:60 D3e:58 C4e:62 D4e:60 C3e:62 G3e:60 C4e:62 E4e:66 |
              G4h:62 C5h:62 | D5q:60 A4q:56 G4h:58 | C3s:76 G3s:66 C4s:68 E4s:68 G4s:70 C5s:74 rs D5s:62 G4h:60""")
    s.add('koto', 'base', seq(ko, .7), 'struck', 'koto', -23.2, -0.34, 1.9, jit=9, let=True, vj=.05, tilt=6, eq=[('hp', 60), ('pk', 2700, .8, -1.5), ('hs', 7000, .7, -3)])
    # 終わりのグリッサンド (低い方から、手のひらで撫で上げる)
    gl = [Note(35.2 + i * .085, 2.5, p, .30 + .022 * i, '', True) for i, p in enumerate([48, 50, 52, 55, 57, 60, 62, 64, 67, 69, 72, 74])]
    s.add('koto_gl', 'base', gl, 'struck', 'koto', -28.5, -0.2, 2.0, jit=3, let=True, tilt=6, eq=[('hp', 80), ('hs', 7000, .7, -3)])
    vi = J("""rw | G4q.%~ E4e~ E4e C5q.% | A4q~ G4h.% | A4q.%~ G4e~ G4e D5q.% | C5q~ A4h.% | E4e~ G4e~ A4q~ G4e~ A4e~ C5q | A4e~ C5e~ D5q~ C5e~ D5e~ E5q% | D5q.%~ C5e~ A4e~ G4e~ E4q | D4q~ E4e~ D4e~ C4h.%""")
    vin = seq(vi, .74, 12)
    dy = [(0, .85), (4, .85), (20, .95), (27, 1.10), (30, 1.05), (35, .80), (48, .7)]
    kwv = dict(stac='violins_spic', stac_below=.0, mixat=(.03, .20), vib=None, slur=.11, attack=.06, rel=.35, even=.55, jit=9, lag=-20, dyn=dy)
    s.add('violins', 'base', mono_line(vin), 'line', 'violins', -21.2, -0.42, 2.9, ride=[(10, 12, -2)], eq=[('hp', 180), ('pk', 2800, .8, -2), ('hs', 6500, .7, -3)], **kwv)
    s.add('violins2', 'base', mono_line(tr(vin, -12)), 'line', 'violins', -24.5, -0.24, 3.1, eq=[('hp', 160), ('pk', 2800, .8, -2), ('hs', 6000, .7, -4)], **kwv)
    pd, pv = [], None
    for c in cs:
        if 4 <= c.t < 44:
            v = voicing(c, 50, 67, 3, pv)
            pv = v
            for k in v:
                pd.append(Note(c.t, c.d * 1.02, k, .60))
    kwp = dict(vib=None, attack=.25, rel=.6, even=.5, jit=12, lag=-90, dyn=[(0, .7), (4, .9), (27, 1.1), (35, .85), (40, .72), (45, .5)])
    s.add('violas', 'base', dodge(pd, tr(vin, -12), seq(ko, .7)), 'line_poly', 'violas', -26.0, 0.24, 3.2, eq=[('hp', 130), ('pk', 2600, .8, -2.5), ('hs', 5000, .7, -4)], **kwp)
    lo = []
    for c in cs:
        if 4 <= c.t < 44:
            lo.append(Note(c.t, c.d * 1.0, bass_note(c.bass, 36, 48), .64))
    s.add('cellos', 'base', mono_line(lo), 'line', 'cellos', -26.0, 0.46, 3.1, slur=.12, eq=[('hp', 60), ('pk', 2400, .8, -3), ('hs', 5000, .7, -4)], **kwp)
    s.add('contrabass', 'base', mono_line([n.copy(p=n.p - 12) for n in lo if n.t >= 12]), 'line', 'contrabass', -28.0, 0.56, 3.3, slur=.12, eq=[('hp', 36), ('hs', 1500, .7, -5)], **kwp)
    cl = 'rw | rw | rw | rw | rw | rw | rw | rw | rw | G4q.^~ E4e~ E4e C5q.% | A4q~ G4h.% | rw'
    s.add('clarinet', 'base', mono_line(seq(cl, .70)), 'line', 'clarinet', -23.0, 0.10, 1.7, ride=[(10, 12, 1)], stac='clarinet_st', vib=(4.9, 13, .35, .05), slur=.06, jit=6, lag=6, scoop=70, shape=1.3, rel=.30, eq=[('pk', 2600, .8, -1.5), ('hs', 6000, .7, -3)])
    s.add('bell', 'base', [Note(0, 4, 60, .7), Note(45.5, 6, 60, .6)], 'struck', 'finger_cym', -37.0, 0.5, 3.0, jit=0, let=True, eq=[('hp', 1200), ('hs', 8000, .7, -4)])
    return s
