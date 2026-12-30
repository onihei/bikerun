"""曲を、よその音源と差し替える。1 周を切り出し、継ぎ目をつなぎ、大きさをそろえて、遊びに入る形で書き出す。

    # 1. 速さ・1 拍目・回せる所を探す (書き出さない)。--bpm は頼んだ速さ。前後 6 % の中で探す
    python -I tools/audio/swap.py leg0 --bpm 132 --find 曲.wav
    # 2. 12.40 秒の 1 拍目から 24 小節を 1 周にして書き出す
    python -I tools/audio/swap.py leg0 --bpm 131.8 --start 12.40 --bars 24 曲.wav
    # 楽器ごとに分かれているとき。同じ名前を 2 つ以上書くと、足し合わせる
    python -I tools/audio/swap.py leg0 --bpm 131.8 --start 12.40 --bars 24 base=太鼓.wav base=低音.wav lead=節.wav hot=合いの手.wav
    # 1 回きりの曲 (dawn)
    python -I tools/audio/swap.py dawn --bpm 84 --start 0.20 --sec 38 --once 曲.wav
    # suno.json で選んである曲を、まとめて。フォルダに title.wav leg0.wav … dawn.wav の名前で置く (ある物だけ差し替える)
    python -I tools/audio/swap.py all フォルダ

1 周の長さは、bpm × 小節から決めたあと、前後 60 ms の中で「頭と、1 周あとがいちばん似ている所」に合わせる
(--exact なら合わせない)。もとの曲に戻すには pack.py bgm <id>。
"""
import argparse
import json
import os
import subprocess
import sys

import numpy as np
import scipy.signal as ss
import soundfile as sf

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pack  # noqa: E402
from dsp import SR, db, fade, limit_gain, lufs, resample, true_peak, undb  # noqa: E402

STEMS = ('base', 'lead', 'hot')


def load(p):
    if not p.lower().endswith(('.wav', '.flac', '.aif', '.aiff')):  # mp3 や m4a は、いったん wav に
        import subprocess
        import tempfile
        with tempfile.TemporaryDirectory() as d:
            q = os.path.join(d, 'a.wav')
            subprocess.run(['ffmpeg', '-v', 'error', '-i', p, '-c:a', 'pcm_f32le', q], check=True)
            return load(q)
    x, sr = sf.read(p, always_2d=True)
    x = np.repeat(x, 2, 1) if x.shape[1] == 1 else x[:, :2]
    return x if sr == SR else resample(x, sr, SR)


def attacks(x):
    """音の出だしの強さを、1 ms ごとに"""
    y = ss.sosfilt(ss.butter(2, 150, 'high', fs=SR, output='sos'), x)
    k = np.hanning(int(.008 * SR))
    e = np.sqrt(np.convolve(y ** 2, k / k.sum(), 'same'))[::44]
    return np.maximum(0, np.diff(np.log(e + .01 * e.max() + 1e-9), n=1, prepend=0))[1:], 44


def match(a, b):
    """b の中で a にいちばん似た所。(位置, 似かた 0〜1)"""
    a = a - a.mean()
    c = ss.correlate(b - b.mean(), a, 'valid', 'fft')
    e = np.sqrt(np.maximum(np.convolve((b - b.mean()) ** 2, np.ones(len(a)), 'valid'), 1e-15) * np.sum(a ** 2)) + 1e-12
    i = int(np.argmax(c / e))
    return i, float((c / e)[i])


