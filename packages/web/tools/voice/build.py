"""採用した録音を仕上げて、2 本の m4a と、位置の表 (json) にする。

  door   入口で要る行だけ (DOOR)。軽いので先に届き、のれんをくぐった瞬間に間に合う
  voice  残り全部

  python build.py          picks.json のとおりに全部を仕上げる
  python build.py hero.go.3,…    その行だけ仕上げ直し、ほかは art/voice の wav をそのまま使ってつなぎ直す

picks.json: 声の名前 → 採用した録音
  take  録音置き場からの場所 (人物/回/番号)
  gap   言葉のあいだの無音を、何秒まで残すか (ふつう 0.12)
  speed 回転数。tempo 早さ (高さは変えない)。書かなければ、その人物の決まり (cast.py)
  cut   [始め, 終わり] 録音のどこを使うか (秒)。書かなければ、声のある所すべて
  mix   大勢の声。[録音, 出だしの遅れ (秒), 音量 (dB), 回転数, 早さ] を重ねる。言葉のある行は、早さを変えて長さをそろえると聞き取れる
"""
import json
import subprocess
import sys
import tempfile
from fractions import Fraction

import numpy as np
import soundfile as sf
from scipy import signal

from cast import CAST, CROWD, LINES, MIX
from gen import HERE, RATE, RAW, RECIPES

WEB = HERE.parents[1]
ART = WEB / 'art/voice'
PICKS = HERE / 'picks.json'
ALL = {**LINES, **CROWD, **MIX}
DOOR = ['okami.welcome', 'okami.enter', 'okami.back.1', 'okami.back.2', 'okami.back.3', 'okami.phone', 'kami.title']
PACKS = {'door': [n for n in ALL if n in DOOR], 'voice': [n for n in ALL if n not in DOOR]}

LOUD = {'叫': -16.0, '張': -17.0, '並': -18.0, '低': -21.0}
CEIL = -2.0  # 山の上限 (dBTP)。AAC にすると少し伸びるので、約束の -1.5 dBFS より下に置く
SPACE = 0.25


def db(v):
    return 20 * np.log10(np.maximum(v, 1e-9))


def envelope(x, ms=5):
    """ms ミリ秒ごとの大きさ (dB)"""
    n = int(RATE * ms / 1000)
    m = len(x) // n
    return db(np.sqrt((x[: m * n].reshape(m, n) ** 2).mean(1))), n


def biquad(b, a, x):
    return signal.lfilter(np.array(b) / a[0], np.array(a) / a[0], x)


def kweight(x):
    """BS.1770 の K 特性 (人の耳の感じ方に合わせた重み)"""
    k = np.tan(np.pi * 1681.974450955533 / RATE)
    q, vh = 0.7071752369554196, 10 ** (3.999843853973347 / 20)
    vb = vh ** 0.4996667741545416
    x = biquad([vh + vb * k / q + k * k, 2 * (k * k - vh), vh - vb * k / q + k * k], [1 + k / q + k * k, 2 * (k * k - 1), 1 - k / q + k * k], x)
    k, q = np.tan(np.pi * 38.13547087602444 / RATE), 0.5003270373238773
    return biquad([1, -2, 1], [1 + k / q + k * k, 2 * (k * k - 1), 1 - k / q + k * k], x) * (1 + k / q + k * k)


def loudness(x):
    """声の出ている所 (いちばん大きい所から 20 dB 以内) の大きさ (LUFS)"""
    e, _ = envelope(np.pad(kweight(np.pad(x, 2205)), (0, 882)), 20)
    p = 10 ** (e / 10)
    return float(-0.691 + 10 * np.log10(p[e > e.max() - 20].mean()))


def true_peak(x):
    return float(db(np.abs(signal.resample_poly(x, 4, 1)).max()))


def limit(x, ceil=CEIL):
    """飛び出す山だけを、2 ミリ秒前から静かに下げる"""
    top = 10 ** (ceil / 20)
    over = np.abs(signal.resample_poly(x, 4, 1)).reshape(-1, 4).max(1)[: len(x)]
    if over.max() <= top:
        return x
    need = np.minimum(1, top / np.maximum(over, 1e-9))
    n = int(0.002 * RATE)
    g = -np.array([w.max() for w in np.lib.stride_tricks.sliding_window_view(np.pad(-need, (n, n), constant_values=-1), 2 * n + 1)])
    # 戻りはゆっくり (60 ミリ秒)
    r, out, c = 1 - np.exp(-1 / (0.06 * RATE)), np.empty_like(g), 1.0
    for i, v in enumerate(g):
        c = v if v < c else c + (v - c) * r
        out[i] = c
    w = np.hanning(2 * n + 3)[1:-1]
    out = np.minimum(np.convolve(np.pad(out, n, mode='edge'), w / w.sum(), 'valid'), 1)
    return x * out


