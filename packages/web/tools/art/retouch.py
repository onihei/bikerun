"""生成した絵の、まちがいを直す (art/raw → art/raw)。
  far_snow2 … 雪の夜なのに山の形に切り抜かれていた、月と星空を抜く
  client_d1c / client_d2c / b_depart2 … 時計の針。新聞社の締め切りの十分前、10 時 50 分にそろえる
  obst_b2 / bust_b … タクシーの鼻先の紋。実在の会社の印に似ていたので、無地の皿に赤い丸だけにする
"""
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd

RAW = Path(__file__).resolve().parents[2] / 'art/raw'


def snow():
    im = Image.open(RAW / 'far_snow.png').convert('RGBA')
    a = np.asarray(im).astype(np.float32).copy()
    navy = (a[..., 2] - a[..., 0] > 38) & (a[..., :3].sum(-1) < 330)
    top = np.where(a[..., 3] > 90, 1, 0).argmax(0)
    line = {}
    for x in range(172, 713):
        y = top[x]
        # 上の縁 (生成りの帯) を過ぎて、紺の空に入る
        while y < 330 and not navy[y, x]: y += 1
        last = y
        while y < 330:
            moon = (x - 442) ** 2 + (y - 223) ** 2 < 30 ** 2
            if navy[y, x] or moon: last = y
            elif y - last > 7: break
            y += 1
        line[x] = last + 1
    xs = np.array(sorted(line)); raw = np.array([line[x] for x in xs])
    # 星や月のふちで止まった列は、まわりの高さに合わせる
    mid = nd.median_filter(raw, 41); ys = np.where(np.abs(raw - mid) > 9, mid, raw); ys = nd.median_filter(ys, 5)
    cream = np.median(a[(a[..., :3].sum(-1) > 640) & (a[..., 3] > 200)][:, :3], 0)
    for x, y in zip(xs, ys):
        # 右の山の裾。空を抜いた所へ、そのままの傾きで下ろす
        foot = 217 + (713 - x) * 0.78
        if x > 684 and foot < y:
            t = int(foot)
            a[t:y, x] = a[t:y, x + 42]
            a[t:min(y, t + 9), x, :3] = cream
            a[t:y, x, 3] = 255
            y = t
        a[:y, x, 3] = 0
    Image.fromarray(a.astype(np.uint8)).save(RAW / 'far_snow2.png')
    print('far_snow2', int(ys.min()), int(ys.max()))