def fit(x, s, n, r=.06):
    """1 周の長さを、曲の側に合わせる。まず波形どうし、だめなら拍の出だしどうしを比べる。(長さ, 合わせ方)"""
    k = int(r * SR)
    x = x.mean(1)
    if s + n + k + 2 * SR > len(x):
        return n, '1 周のあとに続きが無いので、bpm から決めた長さのまま'
    i, q = match(x[s:s + 2 * SR], x[s + n - k:s + n + k + 2 * SR])
    if q > .6:
        return n - k + i, f'波形が合った (似かた {q:.2f})'
    m = min(16 * SR, len(x) - s - n - k)
    (a, h), (b, _) = attacks(x[s:s + m]), attacks(x[s + n - k:s + n + k + m])
    i, q = match(a[:len(b) - 2 * (k // h)], b)
    if q > .25:
        return n - k + i * h, f'拍の出だしが合った (似かた {q:.2f})'
    return n, f'似た所が無い ({q:.2f}) ので、bpm から決めた長さのまま。小節の数か、頭の時刻を見直す'


def find(x, bpm):
    """(速さ, はじめの 1 拍目の時刻, 拍の揺れ ms, [(似かた, 頭の時刻, 小節の数)])。4 拍子で、速さの変わらない曲だけ"""
    m = x.mean(1)
    e, h = attacks(m)
    dt = h / SR
    g = np.exp(-.5 * (np.arange(-30, 31) / 8) ** 2)
    e = np.convolve(e, g / g.sum(), 'same')
    loud = np.where(np.convolve(np.abs(m[::h]), np.ones(200) / 200, 'same')[:len(e)] > .02 * np.abs(m).max())[0]
    a, b = loud[0], loud[-1]
    # 速さ: 出だしの並びを 1 小節・2 小節… とずらして重ねたとき、いちばんそろう速さ
    v = e[a:b] - e[a:b].mean()
    n = len(v)
    ac = np.fft.irfft(np.abs(np.fft.rfft(v, 2 * n)) ** 2)[:n] / np.arange(n, 0, -1)
    cand = bpm * np.arange(.94, 1.06, .00005)
    p = sum(np.interp(240 / cand / dt * k, np.arange(n), ac) for k in range(1, max(2, min(16, int(.6 * n * dt * bpm / 240))) + 1))
    c = float(cand[int(np.argmax(p))])
    beat, bar = 60 / c, 240 / c
    t = np.arange(len(e)) * dt

    def fold(i, j, w):
        k = int(round(w / dt))
        return np.bincount((t[i:j] % w / w * k).astype(int) % k, e[i:j], k)

    # 揺れ: 4 小節ごとの並びが、全体の並びから何 ms ずれているか
    ref, w4, late = np.fft.rfft(fold(a, b, bar)), int(4 * bar / dt), []
    for i in range(a, b - w4, w4):
        q = np.fft.irfft(ref * np.conj(np.fft.rfft(fold(i, i + w4, bar))), int(round(bar / dt)))
        late.append(int(np.argmax(np.r_[q[-60:], q[:61]])) - 60)
    # 拍の位置と、小節の頭: 音がいちばん多く入り、和音が変わる所
    at = float(np.argmax(np.convolve(np.tile(fold(a, b, beat), 3), np.hanning(21), 'same')[int(round(beat / dt)):int(round(beat / dt)) * 2]) * dt)
    at += beat / 2 * np.ceil((t[a] - .06 - at) / (beat / 2))
    d, N = ss.resample_poly(m, 1, 4), 8192
    fr = np.fft.rfftfreq(N, 4 / SR)
    pc = np.round(12 * np.log2(np.maximum(fr, 1) / 440)).astype(int) % 12
    ok = (fr > 60) & (fr < 2000)
    n8 = int((t[b] - at) / (beat / 2)) - 2
    hit, ch = [], []
    for i in range(n8):
        u = at + i * beat / 2
        hit.append(e[max(0, int(u / dt) - 25):int(u / dt) + 40].max())
        j = int((u + .05 * beat) * SR / 4)
        f = np.abs(np.fft.rfft(np.pad(d[j:j + int(beat * .9 * SR / 4)], (0, N))[:N] * np.hanning(N))) ** .5
        f = np.bincount(pc[ok], f[ok], 12)
        ch.append((f - f.mean()) / (np.linalg.norm(f - f.mean()) + 1e-9))
    ch = np.array(ch)
    turn = np.r_[0, 0, 1 - np.sum(ch[2:] * ch[:-2], 1)]

    def z(v):
        v = np.array([np.mean(v[r::8]) for r in range(8)])
        return (v - v.mean()) / (v.std() + 1e-9)

    r = int(np.argmax(z(hit) + z(turn)))
    out = []
    for L in range(16, 41, 8):
        if 30 <= L * bar <= 60:
            for s in range(r, n8 - L * 8 - 16, 8):
                k = min(64, n8 - s - L * 8)
                out.append((float(np.mean(np.sum(ch[s:s + k] * ch[s + L * 8:s + L * 8 + k], 1))), at + s * beat / 2, L))
    return c, at + r * beat / 2, float(np.std(late)) if late else 0.0, sorted(out, reverse=True)[:5]


def every(folder):
    """suno.json のとおりに、ある物をぜんぶ差し替える"""
    tab = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'suno.json')))
    kinds = ('.wav', '.flac', '.mp3', '.m4a')
    got = {}
    for id, t in tab.items():
        f = next((p for k in kinds if os.path.exists(p := os.path.join(folder, t['file'] + k))), None)
        if f:
            got[id] = f
    print('差し替える:', ' '.join(got) or 'なし', ' / 見あたらない:', ' '.join(k for k in tab if k not in got) or 'なし')
    for id, f in got.items():
        t = tab[id]
        a = [id, '--bpm', str(t['bpm']), '--start', str(t['start']), *(['--sec', str(t['sec'])] if 'sec' in t else ['--bars', str(t['bars'])]), *(['--once'] if t.get('once') else [])]
        subprocess.run([sys.executable, '-I', os.path.abspath(__file__), *a, f], check=True)


