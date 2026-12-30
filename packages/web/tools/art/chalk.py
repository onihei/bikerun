"""道に描いた、山吹の輪。くれる人のそばの、寄る所 (はじめての人にだけ見せる)。案内の矢印と同じ、山吹に紺のふち"""
import numpy as np
from PIL import Image
from scipy import ndimage as nd
N = 640; rng = np.random.default_rng(7)
y, x = np.mgrid[0:N, 0:N].astype(np.float32); c = N / 2
r = np.hypot(x - c, y - c); a = np.arctan2(y - c, x - c)
def noise(s):
    n = nd.gaussian_filter(rng.standard_normal((N, N)), s); return (n - n.mean()) / n.std()
wob = 5 * np.sin(2 * a + 0.4) + 4 * np.sin(3 * a + 1.1)
def band(R, w):
    """半径 R、太さ w の輪。手で描いたので、すこし狂う"""
    return np.clip((w / 2 * (1 + 0.1 * np.sin(5 * a + 0.4)) - np.abs(r - R - wob)) / 1.6 + 0.5, 0, 1)
out = np.zeros((N, N, 4), np.float32)
def paint(m, rgb):
    k = m[..., None]; al = out[..., 3:]; na = k + al * (1 - k)
    out[..., :3] = np.where(na > 0, (np.array(rgb, np.float32) * k + out[..., :3] * al * (1 - k)) / np.maximum(na, 1e-6), 0); out[..., 3:] = na
GOLD, INK, PAPER = (240, 178, 40), (29, 34, 55), (255, 247, 222)
# 中は、斜めの線で、うすく
hatch = np.clip(np.sin((x + y) / 8.5) * 2.2 + 0.2, 0, 1) * np.clip((216 - r) / 4, 0, 1)
paint(hatch * 0.62, GOLD)
paint(band(258, 92), PAPER); paint(band(258, 72), INK); paint(band(258, 52), GOLD)
# 刷りの網点
dots = np.clip((3.1 - np.hypot((x + (y // 14 % 2) * 7) % 14 - 7, y % 14 - 7)) + 0.5, 0, 1) * band(250, 34)
paint(dots * 0.55, (214, 138, 22))
g = np.clip(noise(1.2) * 0.6 + noise(4) * 0.5 - 0.9, 0, 1.4)
out[..., 3] *= np.clip(1 - 0.5 * g, 0, 1)
out[..., 3] = np.clip(out[..., 3], 0, 1) * 255
Image.fromarray(np.clip(out, 0, 255).astype(np.uint8)).save('art/raw/chalk_ring.png'); print('chalk_ring', out.shape)
