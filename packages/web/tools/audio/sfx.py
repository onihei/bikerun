"""効果音。録音 (CC0) を土台に、足りない物は振動の足し合わせで作る。すべてモノラル。

@se(大きさ LUFS (いちばん大きい 0.1 秒), 長さ, loop=輪かどうか)
"""
import os

import numpy as np
import soundfile as sf

import band
import bank
import phys
import room
from dsp import SR, circ_conv, circ_filt, filt, fix_len, limit_gain, midi_hz, modal, onepole, read, rms, saturate, smooth_noise
from sefx import C, N, air, circle, cut, env, finish, flat, hush, loopy, mixat, stretch, warp

SE = {}


def se(lv, sec=None, loop=False, tail=.02, drive=0.0, win=.1, push=7.0, th=.05, n=1):
    """n > 1 なら id に 1〜n を付けた物を作る (関数には番号が渡る)"""
    def f(g):
        for i in range(1, n + 1):
            id = g.__name__.strip('_') + (str(i) if n > 1 else '')
            SE[id] = dict(make=(lambda i=i: g(i)) if n > 1 else g, lv=lv(i) if callable(lv) else lv, sec=sec(i) if callable(sec) else sec,
                          loop=loop, tail=tail, drive=drive, win=win, push=push, th=th)
        return g
    return f


def make(id):
    import stings
    if id in stings.ST:
        return stings.make(id)
    k = SE[id]
    y = k['make']()
    return finish(y, k['lv'], sec=None if k['loop'] else k['sec'], tail=k['tail'], drive=k['drive'], loop=k['loop'], win=k['win'], push=k['push'], th=k['th'])


def R(*k):
    return np.random.default_rng([ord(c) for q in k for c in str(q)])


def noise(n, rng):
    return rng.standard_normal(int(n))


# ==== 粒のもと ====

# 木の小さな塊・小箱をたたいた所 (秒)
WOOD_A = [2.03, 4.10, 5.03, 6.03, 7.03, 10.02, 12.02, 13.12, 14.07, 18.03, 20.10]
WOOD_B = [8.02, 10.02, 12.03, 16.09, 18.09, 20.03, 30.02, 34.09, 36.09, 38.03]
# 瀬戸物を軽く打った所
CHINA = [.91, 1.68, 2.60, 3.29, 4.06, 4.72, 5.42, 6.17, 6.92, 7.60, 8.35, 8.90, 9.55, 10.16, 10.86, 11.57, 12.26, 13.07]


def head(y, th=.35):
    """当たった瞬間から始める (その前のかすかな擦れを捨てる)"""
    a = np.abs(y)
    return y[max(0, int(np.argmax(a > a.max() * th)) - 25):]


def wood(rng, semi=0.0, sec=.14, box=.5):
    """木がコツンと当たる音を 1 つ。box: 小箱 (低め) の割合"""
    i, T = (475193, WOOD_B) if rng.random() < box else (475272, WOOD_A)
    t = T[rng.integers(len(T))]
    y = head(C(i, t - .004, t + .05 + sec * 1.6 * 2 ** (semi / 12), semi + rng.normal(0, .5)))
    return cut(N(y[:int(sec * SR)]), .0005, sec * .5)


def china(rng, semi=0.0, sec=.12):
    """瀬戸物がチンと当たる音を 1 つ"""
    t = CHINA[rng.integers(len(CHINA))]
    y = head(C(378923, t - .004, t + .05 + sec * 1.7 * 2 ** (semi / 12), semi + rng.normal(0, .6)))
    return cut(N(y[:int(sec * SR)]), .0004, sec * .5)


KEN = os.path.join(bank.DL, 'kenney-impact', 'addons', 'kenney impact sounds')


def kenney(name, semi=0.0):
    """Kenney の Impact Sounds (CC0) の 1 打"""
    x, sr = sf.read(os.path.join(KEN, name + '.ogg'), always_2d=True)
    x = x.mean(1)
    k = 2 ** (semi / 12) * sr / SR
    y = read(x, np.arange(int(len(x) / k) - 1) * k)
    return y[max(0, int(np.argmax(np.abs(y) > np.abs(y).max() * .1)) - 20):]


# ==== 店 ====


@se(-15, .90, tail=.10)
def door():
    """ガラスの引き戸。戸車がレールの継ぎ目を越えるたびに、はめ込みのガラスがガラガラ鳴り、柱に当たって止まる"""
    rng = R('door')
    y = C(189664, 1.02, 2.02, 1.2)
    y = hush(y, C(189664, 0.0, .30))
    roll = N(env(fix_len(y, int(.9 * SR)), (0, .5), (.05, 1), (.55, .9), (.72, .5), (.78, .2), (.9, 0)), 0)
    # ガラス 4 枚。縁のパテがゆるく、短く鳴る
    panes = []
    for k in range(4):
        f0 = [590, 716, 842, 973][k]
        ra = np.array([1, 1.53, 2.13, 2.71, 3.36, 4.25, 5.4, 6.9, 8.8])
        panes.append(modal(int(.12 * SR), f0 * ra * (1 + .01 * rng.standard_normal(9)), np.array([.075, .07, .06, .055, .05, .04, .032, .025, .02]),
                           np.array([.5, .8, .9, 1, .9, .8, .7, .5, .35]) * rng.uniform(.6, 1.2, 9), rng.random(9) * 6))
    it = []
    t = .004
    while t < .74:
        g = float(np.interp(t, [0, .06, .4, .74], [-3, 0, -1, -7]))
        for k in range(4):
            u = t + rng.uniform(0, .010)
            for b in range(rng.integers(1, 4)):  # 1 度の揺れで、枠に 2、3 度当たる
                it.append((u, panes[k] * rng.uniform(.4, 1.0), g - 3 * b))
                u += rng.uniform(.004, .009)
        t += float(np.interp(t, [0, .15, .5, .74], [.058, .040, .036, .060])) * rng.uniform(.85, 1.15)
    glass = N(filt(mixat(.95, *it), ('hp', 500), ('hs', 6000, .7, -4)), -8)
    knob = mixat(.95, (0, wood(rng, -3), -5), (.004, panes[1], -8), (.755, N(C(475193, 38.02, 38.22, -5)), 2), (.758, N(panes[0] + panes[2]), -6), (.775, N(panes[1] + panes[3]), -9))
    return air(fix_len(roll, len(knob)) + glass + knob, 'studio', 1.6)