def level(x, target):
    """音量を目当てにそろえる。山をおさえると少し下がるので、くり返して合わせる"""
    g = target - loudness(x)
    for _ in range(4):
        y = limit(x * 10 ** (g / 20))
        g += target - loudness(y)
    return y


LOWCUT = signal.butter(4, 90, 'highpass', fs=RATE, output='sos')


def lowcut(x):
    """90 Hz より下の濁りを切る"""
    return signal.sosfilt(LOWCUT, np.pad(x, (0, 2205)))


def tighten(x, gap):
    """言葉のあいだの無音を gap 秒まで縮める。つなぎ目は 8 ミリ秒で溶かす"""
    e, n = envelope(x)
    still = e < e.max() - 34
    keep, i, at = [], 0, 0
    while i < len(still):
        if not still[i]:
            i += 1
            continue
        j = i
        while j < len(still) and still[j]:
            j += 1
        spare = (j - i) * n - int(gap * RATE)
        if i > 0 and j < len(still) and spare > n:
            # 語尾の余韻を残すため、間の後ろ寄りを切る
            a = i * n + int(gap * RATE * 0.6)
            keep.append((at, a))
            at = a + spare
        i = j
    keep.append((at, len(x)))
    out, f = x[keep[0][0]:keep[0][1]], int(0.008 * RATE)
    for a, b in keep[1:]:
        y = x[max(0, a - f):b].copy()
        r = np.linspace(0, 1, f)
        out = np.concatenate([out[:-f], out[-f:] * (1 - r) + y[:f] * r, y[f:]])
    return out


def trim(x, head=0.012, tail=0.06):
    """声の始まりと終わりへ詰める。頭は 12 ミリ秒、尻は 60 ミリ秒だけ残して、短く消え入らせる"""
    e, n = envelope(x, 2)
    floor = np.percentile(e, 5)
    on = np.nonzero(e > max(e.max() - 40, min(floor + 9, e.max() - 30)))[0]
    a, b = max(0, on[0] * n - int(head * RATE)), (on[-1] + 1) * n + int(tail * RATE)
    y = np.pad(x, (0, max(0, b - len(x))))[a:b].copy()
    f, g = int(0.006 * RATE), int(tail * RATE)
    y[:f] *= np.sin(np.linspace(0, np.pi / 2, f)) ** 2
    y[-g:] *= np.cos(np.linspace(0, np.pi / 2, g)) ** 2
    return y


def load(take):
    """録音置き場から 1 行を読む。take = 人物/回/番号"""
    who, batch, i = take.split('/')
    f = next((RAW / who / batch).glob(f'{i}_*.wav'), None)
    if not f:
        raise SystemExit(f'{take} の録音がない。python gen.py --again {who}/{batch} で作り直す')
    x, r = sf.read(f)
    assert r == RATE, r
    if (RAW / who / batch / 'recipe.json').exists():
        RECIPES.mkdir(exist_ok=True)
        (RECIPES / f'{who}_{batch}.json').write_text((RAW / who / batch / 'recipe.json').read_text())
    return x


def turn(x, speed):
    """回転数を変える。0.9 なら 1 割遅く、高さも響きも 1 割低く"""
    if speed == 1:
        return x
    r = Fraction(1 / speed).limit_denominator(200)
    return signal.resample_poly(x, r.numerator, r.denominator)


def hurry(x, tempo):
    """早口にする。高さは変えない"""
    if tempo == 1:
        return x
    raw = subprocess.run(['ffmpeg', '-loglevel', 'error', '-f', 'f32le', '-ac', '1', '-ar', str(RATE), '-i', '-', '-af', f'atempo={tempo}', '-f', 'f32le', '-'], input=x.astype('<f4').tobytes(), check=True, capture_output=True).stdout
    return np.frombuffer(raw, '<f4').astype(float)


def one(p):
    """ひとりの声"""
    x, who = load(p['take']), CAST.get(p['take'].split('/')[0], {})
    if 'cut' in p:
        x = x[int(p['cut'][0] * RATE):int(p['cut'][1] * RATE)]
    x = lowcut(hurry(turn(x, p.get('speed', who.get('speed', 1))), p.get('tempo', who.get('tempo', 1))))
    return trim(tighten(trim(x), p.get('gap', 0.12)))


