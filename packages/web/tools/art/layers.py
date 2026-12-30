"""画面で動かす絵を、部品に切り分ける。pack.py ui のあとに実行する。

  結び … 猫の頭・しっぽ・すすっているそば を、別の紙にする
  題   … 看板の上で寝ている猫と、電話で起きた猫
"""
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from pack import OUT, RAW, bleed, load, order, parts, resize, trim

UI = OUT / 'ui'
SS = 4


def mask(size, pts, blur=0.7):
    m = Image.new('L', (size[0] * SS, size[1] * SS), 0)
    ImageDraw.Draw(m).polygon([(x * SS, y * SS) for x, y in pts], fill=255)
    m = m.resize(size, Image.LANCZOS)
    return np.asarray(m.filter(ImageFilter.GaussianBlur(blur)) if blur else m, dtype=np.float32) / 255


def save(name, a):
    """絵のある所だけに切って、置く場所を % で知らせる"""
    H, W = a.shape[:2]
    ys, xs = np.where(a[..., 3] > 2)
    x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    c = bleed(a[y0:y1, x0:x1].copy())
    f = UI / f'{name}.webp'
    Image.fromarray(np.clip(c, 0, 255).astype(np.uint8)).save(f, quality=86, alpha_quality=92, method=5)
    print(f'{name}: left {x0 / W * 100:.2f}% top {y0 / H * 100:.2f}% width {(x1 - x0) / W * 100:.2f}%  ({x1 - x0}x{y1 - y0}, {f.stat().st_size // 1024} KB)')


# ---- 結び
full = bleed(resize(bleed(trim(load(RAW / 'dawn_fg.png'))), 900)).astype(np.float32)
size = (full.shape[1], full.shape[0])
HEAD = [(912, 484), (894, 485), (888, 478), (876, 467), (866, 469), (854, 467), (850, 456), (850, 412), (858, 408), (867, 407), (874, 395), (879, 385), (881, 360), (887, 335), (896, 317), (912, 310), (929, 317), (946, 331), (960, 347), (990, 350), (1010, 336), (1030, 325), (1048, 324), (1059, 340), (1062, 360), (1060, 400), (1064, 418), (1066, 432), (1066, 446), (1060, 460), (1052, 470), (1040, 478), (1019, 484), (1000, 491), (985, 494.5), (970, 496), (950, 494.5), (930, 490)]
TAIL = [(882, 564), (868, 565), (858, 570), (849, 581), (842, 596), (837, 615), (834, 632), (836, 650), (842, 668), (850, 683), (862, 697), (874, 704), (892, 708), (888, 690), (882, 672), (877, 655), (873, 640), (874, 625), (878, 612), (884, 598), (889, 585), (884, 575)]
head, tail = mask(size, HEAD), mask(size, TAIL)


def soba(a):
    """太い 3 本のうどんを、細い 9 本の蕎麦に描きかえる。箸の先は、麺の手前に残す"""
    k, box = 8, (612, 212, 700, 366)
    w, h = (box[2] - box[0]) * k, (box[3] - box[1]) * k
    im = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    top, bot, n = 226.0, 354.0, 8
    # 口もとで束ね、丼へ向かって少し広がる。1 本ずつ、うねりをずらす
    path = lambda i: [(655 + (i - (n - 1) / 2) * (2.9 + 1.5 * t) + 3.2 * np.sin(t * 5.2 + 0.4) + (0.5 + 1.5 * t) * np.sin(t * 9 + i * 2.1),
                       top + (bot - top + (i * 37 % 5)) * t) for t in np.linspace(0, 1, 60)]
    at = lambda p: [((x - box[0]) * k, (y - box[1]) * k) for x, y in p]
    lines = [at(path(i)) for i in range(n)]
    d.line(lines[0], fill=(44, 42, 60, 255), width=round(6.4 * k), joint='curve')
    d.line(lines[-1], fill=(44, 42, 60, 255), width=round(6.4 * k), joint='curve')
    for i in (0, 7, 2, 5, 4, 1, 6, 3):
        l = lines[i]
        d.line(l, fill=(92, 68, 58, 255), width=round(4.7 * k), joint='curve')
        d.line(l, fill=[(206, 172, 128, 255), (190, 154, 112, 255), (218, 188, 146, 255)][i % 3], width=round(3.3 * k), joint='curve')
        d.line([(x - 5, y) for x, y in l], fill=(236, 212, 172, 255), width=round(0.8 * k), joint='curve')
        # 蕎麦の殻の、黒い点
        for j in range(3 + i % 2, 60, 7): d.ellipse([l[j][0] - 3, l[j][1] - 3, l[j][0] + 3, l[j][1] + 3], fill=(112, 84, 66, 255))
    s = np.asarray(im.resize((w // k, h // k), Image.LANCZOS)).astype(np.float32)
    out = a.copy()
    x0, y0, x1, y1 = box
    # 箸の先と、丼の中の具は、元の絵のまま
    keep = mask(size, [(560, 262), (560, 246), (648, 231), (650, 241), (612, 258)], 0.4)[y0:y1, x0:x1]
    keep = np.maximum(keep, mask(size, [(600, 352), (642, 356), (650, 352), (672, 351), (700, 340), (700, 366), (600, 366)], 0.4)[y0:y1, x0:x1])
    al = (s[..., 3] / 255 * (1 - keep))[..., None]
    out[y0:y1, x0:x1, :3] = out[y0:y1, x0:x1, :3] * (1 - al) + s[..., :3] * al
    return out


full = soba(full)

h = full.copy(); h[..., 3] *= head
save('dawn_head', h)
t = full.copy(); t[..., 3] *= tail
save('dawn_tail', t)

# そば。上下に動かしても継ぎ目が見えないよう、ふちをぼかす
men = np.zeros(size[::-1], np.float32)
men[238:344, 632:679] = 1
men = np.asarray(Image.fromarray((men * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(3)), dtype=np.float32) / 255
m = full.copy(); m[..., 3] *= men
save('dawn_men', m)

b = full.copy()
paper = np.median(full[650:690, 826:834, :3].reshape(-1, 3), axis=0)


def fill(m):
    b[..., :3] = b[..., :3] * (1 - m[..., None]) + paper * m[..., None]


# しっぽを抜いた所は、紙の地の色でふさぐ
fill(mask(size, TAIL, 1.6))
# 頭を抜いた所は、首まわりだけふさぐ。頭がかしいでも、すき間が出ない
neck = head * mask(size, [(890, 458), (1046, 458), (1030, 500), (890, 500)], 1.5)
fill(neck)
b[..., 3] = np.where(neck > 0.5, b[..., 3], b[..., 3] * (1 - mask(size, HEAD, 1.6) ** 0.5))
save('dawn_fg', b)

# ---- 題の猫
names = 'cat_loaf cat_sit cat_worry cat_low cat_panic cat_phew cat_fly cat_cheer'.split()
for n, c in zip(names, order(parts(load(RAW / 'cat_a.png'), 8, 3), 2)):
    if n in ('cat_loaf', 'cat_worry'):
        c = trim(c); c = bleed(resize(bleed(c), 230 if n == 'cat_loaf' else 340))
        Image.fromarray(c.astype(np.uint8)).save(UI / f'{n}.webp', quality=86, alpha_quality=92, method=5)
        print(n, c.shape[1], c.shape[0])