def soft(y, k=2.2, win=.012):
    """とがった山 (パチッという音) だけを押さえる"""
    w = int(win * SR)
    e = np.sqrt(np.convolve(y ** 2, np.ones(4 * w) / (4 * w), 'same') + 1e-12)
    f = np.convolve(np.abs(y), np.hanning(w // 4) / np.hanning(w // 4).sum(), 'same')
    return y * np.minimum(1, k * .8 * e / np.maximum(f, 1e-9))


def tame(y, crest):
    """輪のまま、平均より crest dB を越える山を押さえる。1 粒だけ目立つと、繰り返しがばれるため"""
    y = y / rms(y) * .1
    return y * limit_gain(y[:, None], -20 + crest, look=.002, release=.03, circ=True)


@se(-20, .60, tail=.15, th=.10)
def noren():
    """木綿ののれんをくぐる。指が触れた瞬間に布がこすれ、頭をなでて、バサッと戻る

    遊びで最初に鳴る音なので、触れてすぐ聞こえるように、ふくらみの頭を切りつめてある
    """
    y = mixat(.72, (0, N(C(57279, 2.45, 2.99, 1)), 0), (.10, N(C(57279, 4.52, 5.2, 0)), 0), (0, N(C(280205, 1.13, 1.83, 1)), -4))
    return filt(y, ('hp', 110), ('hs', 2000, .6, 4)) * (1 - np.exp(-np.arange(int(.72 * SR)) / (.004 * SR)))


def clapper(p, v, rng):
    """拍子木 1 打。樫の音 (振動の足し合わせ) に、録音のクラベスの頭の木肌を重ねる"""
    y = phys.hyoshigi(p, .4, v, '', rng)
    z = band.get('claves').pick(60, .9)
    k = midi_hz(p) / 2510.0
    m = int(.16 * SR)
    c = read(z.x, z.on + np.arange(m) * k * z.sr / SR)
    c = cut(N(c), .0003, .08)
    return mixat(.40, (0, N(y), 0), (0, c, -3))


@se(-14, .40, tail=.12)
def tap():
    """拍子木 1 打「チョン」"""
    return air(clapper(96, .95, R('tap')), 'club', 1.5)


def slap(semi, rng):
    """厚紙の面が台に当たる、低めの「パ」"""
    n = int(.09 * SR)
    f = 2 ** (semi / 12)
    y = modal(n, np.array([240, 415, 640, 930, 1420]) * f, [.045, .04, .03, .022, .015], [1, .9, .8, .6, .4], rng.random(5) * 6)
    y += filt(noise(n, rng), ('bp', 1500 * f, .7)) * np.exp(-np.arange(n) / SR / .006) * 1.6
    return cut(N(y), .0004, .03)


@se(-17, lambda i: [.22, .22, .26][i - 1], n=3, tail=.06, th=.15)
def paper(i):
    """紙の絵が起きる (1・2)・倒れる (3)。軽い厚紙"""
    r = R('paper', i)
    if i == 1:
        y = mixat(.26, (0, page(0), 0), (0, cut(N(C(555109, 3.045, 3.20, -4)), .001, .05), -8))
    elif i == 2:
        y = mixat(.26, (0, page(0, 2), 0), (.02, slap(4, r), -9))
    else:
        y = mixat(.30, (0, page(2, -2), 0), (.045, page(1, -3), 0), (.05, slap(-2, r), -5))
    return filt(y, ('hp', 150), ('hs', 8000, .7, -2))


@se(-16, .95, tail=.12, th=.12)
def unfold():
    """町じゅうの紙が、手前から奥へパタパタパタ…と起き上がる。

    頁をぱらぱらめくる録音に、1 枚ごとの山をつける。だんだん細かく・高く・遠くなる
    """
    r = R('unfold', 2)
    n = int(1.0 * SR)
    t = np.arange(n) / SR
    b = hush(C(70760, 4.20, 5.80, 0), C(70760, 8.75, 9.75, 0), .6, .25)
    b = fix_len(warp(b, np.interp(t, [0, .9], [1.0, 1.3])), n)
    T, u = [], 0.0
    while u < .82:
        T.append(u)
        u += (.090 - .045 * u / .82) * r.uniform(.92, 1.08)
    m = np.zeros(n)
    for u in T:
        m = np.maximum(m, np.where(t >= u, np.exp(-np.maximum(t - u, 0) / .03), 0) * r.uniform(.75, 1))
    y = N(b * (.5 + .7 * m))
    y += N(mixat(1.0, *[(u, mixat(.24, (0, page(k, 4 * u / .82 + r.normal(0, .5)), 0), (.004, slap(1 + 6 * u + r.normal(0, 1), r), -13)), -1.5 * u) for k, u in enumerate(T)]), -6)
    y *= np.interp(t, [0, .03, .45, .82, .95], [.8, 1, .8, .42, 0])
    far = filt(y * np.interp(t, [0, .8], [.1, 1.0]), ('lp', 6500, .6))
    y = y * np.interp(t, [0, .82], [1, .5]) + fix_len(air(far, 'yard', 5.0, 0), n) * .7
    return filt(y, ('hp', 200, .7))


@se(-20, .42, tail=.05, th=.12)
def slide():
    """紙芝居の絵を、木の枠からスッと引き抜く。速く引くほど高くなる"""
    r = R('slide')
    y = C(147286, .12, .80, 3)
    y = hush(y, C(147286, 1.08, 1.22, 3), 1.2)
    n = int(.40 * SR)
    rate = np.interp(np.arange(n) / SR, [0, .12, .33, .40], [.75, 1.15, 1.55, 1.3])
    y = fix_len(warp(np.tile(y, 2), rate), n)
    t = np.arange(n) / SR
    # 紙の縁が枠をこする音の高さが上がっていく
    hi = filt(noise(n, r), ('hp', 1500))
    lo = onepole(hi, 3000)
    hi = lo * (1 - t / .4) + (hi - lo) * (t / .4)
    y = N(filt(y, ('hp', 260), ('pk', 2500, .7, 3)), 0) + N(hi, -7)
    y = env(y, (0, .25), (.012, .5), (.20, .8), (.31, 1), (.355, .5), (.39, .05), (.42, 0))
    return mixat(.46, (0, y, 0), (.352, cut(N(C(82378, .262, .40, 4)), .001, .05), -9), (.357, wood(r, 4, .05), -13))


@se(-23, 1.15, tail=.10, th=.2)
def write():
    """筆で名前を書く。とん・すーっ・はらい、を 4 画"""
    st = [(.0, 415518, 2.03, 2.33, .20), (.26, 415518, 1.22, 1.58, .27), (.58, 415518, 5.26, 5.44, .15), (.78, 415518, 2.75, 3.10, .34)]
    it = []
    for t, i, a, b, d in st:
        y = C(i, a, b, -2)
        y = fix_len(np.tile(cut(y, .01, .01), 3), int(d * SR))
        y = env(N(y), (0, .7), (.015, 1), (d * .5, .55), (d * .8, .8), (d, 0))
        it.append((t, filt(y, ('lp', 4200, .6)), 0))
        # 穂先が紙に着く、かすかな「と」
        r = R('w', t)
        it.append((t, cut(N(filt(noise(.03 * SR, r), ('bp', 420, .9))), .001, .02), -9))
    return filt(mixat(1.2, *it), ('hp', 160), ('pk', 700, .7, 3), ('hs', 5000, .7, -4))


# ==== 電話 ====


def gongs():
    """黒電話の 2 つの鐘。1 つずつ録った物"""
    return C(616849, 0.004, 2.6, -1), C(616849, 7.444, 10.0, -1)


@se(-13, 1.25, tail=.30, th=.2)
def ring():
    """ジリリリリン。電磁石の槌が、2 つの鐘を 17 Hz で交互にたたく (1 秒に 34 打)。最後は余韻"""
    return bell_ring(.86)


def bell_ring(on, hz=17.0):
    r = R('ring')
    a, b = gongs()
    a, b = N(a), N(b)
    it = []
    m = int(on * hz * 2)
    for k in range(m):
        t = k / (2 * hz) + r.normal(0, .0006)
        g = 2.0 * (k == 0) + r.normal(0, .5)  # はじめの 1 打は、ばねが溜まっているぶん強い
        z = a if k % 2 == 0 else b
        it.append((max(0, t), z, g))
        # 槌の腕と、箱に伝わる機械の音
        it.append((max(0, t + .001), cut(wood(r, 5, .02, 0), .0003, .012), -15))
    y = mixat(on + 1.2, *it)
    # 前の打の余韻に次の打がぶつかって、鐘の音が細かく震える
    box = modal(int(.05 * SR), [310, 520, 870, 1300], [.05, .04, .03, .02], [1, .8, .6, .4], [0, 1, 2, 3])
    import scipy.signal as ss
    body = ss.fftconvolve(np.diff(y, prepend=0), box / np.sqrt(np.sum(box ** 2)))[:len(y)]
    return filt(y, ('hp', 500), ('pk', 3000, .8, -1.5)) + N(body, -9)


@se(-17, .42, tail=.10, th=.2)
def pickup():
    """受話器を取る「ガチャ」。最後に、鐘がかすかに揺れる"""
    a, _ = gongs()
    y = mixat(.5, (0, N(C(616840, 3.115, 3.42, -3)), 0), (.012, N(C(218083, 1.10, 1.30, -1)), -4), (.17, cut(N(a[:int(.3 * SR)]), .002, .2), -21))
    return filt(y, ('ls', 300, .7, 2), ('hs', 6000, .7, -3))


@se(-16, .85, tail=.35)
def hang():
    """受話器を置く。ガチャ、の衝撃で鐘が「チン」"""
    a, b = gongs()
    y = mixat(1.0, (0, N(C(556491, 2.655, 2.95, -1)), 1), (.052, cut(N(a[:int(.9 * SR)]), .0005, .4), 0), (.056, cut(N(b[:int(.6 * SR)]), .0005, .3), -9))
    return filt(y, ('hp', 90), ('hs', 7000, .7, -3))


# ==== 自転車 ====


@se(-14, .85, tail=.35)
def bell():
    """チリンチリン。親指でレバーを 2 回"""
    a = C(323122, 0.0, .95)
    k = C(323122, .0, .95, -.12)
    return filt(mixat(1.0, (0, N(a), 0), (.30, N(k), 1.0)), ('hp', 700), ('pk', 3300, .9, -1.5))


def ticks(n, count, src, rng, cyc=3, dep=3.0, semi=0.0, jit=.12, g=0.0):
    """歯の「チチチ」。count 個を等間隔に、少しだけ揺らして。こぐ足の強弱 (cyc 回) がつく"""
    it = []
    for k in range(count):
        t = (k + rng.uniform(-jit, jit)) / count * n / SR
        it.append((t % (n / SR), src(k), g + dep * np.sin(2 * np.pi * cyc * k / count) + rng.normal(0, 1.0)))
    return it


@se(-27, loop=True, win=.4)
def roll():
    """舗装の弱いザーと、チェーンのチチチ (2 秒)"""
    n = 88200
    r = R('roll')
    road = circ_filt(noise(n, r), ('hp', 200, .7), ('pk', 650, .5, 5), ('lp', 2600, .6))
    q = np.arange(n) / n * 2 * np.pi
    road *= 1 + .10 * np.sin(8 * q) + .06 * np.sin(13 * q + 1)  # 車輪の回りに合わせた、ごくわずかなうねり
    grit = flat(loopy(filt(soft(C(218301, 3.2, 6.2, -2)), ('hp', 180), ('lp', 5200, .6)), n), .85, .12)
    t = N(road, 0, .4) + N(grit, -7, .4)
    T = [.24, .46, .66, .84, 1.02, 1.21, 1.40]

    def src(k):
        a = T[k % len(T)]
        return cut(filt(N(C(614037, a - .006, a + .04, r.normal(0, .6)), 0, .01), ('hp', 1300)), .002, .022)
    c = circle(n, *ticks(n, 34, src, r))
    return N(t, 0, .4) + N(c, -8, .4)


@se(-25, loop=True, win=.4)
def wet():
    """濡れた路面。タイヤが水を切るシャーッと、跳ねる細かいしずく (2 秒)"""
    n = 88200
    r = R('wet')
    x = filt(C(174820, 2.3, 4.9, 2), ('hp', 420))
    a = flat(loopy(x, n), .9, .10)
    b = circ_filt(noise(n, r), ('hp', 1800), ('pk', 4200, .6, 4), ('lp', 9000, .6))
    b *= 1 + .35 * np.sin(2 * np.pi * 9 * np.arange(n) / n) + .2 * np.sin(2 * np.pi * 17 * np.arange(n) / n + 1)
    drops = []
    for _ in range(70):  # しずく: 泡がはじける、短く上がる音
        m = int(r.uniform(.006, .016) * SR)
        f = r.uniform(1800, 5200)
        q = np.arange(m) / SR
        y = np.sin(2 * np.pi * (f * q + f * r.uniform(8, 22) * q ** 2 / 2)) * np.exp(-q / (m / SR * .28))
        drops.append((r.uniform(0, 2), cut(y, .0006, .002) * r.uniform(.3, 1), r.uniform(-9, 0)))
    d = circle(n, *drops)
    return N(a, 0, .4) + N(b, -5, .4) + N(d, -9, .4)


SNOW = [.33, 1.89, 2.46, 3.94, 4.64, 5.33, 6.07, 6.74, 7.48, 8.16, 8.90, 9.72, 10.28, 11.01, 11.80, 12.46, 13.16, 13.75]


@se(-24, loop=True, win=.4)
def snow():
    """雪を踏む。ギュム、ギュム、と締まっていく (2 秒)"""
    n = 88200
    r = R('snow')
    it = []
    for k in range(46):  # 地の、途切れないきしみ
        a = SNOW[r.integers(len(SNOW))] + r.uniform(-.01, .06)
        y = C(420549, a, a + .24, r.normal(-1, 1.2))
        it.append((k / 46 * 2 + r.uniform(-.01, .01) + .02, y * np.hanning(len(y)) / (rms(y) + 1e-9) * .05, r.normal(-3, 1)))
    for k in range(6):  # こぐたびの、深い踏み込み
        a = SNOW[(k * 5 + 2) % len(SNOW)]
        y = N(C(420549, a - .01, a + .26, -3))
        it.append((k / 6 * 2 + .03 + r.uniform(0, .012), cut(y, .02, .12), 1.5 - 1.5 * (k % 2)))
    y = circle(n, *it)
    return circ_filt(y, ('hp', 130), ('pk', 1400, .7, 2), ('hs', 7000, .7, -4))


PLANK = [3.83, 9.41, 7.16, 3.26, 5.55, 2.18, 6.12, 8.36, 1.02, 9.98]


@se(-20, loop=True, win=.4)
def wood_():
    """木の橋。前輪と後輪が、板の継ぎ目をカタコト越える (2 秒)"""
    n = 88200
    r = R('bridge')
    bed = flat(loopy(filt(C(243762, 1.0, 3.9, -2), ('hp', 70)), n), .8, .15)
    it = []
    m = 15
    for k in range(m):
        t = (k + r.uniform(-.07, .07)) / m * 2
        p = PLANK[r.integers(len(PLANK))]
        semi = [0, 2, -2, 1, -3, 3][r.integers(6)] - 2
        for dt, g, s in ((0, 0, 0), (.152, -3.5, -1.5)):
            y = cut(N(C(455066, p - .004, p + .15, semi + s)), .0006, .07)
            it.append(((t + dt) % 2, y, g + r.normal(0, 1.5)))
    y = circle(n, *it)
    return circ_filt(N(bed, -5, .4) + N(y, 0, .4), ('pk', 260, .8, 3), ('hs', 5000, .7, -4))


SE['wood'] = SE.pop('wood_', SE.get('wood'))


@se(-15, .46, tail=.05, th=.2)
def brake():
    """キイッ。古い自転車のブレーキ。輪が止まる直前に、いちど高くなる"""
    y = C(574120, .235, .86, 6)
    n = int(.44 * SR)
    rate = np.interp(np.arange(n) / SR, [0, .06, .30, .44], [.93, 1.0, 1.02, 1.16])
    y = fix_len(warp(y, rate), n)
    y = filt(y, ('hp', 700, .7), ('pk', 2600, .8, 2), ('hs', 8000, .7, -4))
    r = R('brake')
    rub = filt(noise(n, r), ('bp', 1900, .6)) * (1 + .6 * np.sin(2 * np.pi * 62 * np.arange(n) / SR))
    y = N(y) + N(rub, -13)
    return air(env(y, (0, .3), (.010, .9), (.05, 1), (.34, .9), (.41, .35), (.44, 0)), 'yard', 1.8, -3, .03)


# ==== せいろ ====

STACK = [60, 62, 64, 67, 69, 72, 74, 76, 79, 81, 84, 86]
SERVE = [60, 62, 64, 67, 69, 72, 74, 76, 79, 81]


def seiro(p, v, r, tone=0.0, gap=.017):
    """せいろ 1 枚が載る「コトッ」。縁が先に当たり、すぐ全体が落ち着く。

    薄い杉の箱と漆の縁。板の節を、鳴らしたい高さに合わせてある
    """
    n = int(.30 * SR)
    f = midi_hz(p)
    k = (f / 523) ** .35
    ph = r.random(8) * 6
    # 低い音は、小さなスピーカーでも高さが分かるよう、1 オクターブ上の節を強める
    tone_ = modal(n, f * np.array([1, 2.0, 3.93, 6.6]), np.array([.17, .10, .05, .03]) / k, [1, .22 + .4 * np.clip((74 - p) / 14, 0, 1), .30, .12], ph[:4])
    box = modal(n, np.array([395, 610, 905, 1480]) * (1 + .03 * r.standard_normal(4)), [.045, .038, .030, .020], [.8, 1, .7, .45], ph[4:])
    tone_ *= 1 - np.exp(-np.arange(n) / (.0011 * SR))
    hit = wood(r, 2, .06, .35)
    edge = wood(r, 6, .025, 0)
    return mixat(.32, (0, edge, -2), (.0, N(tone_), -9 + tone), (gap, N(tone_), 0 + tone), (gap, N(box), -4), (gap, hit, -3))


@se(lambda i: -17 + .15 * i, .30, n=12, tail=.10, th=.1)
def stack(i):
    """せいろが載る音。ドレミソラ…と 1 枚ごとに上がる。上へ行くほど、わずかに明るい"""
    r = R('stack', i)
    y = seiro(STACK[i - 1], .8, r, 0, .015 + r.uniform(-.002, .003))
    return filt(y, ('hp', 150), ('hs', 3500, .7, -3 + .3 * i))


@se(lambda i: -17.5 + .15 * i, .28, n=10, tail=.12, th=.1)
def serve(i):
    """お客の手に渡る「トン」。受け止める手と盆のぶん、丸くて低い"""
    r = R('serve', i)
    f = midi_hz(SERVE[i - 1])
    n = int(.30 * SR)
    t = modal(n, f * np.array([1, 2.0, 3.98]), [.135, .08, .03], [1, .18 + .4 * np.clip((74 - SERVE[i - 1]) / 14, 0, 1), .14], r.random(3) * 6) * (1 - np.exp(-np.arange(n) / (.0016 * SR)))
    tray = modal(n, [126, 188, 325, 560], [.075, .06, .045, .03], [1, .8, .6, .4], r.random(4) * 6)
    y = mixat(.32, (0, N(t), 0), (0, N(tray), -2), (0, wood(r, -3, .07, 1), -2))
    return filt(y, ('hp', 80), ('lp', 4800, .6))


@se(-20, loop=True, win=.4)
def rattle():
    """塔がカタカタ震える (1.5 秒)。左右に揺れるたび、何枚かの縁がかちかち当たり、ときどき丼のふたが鳴る"""
    n = 66150
    r = R('rattle2')
    it = []
    size = r.uniform(-6, 3, 9)  # 段ごとの、箱の高さ
    m = 15  # 1 秒に 10 回。揺れは一定でも、当たり方は毎回ちがう
    for k in range(m):
        t = (k + r.uniform(-.16, .16)) / m * 1.5
        w = [1.0, .62, .85, .5][k % 4]
        for j in range(int(r.choice([1, 2, 2, 3, 4]))):
            q = int(r.integers(9))
            u = t + abs(r.normal(0, .016))
            it.append((u % 1.5, wood(r, size[q], .09, .85) * w, r.uniform(-5, 0)))
            if r.random() < .6:  # 縁がはねて、もう 1 度
                it.append(((u + r.uniform(.016, .034)) % 1.5, wood(r, size[q] + .4, .06, .85) * w, r.uniform(-11, -6)))
        if k in (2, 7, 8, 12):
            it.append(((t + .010) % 1.5, china(r, -5 + r.uniform(-2, 2), .07), r.uniform(-15, -12)))
    y = circle(n, *it)
    return circ_filt(y, ('hp', 170), ('pk', 520, .8, 3), ('hs', 4500, .7, -5))


@se(-20, lambda i: [.36, .50, .54][i - 1], n=3, tail=.08, th=.1)
def creak(i):
    """ギシッ、と塔がしなる。木がこすれて、くっついては滑る (スティックスリップ) 録音を、低めに"""
    if i == 1:
        y = env(N(C(590154, .195, .60, -1)), (0, .8), (.05, 1), (.20, .9), (.30, .5), (.36, 0))
        k = [330, 690, 1240]
    elif i == 2:
        y = env(N(C(590155, .40, 1.00, -3)), (0, .4), (.12, .8), (.34, 1), (.44, .4), (.50, 0))
        k = [270, 560, 980]
    else:
        y = env(N(C(590154, .60, 1.16, -3)), (0, .7), (.08, 1), (.34, .8), (.46, .4), (.54, 0))
        k = [300, 620, 1120]
    # 積んだ箱の胴に響く
    y = filt(y, ('hp', 160), ('pk', k[0], 2.5, 6), ('pk', k[1], 2.5, 4), ('pk', k[2], 2.5, 3), ('hs', 5000, .7, -5))
    return y


# ==== 危機 ====


@se(-15, .55, tail=.12, th=.05)
def slow():
    """時間が伸びる。弦のふるえと琴が、蓄音機の針ごと下へ沈み、太鼓が「ドゥーン」と尾を引く"""
    from mix import Song
    from score import Note
    s = Song('slow', 60, 1, room='club', circ=False, tail=-2.4, seed=3, breathe=0)
    s.add('st', 'base', [Note(0, 1.5, p, .7) for p in (57, 60, 64, 69, 72)], 'line_poly', 'violins_trem', -18, 0, 1.6, jit=0, vib=None, attack=.004, rel=.1, even=.4)
    s.add('ce', 'base', [Note(0, 1.5, p, .8) for p in (45, 52)], 'line_poly', 'cellos', -18, 0, 1.6, jit=0, vib=None, attack=.004, rel=.1, even=.4)
    s.add('ko', 'base', [Note(i * .05, 1, p, .8) for i, p in enumerate((81, 79, 76, 74, 72, 69, 67, 64))], 'struck', 'koto', -17, 0, 1.6, jit=0, let=True)
    x = sum(s.render(jobs=1).values()).mean(1)
    n = int(.56 * SR)
    t = np.arange(n) / SR
    y = fix_len(warp(x[int(.012 * SR):], 1.05 * np.exp(-t / .26) + .10), n)
    lo = onepole(y, 700.0)
    k = np.clip(t / .5, 0, 1) ** .7
    y = lo * (.4 + .6 * k) + (y - lo) * (1 - k)  # 沈むほど、こもる
    d = np.sin(2 * np.pi * np.cumsum(44 + 62 * np.exp(-t / .10)) / SR) * np.exp(-t / .24) * (1 - np.exp(-t / .003))
    d = saturate(d * 1.2, 1.2)
    z = band.get('bd_giant').pick(60, .9)
    m = read(z.x, z.pat - .004 * z.sr + np.cumsum(.35 + .75 * np.exp(-t / .12)) * z.sr / SR)
    return N(y, 0, .1) + N(d, 0, .1) + N(m, 1, .1)


@se(-16, .32, tail=.05, th=.06)
def release():
    """時間が戻る。沈んでいた針が、上へ跳ね上がる"""
    from mix import Song
    from score import Note
    s = Song('rel', 60, 1, room='club', circ=False, tail=-2.6, seed=4, breathe=0)
    s.add('ko', 'base', [Note(i * .040, 1, p, .6 + .04 * i) for i, p in enumerate((60, 62, 64, 67, 69, 72, 74, 76, 79, 81))], 'struck', 'koto', -17, 0, 1.4, jit=0, let=True)
    s.add('st', 'base', [Note(0, 1.2, p, .7) for p in (60, 67, 72, 76)], 'line_poly', 'violins_trem', -20, 0, 1.6, jit=0, vib=None, attack=.004, rel=.1, even=.4)
    x = sum(s.render(jobs=1).values()).mean(1)
    n = int(.32 * SR)
    t = np.arange(n) / SR
    y = fix_len(warp(x[int(.012 * SR):], .42 + .95 * (t / .30) ** 1.5), n)
    r = R('rel')
    w = filt(noise(n, r), ('hp', 500))
    a, b = onepole(w, 1500.0), w - onepole(w, 3500.0)
    k = np.clip(t / .28, 0, 1)
    w = env(a * (1 - k) + b * k, (0, .25), (.12, .5), (.25, 1), (.285, .25), (.32, 0))
    return env(N(y, 0, .05), (0, .55), (.2, 1), (.27, 1), (.32, .2)) + N(w, -6, .05)


@se(-15.5, loop=True, win=.4)
def roll_drum():
    """大太鼓のドロドロドロ…と、小太鼓の細かい連打 (1.6 秒)"""
    import player
    n = 70560
    r = R('rolldrum')

    def beat(inst, m, v, g, p, bend, cut_, acc, eq):
        ev = []
        for k in range(m):
            t = (k + r.normal(0, .035)) / m * 1.6
            ev.append(player.Ev(t % 1.6, .2, p, float(np.clip(v * (1.0 if k % 2 == 0 else acc) + r.normal(0, .035), .1, 1)), ''))
        ev.sort(key=lambda e: e.t)
        buf = np.zeros(n)
        player.struck(buf, ev, band.get(inst), r, circ=True, let=True, cut=cut_, bend=bend)
        return N(circ_filt(buf, *eq), g, .4)
    out = beat('bd_giant', 18, .82, 0, 60, (1.2, .03), .05, .9, [('hp', 55), ('pk', 900, .7, 4)])
    out += beat('snare_rope', 36, .55, -6, 62, None, .05, .8, [('hp', 200)])
    out += beat('snare_hi', 36, .60, -6, 60, None, .05, .8, [('hp', 200), ('hs', 7000, .7, -3)])
    q = 2 * np.pi * np.arange(n) / n
    out *= 1 + .12 * np.sin(2 * q - 1)  # 打つ人の、寄せては返す力み
    return circ_conv(out, room.ir(0.0, 1.6, 'club', -5.0).mean(1))


# ==== ぶつかる ====


def thump(f, t60, r, drop=.5, tick=.4):
    """重い物の「ドン」。頭がわずかに高い"""
    n = int(t60 * 1.3 * SR)
    t = np.arange(n) / SR
    y = np.sin(2 * np.pi * np.cumsum(f * (1 + drop * np.exp(-t / .018))) / SR) * np.exp(-6.9 * t / t60) * (1 - np.exp(-t / .0008))
    y += tick * filt(noise(n, r), ('bp', f * 5, .7)) * np.exp(-t / .008)
    return y


def metal(r, f0, n, t60, ratios=(1, 1.31, 1.78, 2.27, 2.95, 3.61, 4.4, 5.7, 7.1), g=1.0):
    """薄い金物 (バケツ・一斗缶)。へこんだ板なので、節がふぞろい"""
    ra = np.array(ratios) * (1 + .03 * r.standard_normal(len(ratios)))
    return modal(n, f0 * ra, t60 * np.array(ra) ** -.6, np.array([1, .9, 1, .8, .8, .6, .5, .4, .3])[:len(ra)] * r.uniform(.6, 1.2, len(ra)), r.random(len(ra)) * 6) * g


@se(-11.5, .55, tail=.15, drive=1.0, th=.12)
def hit_wood():
    """木箱に「ガコッ、バキッ」"""
    r = R('hit_wood')
    y = mixat(.75, (0, N(C(475193, 8.018, 8.25, -3)), 1), (.0, N(C(66769, .035, .62, 0)), 0), (.004, N(C(580843, .522, .80, 1)), -3), (.012, N(C(241601, .16, .46, 0)), -8),
              (.095, wood(r, 0, .10, .8), -8), (.16, wood(r, 3, .09, .8), -11), (.235, wood(r, 5, .08, .6), -15))
    return air(filt(y, ('hp', 85), ('pk', 180, .8, -2), ('hs', 7000, .7, -3)), 'yard', 1.6, -4)


@se(-11.5, .70, tail=.25, drive=1.2, th=.15)
def hit_barrel():
    """樽。中の空気が「ドゴン」と響き、たがが鳴る"""
    r = R('hit_barrel')
    y = mixat(.9, (0, N(C(520144, .092, .60, -7)), 1), (.001, N(C(520140, .078, .42, -10)), 0), (0, N(thump(74, .22, r)), -1), (.004, N(C(66769, .03, .36, -3)), -6),
              (.012, N(metal(r, 610, int(.25 * SR), .16)), -17), (.21, N(C(520144, .092, .40, -6.4)), -11), (.35, N(C(520144, .092, .35, -6)), -18))
    return air(y, 'yard', 1.6, -2)


@se(-12, .80, tail=.22, drive=.8, th=.12)
def hit_metal():
    """金物屋の軒先。バケツと鍋が「ガシャン、カランカラン…」と回って止まる"""
    r = R('hit_metal')
    z = band.get('crash_tight').pick(60, .95)
    n = int(.30 * SR)
    t = np.arange(n) / SR
    cym = cut(N(read(z.x, z.on + np.arange(n) * .8 * z.sr / SR) * np.exp(-t / .07)), .0004, .1)
    hit = N(filt(noise(.09 * SR, r), ('hp', 1200)) * np.exp(-t[:int(.09 * SR)] / .018))
    y = mixat(1.0, (0, N(thump(130, .08, r)), -4), (0, hit, -3), (0, N(C(405765, 0, 1.0, -3)), 0), (.02, N(C(405763, .45, 1.4, 0)), -3), (0, cym, -3),
              (0, cut(N(kenney('impact_plate_heavy_000', -2)), .0004, .1), -3), (0, N(C(27366, .14, .9, -3)), -10))
    return air(filt(y, ('hp', 100), ('pk', 2800, .7, -1.5), ('hs', 8000, .7, -3)), 'yard', 1.6, -4)


@se(-13.5, .55, tail=.20, th=.15)
def hit_soft():
    """人や犬に「ぽよん」。やわらかい当たりと、口琴のばね"""
    r = R('hit_soft')
    b = C(518645, .172, .85, -5)
    n = len(b)
    t = np.arange(n) / SR
    b = fix_len(warp(b, 1 + .16 * np.sin(2 * np.pi * 7.0 * t) * np.exp(-t / .22)), n)  # ぷるぷる揺れる
    y = mixat(.75, (0, N(thump(118, .13, r, .9, .10)), 1), (.012, N(b), 0), (0, N(filt(C(475441, 8.475, 8.60, -3), ('lp', 1800))), -5))
    return filt(y, ('hp', 70), ('hs', 4000, .7, -4))


# ---- 瀬戸物とせいろの粒 ----

SMASH = [(128257, .0, .55), (128259, .0, 1.0), (128267, .10, .80), (128276, .18, .80), (565640, .035, .60), (565641, .035, .80), (565642, .015, .80), (511764, .42, 1.3),
         (186363, 2.745, 3.7), (186363, 10.525, 11.3), (186363, 5.915, 6.55), (399080, 2.93, 3.6), (399080, 5.81, 6.7), (164857, .37, 1.3)]
SHARD = [(128278, .735, .87), (128278, 1.315, 1.47), (565640, .60, .90), (565640, .965, 1.25), (186363, .715, 1.0), (186363, .0, .19), (128276, .76, 1.10), (128267, .455, .62)]


def smash(r, semi=0.0, k=None, sec=None):
    i, a, b = SMASH[int(r.integers(len(SMASH))) if k is None else k]
    y = C(i, a, b, semi)
    if sec:
        y = y[:int(sec * SR)]
    return cut(N(y), .0004, min(.15, len(y) / SR * .4))


def shard(r, semi=0.0):
    i, a, b = SHARD[int(r.integers(len(SHARD)))]
    y = C(i, a, b, semi)
    return cut(N(y), .0004, .05)


@se(-13.5, lambda i: [.55, .70, .80, .95][i - 1], n=4, tail=.20, drive=.6, th=.12)
def drop(i):
    """せいろや丼が 1〜3 枚落ちる。1・2 は 1 枚、3・4 は 2〜3 枚"""
    r = R('drop', i)
    if i == 1:
        it = [(0, N(C(475193, 20.02, 20.25, -3)), 1), (.003, wood(r, -4, .14, 1), 0), (.092, N(C(475193, 30.02, 30.2, -1)), -5), (.165, wood(r, 1, .08, 1), -9), (.215, wood(r, 2, .06, 1), -13), (.25, wood(r, 2.5, .05, 1), -17)]
    elif i == 2:
        it = [(0, smash(r, -1, 1), 0), (0, N(thump(120, .07, r)), -5), (.10, shard(r, 1), -8), (.24, china(r, 3), -13), (.33, china(r, 5), -18)]
    elif i == 3:
        it = [(0, wood(r, -4, .12, 1), 0), (.003, smash(r, 1, 6), 0), (.12, wood(r, -1, .10, .8), -4), (.14, smash(r, 3, 0), -5), (.30, shard(r, 2), -11), (.41, china(r, 4), -14), (.50, wood(r, 3, .06), -15), (.52, china(r, 6), -19)]
    else:
        it = [(0, smash(r, -3, 11), 1), (.003, wood(r, -5, .14, 1), -1), (0, N(thump(95, .10, r)), -4), (.09, smash(r, 0, 4), -3), (.20, wood(r, -1, .1, .8), -6), (.26, smash(r, 4, 2), -7), (.42, shard(r, 1), -12), (.55, china(r, 3), -14), (.63, china(r, 5), -17), (.69, china(r, 6), -20)]
    return air(filt(mixat(1.1, *it), ('hp', 80), ('hs', 8000, .7, -3)), 'yard', 1.7, -2)


def avalanche(id, sec, count, hush_=0.0, mass=1, body=.22, tau=.42, end=None):
    """崩れる音。粒の数・大きさ・高さを、時刻で変えていく。

    count: 粒の数、mass: 大きな塊の数、body: 塊が落ち続ける秒、tau: 粒が減っていく速さ
    """
    r = R(id)
    it = []
    t0 = hush_
    if hush_:  # はじめの 1 枚がカタッと傾き、一瞬しずかになる
        it += [(0, wood(r, 1, .05, .5), -6), (.012, china(r, -2, .06), -9)]
    for k in range(mass):  # 塔の重さ
        u = t0 + (0 if k == 0 else r.uniform(.03, body))
        it += [(u, smash(r, -7 + 1.2 * k + r.uniform(-1, 1)), 1.5 - 1.2 * k), (u, wood(r, -7 + k, .2, 1), 0 - .8 * k), (u + r.uniform(0, .01), N(thump(62 + 9 * k, .22, r)), 0 - 2 * k)]
    for k in range(count):
        # 時刻: はじめに密、しだいにまばら
        q = r.random()
        t = body * r.random() if q < .28 else body * .5 + r.exponential(tau)
        if t > sec - .12:
            t = r.uniform(.1, sec - .2)
        x = t / sec  # 0 → 1 で、粒は細かく・高く・小さく
        g = -3 - 15 * x ** .8 + r.normal(0, 2.2)
        semi = -5 + 13 * x + r.normal(0, 2.2)
        z = r.random()
        if z < .34 * (1 - x) ** 1.5:
            y = smash(r, semi, sec=max(.12, .7 * (1 - x)))
        elif z < .60 - .15 * x:
            y = wood(r, semi - 1, .12 * (1 - .4 * x), .7)
            g += 1
        elif z < .82:
            y = shard(r, semi * .7)
            g -= 2
        else:
            y = china(r, semi * .8, .12)
            g -= 2
        it.append((t0 + t, y, g))
        # 小さい粒は、はねて 2〜4 回、間をつめながら鳴る
        if r.random() < .35 + .3 * x:
            dt = r.uniform(.05, .11)
            for b in range(int(r.integers(1, 4))):
                t += dt
                if t < sec - .06:
                    it.append((t0 + t, (china if r.random() < .6 else wood)(r, semi * .8 + b * .3, .08), g - 5 - 3.5 * b))
                dt *= r.uniform(.55, .75)
    y = mixat(sec + .4, *it)
    # 割れた物どうしがこすれて流れる、ザラザラ
    bed = np.concatenate([C(127200, .25, 2.9, -2), C(128263, .3, 2.1, -1)])
    e = [(0, 0), (t0, 0), (t0 + .03, 1), (t0 + body, .75), (t0 + body + tau, .33), (t0 + body + 2.2 * tau, .10), (sec * .85, .015), (sec, 0)]
    y += env(fix_len(N(bed, -4), len(y)), *e)
    y = filt(y, ('hp', 45), ('pk', 2600, .7, -1.5), ('hs', 8000, .7, -4))
    return air(y, 'yard', 2.0, 0)


@se(-10.5, 1.4, tail=.35, drive=1.0, th=.12)
def crash_s():
    return avalanche('crash_s', 1.4, 26, mass=1, body=.14, tau=.30)


@se(-11.2, 2.2, tail=.5, drive=0.9, th=.12)
def crash_m():
    return avalanche('crash_m', 2.2, 64, mass=2, body=.26, tau=.46)


@se(-11.0, 3.2, tail=.7, drive=0.9, th=.02)
def crash_l():
    """瀬戸物の雪崩。カタッ…(一瞬のしずけさ)…どしゃあん、ガラガラ、カラン、コロ…

    遊びは、地面に着いた瞬間に鳴らす。絵より遅れて聞こえないよう、しずけさは 0.06 秒だけ
    """
    return avalanche('crash_l', 3.2, 150, hush_=.06, mass=4, body=.42, tau=.62)


@se(-14, 2.0, tail=.04, th=.1)
def spin():
    """最後の丼が、くわん、くわん、くわんくわんくわん……と回って、急に止まる。

    傾いた円盤の縁が床を回る速さは、傾きが減るほど速くなり、終わりは有限の時刻に詰まる (オイラーの円盤)。
    縁が当たる音は、皿が倒れるときの録音から 1 打ずつ取る。丼と床のすき間が開いたり閉じたりするので、
    1 回りごとに音色が「くわん」と動く
    """
    import scipy.signal as ss
    r = R('spin')
    sec, end = 2.0, 1.88
    n = int(sec * SR)
    t = np.arange(n) / SR
    u = np.clip((end - t) / end, 1e-4, 1)
    hz = np.minimum(2.9 * u ** -.66, 44)
    ph = np.cumsum(hz) / SR
    a = u ** .5 * (t < end)  # 傾き
    hits = [cut(N(C(382652, x, x + .125, -1.5)), .0006, .05) for x in (.176, .372, .522, .655, .770, .880)]
    it, exc = [], np.zeros(n)
    k = 0
    while True:
        i = int(np.searchsorted(ph, k / 2 + .02))
        if i >= int((end - .004) * SR):
            break
        g = a[i] * (1 if k % 2 == 0 else .5) * r.uniform(.85, 1.1)
        m = min(int(SR / hz[i] * .8), len(hits[0]))
        it.append((i / SR, cut(hits[int(r.integers(6))][:max(m, 300)], .0006, min(.05, m / SR * .5)) * g))
        w = int(.0012 * SR)
        exc[i:i + w] += (g * np.hanning(w))[:max(0, min(w, n - i))]
        k += 1
    y = mixat(sec, *it)[:n]
    # 丼の縁の節 (わずかに割れて、うなる)。焼き物らしく、澄んで長め
    fr = np.array([1264, 1281, 2710, 2744, 4630, 4690, 6880])
    ir = modal(int(.6 * SR), fr, [.42, .40, .26, .25, .15, .14, .09], [1, .85, .8, .7, .45, .35, .2], r.random(7) * 6)
    rub = filt(noise(n, r), ('bp', 2600, .5)) * a * (.25 + .75 * (.5 + .5 * np.cos(2 * np.pi * ph)) ** 3) * .010
    z = ss.fftconvolve(exc + rub, ir)[:n]
    y = N(y, 0, .1) + N(z, -2, .1)
    c = 760 + 1900 * (.5 + .5 * np.cos(2 * np.pi * ph - .5)) * a ** .4  # すき間の空気
    y = .5 * y + 1.3 * sweep(y, c, 1.9)
    y *= np.where(t < end, 1, np.exp(-(t - end) / .010))
    return air(N(y) + mixat(sec, (end - .004, cut(N(C(382652, 1.415, 1.52, 0)), .001, .05), -5))[:n], 'yard', 1.5, -5)


def sweep(x, c, q=2.0):
    """山の動く帯域通過"""
    g = np.tan(np.pi * np.clip(c, 60, 12000) / SR)
    r = 1 / q
    s1 = s2 = 0.0
    out = np.empty(len(x))
    for i in range(len(x)):
        gi = g[i]
        hp = (x[i] - (r + gi) * s1 - s2) / (1 + gi * (gi + r))
        bp = gi * hp + s1
        s1 = gi * hp + bp
        lp = gi * bp + s2
        s2 = gi * bp + lp
        out[i] = r * bp
    return out


@se(-14, .36, tail=.12, th=.1)
def plop():
    """頭に丼が「すぽっ」"""
    r = R('plop')
    n = int(.030 * SR)
    suck = filt(noise(n, r), ('bp', 1100, .8)) * np.linspace(.05, 1, n) ** 2
    y = mixat(.45, (0, N(cut(suck, .001, .002)), -13), (.026, N(C(251659, .118, .44, -4)), 1), (.028, N(C(269501, .056, .26, -8)), -4), (.030, cut(N(modal(int(.22 * SR), [610, 1540, 2710], [.13, .08, .05], [1, .5, .3])), .001, .05), -12))
    return filt(y, ('hp', 90))


@se(-15, .95, tail=.20, th=.12)
def crow():
    """カラスが「カアー」。屋根の上から、間の抜けた 1 声"""
    y = C(536732, .085, .90, -.6)
    return air(filt(y, ('hp', 320), ('pk', 2600, .8, -1)), 'yard', 4.0, 1)


# ==== 届ける ====


@se(-16, .62, tail=.10, th=.12)
def slurp():
    """ズズーッ。本物の麺をすする音に、つゆのぴちぴち"""
    a = hush(C(363963, .03, .70, .5), C(363963, .0, .06, .5), 1.0, .3)
    b = C(401932, .10, .72, 2)
    n = int(.62 * SR)
    a, b = fix_len(a, n), fix_len(b, n)
    r = R('slurp')
    fl = 1 + .45 * np.sin(2 * np.pi * np.cumsum(27 + 6 * smooth_noise(n, 8, r)) / SR)  # 唇と麺のびらびら
    y = N(a) * fl + N(b, -5)
    y = env(y, (0, .5), (.03, .8), (.30, .9), (.50, 1), (.57, .5), (.62, 0))
    return filt(y, ('hp', 260), ('pk', 2600, .7, 1.5), ('hs', 8000, .7, -5))


@se(-17, .60, tail=.15, th=.12)
def coin():
    """小銭が手のひらに「チャリン」"""
    y = mixat(.7, (0, N(C(151842, 3.715, 4.28, 0)), 0), (.004, N(C(364848, .52, .80, 3)), -7))
    return filt(y, ('hp', 600), ('pk', 3500, .8, -1), ('hs', 8000, .7, -2))


# ==== 町 ====


@se(-19, 2.0, tail=.50, win=.4, th=.10)
def wind():
    """川風の突風。電線がヒューと鳴る"""
    r = R('wind')
    n = int(2.1 * SR)
    a = fix_len(C(565140, 9.0, 11.6, 2), n)
    b = fix_len(C(438869, 19.0, 21.3, 0), n)
    e = [(0, .25), (.25, .55), (.75, 1), (1.0, .95), (1.5, .4), (2.0, .04)]
    y = env(N(filt(a, ('hp', 90)), 0, .4), *e) + env(N(filt(b, ('hp', 250)), -3, .4), *[(p, q ** 1.4) for p, q in e])
    t = np.arange(n) / SR
    f = np.interp(t, [0, .8, 1.3, 2], [430, 760, 690, 420]) * (1 + .02 * smooth_noise(n, 5, r))
    h = sweep(noise(n, r), f, 16) + .5 * sweep(noise(n, r), f * 1.52, 18)
    return y + env(N(h, -8, .4), *[(p, q ** 2) for p, q in e])


@se(-25, loop=True, win=.4)
def river():
    """川の流れ (4 秒)"""
    n = 176400
    a = loopy(filt(C(346139, 5.0, 10.2, 0), ('hp', 120)), n, .8)
    b = loopy(filt(C(460234, 4.0, 9.2, 0), ('hp', 400)), n, .8)
    return circ_filt(N(a, 0, .4) + N(b, -4, .4), ('pk', 2500, .7, -2), ('hs', 6000, .7, -4))


@se(-24, loop=True, win=.4)
def rain():
    """雨。瓦・傘・石だたみに落ちる粒が、近くと遠くで混ざる (4 秒)"""
    n = 176400
    a = loopy(filt(C(470483, 20.0, 25.2, 1), ('hp', 350)), n, .8)
    b = loopy(filt(soft(C(369493, 2.0, 7.2, 0), 3.0, .008), ('hp', 900)), n, .8)
    c = loopy(filt(C(146194, 20.0, 25.2, 0), ('hp', 250)), n, .8)
    y = circ_filt(N(a, 0, .4) + N(b, -3, .4) + N(c, -3, .4), ('pk', 2500, .7, -2), ('hs', 8000, .7, -3))
    return tame(y, 10.5)


@se(-14.5, loop=True, win=.4)
def tram():
    """路面電車の走る音 (3 秒の輪)。台車がレールの継ぎ目で「ゴトンゴトン」。

    近づいて遠ざかる大きさは、遊びの側でつける。だから、ここでは大きさを一定にしてある
    """
    r = R('tram')
    n = 132300
    a = flat(loopy(C(250298, 15.3, 19.1, 0), n, .6), .9, .3)
    b = flat(loopy(filt(C(159156, 14.2, 18.0, 0), ('hp', 160)), n, .6), .9, .3)
    bed = N(a, 0, .4) + N(b, -3, .4)
    it = []
    # 2 軸の台車が 2 つ。継ぎ目 1 つで「ゴトン」、少しあいて、うしろの台車が「ゴトン」
    for t, g in ((.10, 0), (.72, -1.5), (1.60, -.5), (2.22, -2)):
        for dt, h in ((0, 0), (.150, -2)):
            z = mixat(.4, (0, N(thump(61, .15, r, .8, .5)), 0), (0, N(thump(142, .09, r, .4, .6)), -3), (.001, cut(N(kenney('impact_metal_heavy_00%d' % r.integers(5), -9)[:int(.12 * SR)]), .001, .06), -9), (0, N(C(520144, .092, .30, -9)), -5))
            it.append((t + dt, z, g + h))
    y = N(bed, 0, .4) + N(circle(n, *it), -4, .4)
    q = 2 * np.pi * np.arange(n) / n
    whine = saturate(np.sin(990 * q + .8 * np.sin(q) + .3 * np.sin(7 * q)) * 1.5, 1.5) * (1 + .25 * np.sin(5 * q + 1))  # 吊り掛けモーターの唸り (330 Hz)
    y += N(circ_filt(whine, ('lp', 1500)), -20, .4)
    return circ_filt(y, ('hp', 38), ('hs', 6000, .7, -3))


@se(-16, 1.0, tail=.35, th=.12)
def tram_bell():
    """チンチン。運転士が足で踏む鐘"""
    a = C(479980, .285, 1.24, 3)
    b = C(479980, 1.235, 2.3, 3)
    return air(filt(mixat(1.1, (0, N(a), 0), (.30, N(b), 0)), ('hp', 380), ('hs', 7000, .7, -3)), 'yard', 2.5, 0)


@se(-14.5, .80, tail=.10, th=.12)
def horn():
    """古いタクシーの「パッ、パー」"""
    x = C(572226, .02, .24, -1)
    y = stretch(C(572226, .48, .74, -1), 1.75)
    k = mixat(.85, (0, cut(N(x[:int(.13 * SR)]), .004, .03), -.5), (.215, cut(N(y[:int(.46 * SR)]), .006, .06), 0))
    return air(filt(k, ('hp', 260), ('pk', 2600, .8, -2)), 'yard', 3.0, 0)


@se(-14, 6.0, tail=2.2, win=.4, th=.05)
def bell_temple():
    """除夜の鐘。本物の梵鐘の録音。ゴーン……ン……ン、と 1.7 秒でうなる

    録音の 2.5 秒から先に、ごく小さく人の声と物音が入っている。撞いたあとに残る節は 500 Hz より下だけなので、
    1 秒を過ぎたら、その上を落として消す
    """
    y = C(397352, .285, 6.6, 0)
    y = hush(y, C(397352, 27.5, 29.3, 0), 1.5, .05)
    t = np.arange(len(y)) / SR
    k = onepole(y, 3000)
    y = k + (y - k) * np.exp(-t / 1.2) * .8
    low = filt(y, ('lp4', 520), ('lp4', 620))
    w = np.clip((t - .9) / 1.2, 0, 1)
    w = w * w * (3 - 2 * w)
    return y * (1 - w) + low * w


@se(-20, .75, tail=.12, win=.2, th=.05)
def yukisuberi():
    """枝の雪が、ずるっとすべりだして、空を切る。ズザ…"""
    r = R('yukisuberi')
    n = int(.72 * SR)
    t = np.arange(n) / SR
    y = fix_len(C(420549, 1.89, 2.9, -5), n)
    grain = filt(noise(n, r), ('hp', 900), ('pk', 2600, .7, 4), ('lp', 7000, .6))
    grain *= .55 + .45 * smooth_noise(n, 46, r)
    y = N(filt(y, ('hp', 260)), -2, .3) + N(grain, 0, .3)
    # すべりだしは、ずるずる。枝を離れると、すうっと高くなる
    k = 1 / (1 + np.exp(-(t - .26) / .05))
    y = filt(y, ('lp', 2200, .6)) * (1 - k) + filt(y, ('hp', 700)) * k
    return env(y, (0, .15), (.07, .9), (.22, .55), (.34, 1), (.62, .5), (.72, 0))


@se(-11.5, 1.05, tail=.3, drive=.8, th=.12)
def dosa():
    """杉の枝の雪が、道にどさっと落ちる。重い底と、つぶれる雪のきしみ、あとからこぼれる粒"""
    r = R('dosa')
    n = int(.62 * SR)
    t = np.arange(n) / SR
    low = thump(52, .34, r, .8, .12)
    # つぶれる雪。はじめは詰まった「ドッ」、すぐ「サッ」とほどける
    body = filt(noise(n, r), ('lp', 760, .6), ('hp', 60)) * np.exp(-t / .055)
    hiss = filt(noise(n, r), ('hp', 700), ('pk', 2100, .7, 3), ('lp', 6500, .6)) * (1 - np.exp(-t / .012)) * np.exp(-t / .15)
    squeak = [(.0, N(C(420549, 3.93, 4.25, -9)), -3), (.05, N(C(420549, 5.32, 5.62, -7)), -7)]
    crumbs = []
    for _ in range(16):
        a = SNOW[r.integers(len(SNOW))]
        crumbs.append((.16 + .6 * r.random() ** 1.6, cut(N(C(420549, a, a + .1, r.uniform(-2, 4))), .003, .05), r.uniform(-24, -13)))
    y = mixat(1.1, (0, N(low), 1), (0, N(body), 0), (.012, N(hiss), -3), *squeak, *crumbs)
    return air(filt(y, ('hp', 38), ('hs', 6500, .7, -3)), 'yard', 1.9, -3)


@se(-22, 1.9, tail=.5, th=.1)
def clap_wood():
    """遠くの拍子木。「火の用心」の、チョン、チョン"""
    r = R('clap_wood')
    y = mixat(1.0, (0, clapper(94, .9, r), 0), (.62, clapper(94, .85, r), -1))
    y = filt(y, ('lp', 3600, .6), ('hp', 300))
    far = air(y, 'yard', 9.0, 3, .9)
    echo = np.concatenate([np.zeros(int(.21 * SR)), filt(far, ('lp', 1900, .6))])[:len(far)]  # 向かいの家並みから返る
    return far + .35 * echo


@se(-24, 1.2, tail=.45, th=.10)
def steam():
    """釜の湯気。ふたがかたかた浮いて、シュウ…"""
    r = R('steam')
    a = C(234782, .10, 1.40, -5)
    n = int(1.25 * SR)
    a = fix_len(filt(a, ('lp', 5200, .6), ('hp', 350)), n)
    w = filt(noise(n, r), ('bp', 1300, .5))
    y = env(N(a, 0, .2) + N(w, -4, .2), (0, .35), (.12, .9), (.4, 1), (.8, .5), (1.2, .02))
    it = [(t, cut(N(modal(int(.06 * SR), [520, 830, 1370], [.05, .04, .03], [1, .7, .5], r.random(3) * 6)), .0008, .02), g) for t, g in ((.10, -13), (.17, -15), (.235, -12), (.33, -16), (.41, -14), (.56, -18))]
    return y + mixat(n / SR, *it)[:n]


@se(-24.5, loop=True, win=.4)
def crowd_loop():
    """参道のざわめき (4 秒)。別々の人混みを 3 つ重ねて、言葉が聞き取れないところまで混ぜる"""
    n = 176400
    a = loopy(C(504906, 30.0, 35.2, 0), n, .8)
    b = loopy(C(455688, 30.0, 35.2, -1), n, .8)
    c = np.roll(loopy(C(504906, 71.0, 76.4, 1.5), n, .8), n // 3)
    y = N(a, 0, .4) + N(b, -2, .4) + N(c, -3, .4)
    return circ_filt(y, ('hp', 170), ('pk', 2600, .7, -2), ('hs', 4500, .7, -5))


@se(-19, 3.6, tail=1.4, win=.4, th=.10)
def thunder_far():
    """遠雷。低くゴロゴロと転がる"""
    y = C(236996, 2.0, 5.9, -1)
    y = hush(y, C(236996, 13.6, 15.4, -1), 1.6, .1)
    z = C(581123, 3.1, 7.2, 0)
    m = min(len(y), len(z))
    return env(filt(N(y[:m], 0, .4) + N(z[:m], -5, .4), ('hp', 40), ('lp', 1700, .6), ('pk', 160, .7, 3)), (0, .6), (.25, 1), (2.2, .75), (3.6, .1))


# ==== 猫 ====


@se(-15.5, .46, tail=.08, th=.08)
def meow1():
    """にゃっ。ご機嫌に、短く"""
    y = C(64005, .035, .52, -1.2)
    return filt(hush(y, C(64005, .55, .65, -1.2), 1.0, .2), ('hp', 330), ('pk', 2800, .8, -1))


@se(-16.5, 1.0, tail=.18, th=.08)
def meow2():
    """にゃあぁ…?。戸を開けてほしい猫の、訴える声。少しふるわせて不安げに"""
    y = C(577879, 24.20, 25.12, .5)
    y = hush(y, C(577879, 20.2, 21.6, .5), 1.5, .08)
    n = len(y)
    t = np.arange(n) / SR
    r = R('meow2')
    d = np.clip((t - .25) / .3, 0, 1)
    y = fix_len(warp(y, 1 + .009 * d * np.sin(2 * np.pi * 6.1 * t + .4 * smooth_noise(n, 4, r))), n)
    y *= 1 - .20 * d * (.5 + .5 * np.sin(2 * np.pi * 6.1 * t + 1))
    return filt(y, ('hp', 330))


@se(-12.5, .80, tail=.15, drive=.5, th=.12)
def meow3():
    """フギャーッ!。落ちる猫の悲鳴。怒った猫の声を少し高くし、別の猫の声の上のほうを重ねて太らせる"""
    a = C(49784, 3.42, 4.25, 4)
    b = C(577879, 11.05, 12.05, 5)
    y = mixat(.85, (0, cut(N(a), .003, .08), 0), (0, cut(N(filt(b, ('hp', 2000))), .004, .1), -7))
    return filt(y, ('hp', 380), ('pk', 3200, .8, 1))


@se(-19.5, 1.5, tail=.20, win=.4, th=.08)
def purr():
    """ゴロゴロ。息を吐くときと吸うときで、少し変わる"""
    y = C(473694, .02, 1.60, 0)
    y = hush(y, C(473694, 17.6, 18.8, 0), 1.0, .2)
    k = N(y, 0, .1)
    # 低い所が鳴らない小さなスピーカーでも聞こえるよう、倍音をほんの少し足す
    h = filt(saturate(k * 2.0, 1.2), ('hp', 200), ('lp', 1500, .6))
    return env(filt(k, ('hp', 45), ('pk', 420, .6, 4)) + N(h, -11, .1), (0, .5), (.12, 1), (1.3, .9), (1.5, 0))


def page(k, semi=0.0):
    """頁をめくる録音から、紙 1 枚の「パタ」"""
    t, L = [(5.095, .22), (11.14, .20), (5.27, .20), (11.53, .20)][k % 4]
    return cut(N(hush(C(70760, t - .03, t + L, semi), C(70760, 8.75, 9.75, semi), 1.2, .1)), .002, .06)