def street(x):
    """道ばたの響き。近い壁からの短いはね返りだけを薄く足し、遠さのぶん高い所を少し丸める"""
    r = np.random.default_rng(33)
    ir = np.zeros(int(0.16 * RATE))
    ir[0] = 1
    for t, g in zip(np.sort(r.uniform(0.011, 0.15, 26)), np.linspace(0.09, 0.012, 26)):
        ir[int(t * RATE)] += g * r.choice([-1, 1])
    y = signal.fftconvolve(np.pad(x, (0, len(ir))), ir)[: len(x) + len(ir)]
    return signal.sosfilt(signal.butter(1, 6500, 'lowpass', fs=RATE, output='sos'), y)


def crowd(p):
    """大勢の声。ひとりずつ同じ大きさにそろえてから、出だしと音量をずらして重ねる"""
    parts = [(level(one({'take': t, 'speed': speed, 'tempo': tempo}), -20), at, g) for t, at, g, speed, tempo in p['mix']]
    out = np.zeros(max(int(at * RATE) + len(x) for x, at, _ in parts))
    for x, at, g in parts:
        i = int(at * RATE)
        out[i:i + len(x)] += x * 10 ** (g / 20)
    return trim(street(out), tail=0.05)


def finish(name, p):
    return level(crowd(p) if 'mix' in p else one(p), LOUD[ALL[name]['loud']] + p.get('gain', 0)).astype(np.float32)


def encode(x, out):
    with tempfile.TemporaryDirectory() as d:
        sf.write(f'{d}/a.wav', x, RATE, subtype='PCM_24')
        subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', f'{d}/a.wav', '-ac', '1', '-ar', str(RATE), '-c:a', 'aac_at', '-b:a', '96k', '-movflags', '+faststart', out], check=True)


def decode(f):
    raw = subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', f, '-f', 'f32le', '-ac', '1', '-ar', str(RATE), '-'], check=True, capture_output=True).stdout
    return np.frombuffer(raw, '<f4')


def offset(want, got, at, reach=4096):
    """復号した波形のどこに、その行があるか (ずれ、サンプル数)"""
    a = max(0, at - reach)
    c = signal.fftconvolve(got[a:at + len(want) + reach], want[::-1], 'valid')
    return a + int(np.argmax(c)) - at


def paths(pack):
    """組の (音, 位置の表)"""
    return WEB / f'media/audio/{pack}.m4a', WEB / f'src/audio/{pack}.json'


def join(pack, lines):
    """1 組をつないで AAC にし、復号した波形で位置を確かめて、表に書く"""
    m4a, table = paths(pack)
    gap = np.zeros(int(SPACE * RATE))
    parts, place, at = [gap], {}, len(gap)
    for name, x in lines.items():
        place[name] = at
        parts += [x, gap]
        at += len(x) + len(gap)
    m4a.parent.mkdir(parents=True, exist_ok=True)
    table.parent.mkdir(parents=True, exist_ok=True)
    encode(np.concatenate(parts), m4a)
    got = decode(m4a)
    shift = {n: offset(x, got, place[n]) for n, x in lines.items()}
    index = {n: [round((place[n] + shift[n]) / RATE, 4), round(len(x) / RATE, 4)] for n, x in lines.items()}
    table.write_text('{\n' + ',\n'.join(f'  "{n}": {json.dumps(v)}' for n, v in index.items()) + '\n}\n')
    print(f'{m4a.name} {len(lines)} 行 {len(got) / RATE:.1f} 秒 {m4a.stat().st_size / 1024:.0f} KB  復号後のずれ {min(shift.values())}〜{max(shift.values())} サンプル  山 {db(np.abs(got).max()):.2f} dBFS')


def main():
    picks = json.loads(PICKS.read_text())
    only = sys.argv[1].split(',') if len(sys.argv) > 1 else list(picks)
    ART.mkdir(parents=True, exist_ok=True)
    lost = [n for n in ALL if n not in picks]
    if lost:
        print('まだ選んでいない:', ' '.join(lost))
    lines = {}
    for name in [n for n in ALL if n in picks]:
        f = ART / f'{name}.wav'
        if name in only or not f.exists():
            sf.write(f, finish(name, picks[name]), RATE, subtype='PCM_24')
        lines[name], _ = sf.read(f)
    for pack, names in PACKS.items():
        join(pack, {n: lines[n] for n in names if n in lines})


if __name__ == '__main__':
    main()
