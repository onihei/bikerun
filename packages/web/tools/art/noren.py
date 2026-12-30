"""のれんを、4 枚の布に切り分ける。無地の布と、横長の画面で使う縁のない布も作る"""
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage as nd
im = Image.open('art/raw/noren.png').convert('RGBA'); a = np.asarray(im).astype(np.float32); m = a[..., 3] > 128
H, W = m.shape; ys = np.where(m.any(1))[0]; print('高さ', ys[0], ys[-1])
row = m[H // 2]; run = []; x = 0
while x < W:
    if row[x]:
        e = x
        while e < W and row[e]: e += 1
        run.append((x, e)); x = e
    x += 1
print('布', run)
OUT = Path('media/art/ui')
# 竿は、布の留め具の下まで
wid = m.sum(1); top = ys[0]
pole_end = next(y for y in range(top + 40, H) if all(m[y, (r[0] + r[1]) // 2] for r in run) and m[y, run[0][0]:run[-1][1]].mean() > 0.93)
print('竿の下端', pole_end)
def save(img, name, h, q=84):
    k = h / img.height; img = img.resize((max(1, round(img.width * k)), h), Image.LANCZOS); img.save(OUT / f'{name}.webp', quality=q, alpha_quality=90, method=5); print(name, img.size, (OUT / f'{name}.webp').stat().st_size // 1024, 'KB')
bot = ys[-1] + 1
for i, (x0, x1) in enumerate(run):
    save(im.crop((x0 - 2, pole_end - 4, x1 + 2, bot)), f'noren{i + 1}', 1200)


def plain(a):
    """字のある所 (y0〜y1) を、下の布で埋める。留め具と縫い目は残し、境はぼかす"""
    a = a.copy(); y0, y1, f = 92, 486, 22; n = y1 - y0
    src = a[508:508 + n][::-1].copy()
    low = np.stack([np.convolve(np.pad(src[..., c].mean(1), 40, 'edge'), np.ones(81) / 81, 'valid') for c in range(3)], 1)
    top, end = (a[r, 14:-14, :3].mean((0, 1)) for r in (slice(70, 88), slice(488, 508)))
    src[..., :3] += (top + (end - top) * np.linspace(0, 1, n)[:, None] - low)[:, None]
    w = np.minimum(1, np.minimum(np.arange(n), np.arange(n)[::-1]) / f)[:, None, None]
    a[y0:y1] = a[y0:y1] * (1 - w) + src * w
    return a


def smaller(a, k, cut):
    """字だけを k 倍に縮めて、布の真ん中へ。縁を cut (左, 右) だけ落とすと、字が端に掛かるので"""
    y0, y1 = 92, 486
    base = plain(a); lum = lambda c: c[..., :3] @ np.array([0.3, 0.55, 0.15])
    low, high = np.median(lum(base)[y0:y1]), np.percentile(lum(a)[y0:y1], 99)
    m = np.clip((lum(a) - low - 0.25 * (high - low)) / (0.5 * (high - low)), 0, 1)[y0:y1]
    # 紙の縁は、字ではない。縁は細長いので、幅の狭いかたまりを捨てる
    lab, n = nd.label(m > 0.05)
    for i, (sy, sx) in enumerate(nd.find_objects(lab)):
        if sx.stop - sx.start < 24: m[lab == i + 1] = 0
    lay = np.dstack([a[y0:y1, :, :3], m * 255]); lay[..., :3] = np.where(m[..., None] > 0.5, lay[..., :3], np.median(a[y0:y1][m > 0.9][:, :3], 0))
    xs = np.where(m.max(0) > 0.5)[0]; w, h = lay.shape[1], lay.shape[0]
    im = Image.fromarray(lay.astype(np.uint8)).resize((round(w * k), round(h * k)), Image.LANCZOS)
    mid = (cut[0] + a.shape[1] - cut[1]) / 2; dx = round(mid - (xs[0] + xs[-1]) / 2 * k); dy = y0 + round(h * (1 - k) / 2)
    out = Image.fromarray(np.clip(base, 0, 255).astype(np.uint8)); alpha = out.getchannel('A')
    out.alpha_composite(im, (max(0, dx), dy), (max(0, -dx), 0)); out.putalpha(alpha)
    return np.asarray(out).astype(np.float32)[:, cut[0]:a.shape[1] - cut[1]]


def load(n): return np.asarray(Image.open(OUT / f'{n}.webp').convert('RGBA')).astype(np.float32)
def put(a, n): save(Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)), n, 1200)
put(plain(load('noren3')), 'noren0')
# 横長の画面では、両はしの紙の縁を落として、となりの無地の布と続ける
put(smaller(load('noren1'), 0.9, (17, 0)), 'noren1w'); put(smaller(load('noren4'), 0.88, (0, 19)), 'noren4w')