def clock(src, out, cx, cy, old, hour, minute, w, tip, ticks=()):
    """old = いまの針 [(角度の範囲, 長さ)…]。針だけを消して、10:50 に描きなおす"""
    r = max(l for _, _, l in old)
    im = Image.open(RAW / src).convert('RGBA')
    a = np.asarray(im).astype(np.float32).copy()
    yy, xx = np.mgrid[:a.shape[0], :a.shape[1]]
    d = np.hypot(xx - cx, yy - cy)
    face = (d < r) & (a[..., :3].sum(-1) > 560)
    base = np.median(a[face][:, :3], 0)
    ink = np.percentile(a[(d < r) & (a[..., :3].sum(-1) < 260)][:, :3], 40, axis=0)
    ang = np.degrees(np.arctan2(xx - cx, cy - yy)) % 360
    zone = d < 13
    for lo, hi, l in old: zone |= (ang > lo) & (ang < hi) & (d < l)
    dark = nd.binary_dilation(zone & (a[..., :3].sum(-1) < base.sum() - 45), iterations=2) & nd.binary_dilation(zone, iterations=1)
    grain = nd.gaussian_filter(np.random.default_rng(3).normal(0, 1, a.shape[:2]), 0.8) * 9
    for i in range(3): a[..., i][dark] = np.clip(base[i] + grain[dark], 0, 255)
    K = 6; R = int(r + 14); n = R * 2 * K
    m = Image.new('L', (n, n), 0); g = ImageDraw.Draw(m); c = n / 2
    def hand(deg, length, wide):
        t = np.radians(deg); ux, uy = np.sin(t), -np.cos(t); px, py = -uy, ux
        L = length * K; W = wide * K
        P = [(-6 * K, 0.30 * W), (0, 0.42 * W), (L * 0.72, 0.5 * W), (L, 0), (L * 0.72, -0.5 * W), (0, -0.42 * W), (-6 * K, -0.30 * W)]
        g.polygon([(c + ux * u + px * v, c + uy * u + py * v) for u, v in P], fill=255)
    hand(300, minute, w); hand(325, hour, w * 1.35)
    for tick in ticks:
        # 針といっしょに消えた目盛りを、打ちなおす
        t = np.radians(tick[0]); u = np.array([np.sin(t), -np.cos(t)]); v = np.array([-u[1], u[0]]) * tick[3] / 2
        g.polygon([tuple(c + K * q) for q in (u * tick[1] + v, u * tick[2] + v, u * tick[2] - v, u * tick[1] - v)], fill=255)
    g.ellipse([c - tip * K, c - tip * K, c + tip * K, c + tip * K], fill=255)
    m = np.asarray(m.resize((R * 2, R * 2), Image.LANCZOS)).astype(np.float32) / 255
    x0, y0 = int(round(cx)) - R, int(round(cy)) - R
    s = a[y0:y0 + R * 2, x0:x0 + R * 2]
    s[..., :3] = s[..., :3] * (1 - m[..., None]) + ink * m[..., None]
    q = Image.new('L', (R * 2, R * 2), 0); ImageDraw.Draw(q).ellipse([R - 2.2, R - 2.2, R + 2.2, R + 2.2], fill=255)
    q = np.asarray(q).astype(np.float32)[..., None] / 255
    s[..., :3] = s[..., :3] * (1 - q) + np.array([205, 120, 66]) * q
    Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).save(RAW / out)
    print(out, 'base', base.round(), 'ink', ink.round())


def emblem(src, out, cx, cy, r):
    im = Image.open(RAW / src).convert('RGBA')
    a = np.asarray(im).astype(np.float32).copy()
    yy, xx = np.mgrid[:a.shape[0], :a.shape[1]]
    d = np.hypot(xx - cx, yy - cy)
    # 皿の地の色は、紋の上の、点描の所から取る
    sky = (d < r * 0.95) & (yy < cy - r * 0.35)
    base = np.median(a[sky][:, :3], 0)
    dots = ((xx * 0.7 + yy * 0.7) % 4.2 < 1.7) & ((xx * 0.7 - yy * 0.7) % 4.2 < 1.7)
    plate = base + np.where(dots, -34, 9)[..., None]
    m = np.clip(r - d, 0, 1)[..., None]
    a[..., :3] = a[..., :3] * (1 - m) + np.clip(plate, 0, 255) * m
    for rad, ink in ((r * 0.52, (33, 40, 66)), (r * 0.36, (214, 66, 44))):
        m = np.clip(rad - d + 0.5, 0, 1)[..., None]
        a[..., :3] = a[..., :3] * (1 - m) + np.array(ink) * m
    Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).save(RAW / out)
    print(out, 'base', base.round())


if __name__ == '__main__':
    emblem('obst_b.png', 'obst_b2.png', 1275, 645, 17.5)
    emblem('bust_b_a.png', 'bust_b.png', 1265, 659.3, 17.5)
    snow()
    clock('client_d1.png', 'client_d1c.png', 1305.7, 257.5, [(106, 134, 67), (138, 172, 62)], 41, 60, 6.4, 6)
    clock('client_d2.png', 'client_d2c.png', 1306.4, 256.5, [(106, 134, 67), (138, 172, 62)], 41, 60, 6.4, 6)
    clock('b_depart.png', 'b_depart2.png', 512, 250, [(280, 330, 44), (26, 84, 61)], 29, 41, 5.4, 5, ticks=[(30, 46, 59, 5), (60, 46, 59, 5)])