def main():
    if len(sys.argv) == 3 and sys.argv[1] == 'all':
        return every(sys.argv[2])
    q = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    q.add_argument('id', choices=pack.TUNES)
    q.add_argument('files', nargs='+')
    q.add_argument('--bpm', type=float, required=True)
    q.add_argument('--find', action='store_true', help='速さと、回せる所を探すだけ')
    q.add_argument('--start', type=float, help='1 拍目の時刻 (秒)')
    q.add_argument('--bars', type=int, help='1 周の小節数 (4 拍子)')
    q.add_argument('--sec', type=float, help='小節のかわりに、長さを秒で')
    q.add_argument('--once', action='store_true', help='くり返さない曲')
    q.add_argument('--exact', action='store_true', help='1 周の長さを、曲に合わせて直さない')
    a = q.parse_args()
    src = {}
    for f in a.files:
        k, _, p = f.rpartition('=')
        y = load(p)
        v = src.setdefault(k or 'base', np.zeros_like(y))
        m = min(len(v), len(y))
        src[k or 'base'] = v[:m] + y[:m]
    assert set(src) <= set(STEMS) and 'base' in src, 'base= lead= hot= の名前で渡す (1 本なら名前なし)'
    m = min(map(len, src.values()))
    tot = sum(x[:m] for x in src.values())
    if a.find:
        c, t, off, loops = find(tot, a.bpm)
        print(f'速さ {c:.3f}、はじめの 1 拍目 {t:.3f} 秒、拍の揺れ {off:.0f} ms' + (' (揺れが大きい。回すとつまずくかもしれない)' if off > 25 else ''))
        for v, s, L in loops:
            print(f'  似かた {v:.2f}  --bpm {c:.3f} --start {s:.3f} --bars {L}   ({L * 240 / c:.1f} 秒)')
        return
    assert a.start is not None and (a.bars or a.sec), '--start と、--bars か --sec がいる (わからなければ --find)'
    s, n = int(round(a.start * SR)), int(round((a.sec or a.bars * 240 / a.bpm) * SR))
    if a.once:
        n = min(n, m - s)
    else:
        if not a.exact:
            n, how = fit(tot, s, n)
            print(f'1 周 {n / SR:.4f} 秒。{how}')
        n = round(n / pack.GRID) * pack.GRID
        assert s + n <= m, f'曲が足りない ({m / SR:.1f} 秒まで)'
    w = min(int(.04 * SR), s)  # 終わりの 40 ms を、頭の手前の音へつなぎ替える
    st = {}
    for k in STEMS:
        if k in src:
            y = src[k][s:s + n].copy()
            if a.once:
                y[:200] *= fade(200)[:, None]
                y[-SR:] *= fade(SR)[::-1, None]
            elif w > 1:
                g = np.sin(np.arange(w) / w * np.pi / 2)[:, None]
                y[-w:] = y[-w:] * np.sqrt(1 - g ** 2) + src[k][s - w:s] * g
            st[k] = y
    for _ in range(3):  # 合計で −17 LUFS、山は −3 dBTP まで。3 本には同じ倍率をかける
        y = sum(st.values())
        g = undb(-17 - lufs(y))
        g = g * limit_gain(y * g, -3.0, circ=not a.once)[:, None]
        st = {k: v * g for k, v in st.items()}
    for k, v in st.items():
        e = np.zeros((pack.PRE, 2))
        f = os.path.join(pack.WAV, 'bgm', f'{a.id}_{k}.wav')
        pack.wav(f, np.concatenate([e, v, e]) if a.once else pack.ring_ext(v, pack.PRE))
        pack.aac(f, os.path.join(pack.OUT, 'bgm', f'{a.id}_{k}.m4a'))
    for k in STEMS:  # 前の曲の、使わなくなった分
        for d, x in ((pack.WAV, 'wav'), (pack.OUT, 'm4a')):
            f = os.path.join(d, 'bgm', f'{a.id}_{k}.{x}')
            if k not in st and os.path.exists(f):
                os.remove(f)
    tab = pack.tunes()
    tab[a.id] = {'bpm': a.bpm, 'len': round(n / SR, 6), 'pre': pack.PRE / SR, 'stems': list(st), 'from': 'swap', **({'once': True} if a.once else {})}
    pack.save_tunes(tab)
    y = sum(st.values())
    print(f'{a.id} {n / SR:.2f} 秒 {lufs(y):.2f} LUFS 山 {db(true_peak(y)):.2f} dBTP {list(st)}')


if __name__ == '__main__':
    main()
