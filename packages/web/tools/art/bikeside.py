"""自転車の影の型。横から見た出前用の自転車を、線で引く。
  python tools/art/bikeside.py
画面には、うしろ姿の絵しか出ない。道に落ちる影だけを、この形にする → art/raw/bike_side.png
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

RAW = Path(__file__).resolve().parents[2] / 'art/raw'
PPM, SS = 400, 4  # 1 m の px と、なめらかにするための倍率
X0, X1, Y1 = -0.42, 1.5, 1.14  # 後輪の軸が x = 0、前が +、地面が y = 0
BASE, R = 1.08, 0.335  # 前輪までの遠さと、車輪の半径 (src/gfx/rider.ts の WHEELBASE)

k = PPM * SS
im = Image.new('L', (round((X1 - X0) * k), round(Y1 * k)), 0)
d = ImageDraw.Draw(im)
P = lambda x, y: ((x - X0) * k, (Y1 - y) * k)


def line(w, *pts, v=255):
    d.line([P(*p) for p in pts], fill=v, width=round(w * k), joint='curve')
    for p in pts:
        dot(*p, w / 2, v)


def dot(x, y, r, v=255):
    a, b = P(x, y)
    d.ellipse((a - r * k, b - r * k, a + r * k, b + r * k), fill=v)


def ring(x, y, r, w, a0=0, a1=360):
    """a0〜a1 = 前の水平から、上へ回る角度"""
    a, b = P(x, y)
    d.arc((a - r * k, b - r * k, a + r * k, b + r * k), -a1, -a0, fill=255, width=round(w * k))


for x in (0, BASE):
    dot(x, R, R - 0.02, 70)  # 回っているスポークは、うっすらと
    ring(x, R, R, 0.05)
    dot(x, R, 0.045)
ring(0, R, R + 0.045, 0.028, 8, 172)
ring(BASE, R, R + 0.045, 0.028, 22, 158)
BB, SEAT, HEAD = (0.42, 0.3), (0.26, 0.8), (0.9, 0.68)
d.polygon([P(0.0, 0.4), P(0.44, 0.41), P(0.52, 0.3), P(0.44, 0.19), P(0.0, 0.27)], fill=255)  # 鎖の覆い
line(0.036, BB, SEAT)
line(0.036, SEAT, (0.87, 0.8))
line(0.03, (0.29, 0.7), HEAD)
line(0.04, BB, HEAD)
line(0.024, SEAT, (0, R))
line(0.045, (0.86, 0.9), HEAD)
line(0.032, HEAD, (1.0, 0.5), (BASE, R))
line(0.03, (0.22, 0.78), (-0.34, 0.78))  # 荷台
line(0.018, (-0.28, 0.78), (0, R))
line(0.026, SEAT, (0.24, 0.93))
d.polygon([P(0.08, 1.0), P(0.12, 0.9), P(0.3, 0.92), P(0.44, 0.97), P(0.43, 1.0), P(0.25, 1.0)], fill=255)
line(0.03, (0.86, 0.9), (0.85, 1.06), (0.76, 1.1), (0.62, 1.08))
line(0.045, (0.7, 1.09), (0.6, 1.08))
line(0.024, (0.87, 0.88), (0.98, 0.9))
dot(0.98, 0.9, 0.055)

a = np.asarray(im.resize((im.width // SS, im.height // SS), Image.LANCZOS))
out = np.zeros((*a.shape, 4), np.uint8)
out[..., :3] = (30, 32, 48)
out[..., 3] = a
Image.fromarray(out).save(RAW / 'bike_side.png')
ys, xs = np.where(a > 8)
print('bike_side', out.shape[1::-1], 'x', round(xs.min() / PPM + X0, 3), '〜', round(xs.max() / PPM + X0, 3), 'y 〜', round(Y1 - ys.min() / PPM, 3))
