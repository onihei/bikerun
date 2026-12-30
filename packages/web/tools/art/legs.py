"""こぐ足の絵から、ペダルを切り離す。
  python tools/art/legs.py
rider_legs.png → rider_legs_bare.png (わらじの裏まで。紙の縁を付けなおす) と pedal.png
"""
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage as nd

RAW = Path(__file__).resolve().parents[2] / 'art/raw'
RIM = 13  # 紙の縁の太さ (px)
SOLE, TOP = 1332, 1338  # わらじの裏と、ペダルの上の端
CREAM = np.array([240, 214, 168], np.float32)

a = np.asarray(Image.open(RAW / 'rider_legs.png').convert('RGBA')).astype(np.float32)
H, W = a.shape[:2]
ys = np.arange(H)[:, None]
solid = a[..., 3] > 128
# 紙の縁より内側 = 墨の線から中
inner = nd.distance_transform_edt(solid) > RIM + 1


def rimmed(keep, own):
    """keep = 残す絵。まわりに紙の縁を付ける。own = 元の絵の色をそのまま使う所"""
    out = np.zeros_like(a)
    d = nd.distance_transform_edt(~keep)
    grain = nd.gaussian_filter(np.random.default_rng(7).normal(0, 1, (H, W)), 0.8)[..., None] * 9
    col = np.where((own & solid)[..., None], a[..., :3], CREAM + grain)
    out[..., :3] = np.clip(col, 0, 255)
    out[..., 3] = np.clip(RIM + 1.5 - d, 0, 1) * 255
    return out


foot = inner & (ys <= SOLE)
legs = rimmed(foot, ys <= SOLE)
# わらじの裏にも、墨の線
legs[..., :3] = np.where((foot & (ys > SOLE - 7))[..., None], (24, 30, 47), legs[..., :3])
# 膝より上は、もとの絵のまま
legs = np.where((ys < SOLE - 40)[..., None], a, legs)
Image.fromarray(legs.astype(np.uint8)).save(RAW / 'rider_legs_bare.png')

xs = np.arange(W)[None]
box = inner & (ys >= TOP) & (xs < W // 2)
# 上の左すみに残る、わらじの端を捨てる
box &= xs >= np.where(box)[1].min() + 20
pedal = rimmed(box, (ys >= TOP) & box)
m = pedal[..., 3] > 8
y, x = np.where(m)
c = pedal[y.min() : y.max() + 1, x.min() : x.max() + 1]
Image.fromarray(c.astype(np.uint8)).save(RAW / 'pedal.png')
print('pedal', c.shape[1], c.shape[0], '枠の下', int(np.where(legs[..., 3] > 8)[0].max()))
