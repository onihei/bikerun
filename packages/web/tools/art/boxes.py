"""せいろの箱の展開図。横 = 種類 (黒・朱・竹・丼の盆・盆・紋)、縦 = 側面 72 / 上 256 / 裏 184
環境変数 BRAND_FONT = 焼き印の書体 (Dela Gothic One の ttf)"""
import os
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage as nd
RAW = Path('art/raw'); W, SH, TH, BH = 384, 72, 256, 184
INK = (29, 34, 55)

def strips():
    a = Image.open(RAW / 'seiro2.png').convert('RGBA'); m = np.asarray(a)[..., 3] > 128
    lab, n = nd.label(m); out = []
    for s in nd.find_objects(lab):
        if (s[0].stop - s[0].start) * (s[1].stop - s[1].start) > 60000: out.append(s)
    out.sort(key=lambda s: s[0].start)
    r = []
    for s in out:
        y0, y1, x0, x1 = s[0].start + 5, s[0].stop - 5, s[1].start + 5, s[1].stop - 5
        # 角の丸みを避けて、紙の縁は細く残す
        r.append(a.crop((x0, y0, x1, y1)).convert('RGB').resize((W, SH), Image.LANCZOS))
    return r

def bowls():
    """丼の盆の側面。面は 0.52 × 0.2 m なのに、絵は 384 × 72 px。縦横の縮尺が違うので、先に m で決めてから px に直す"""
    PX, PY = W / 0.52, SH / 0.2
    K = 4  # 大きく描いて縮める
    im = Image.new('RGBA', (W * K, SH * K), (88, 36, 34, 255)); d = ImageDraw.Draw(im)
    b = Image.open(RAW / 'wreck.png').convert('RGBA')
    m = np.asarray(b)[..., 3] > 128; lab, n = nd.label(m)
    obs = [s for s in nd.find_objects(lab) if (s[1].stop - s[1].start) > 200]
    obs.sort(key=lambda s: (s[0].start // 400, s[1].start)); s = obs[0]
    c = b.crop((s[1].start, s[0].start, s[1].stop, s[0].stop))
    # 奥の壁。上から光が落ちる
    for y in range(SH * K):
        t = y / (SH * K); d.line([(0, y), (W * K, y)], fill=(int(70 + 46 * t), int(28 + 16 * t), int(30 + 10 * t), 255))
    foot = 0.026
    for i in range(2):
        cx = W * (i + 0.5) / 2
        h = 0.122; w = h * c.width / c.height
        g = c.resize((round(w * PX * K), round(h * PY * K)), Image.LANCZOS)
        y1 = round((0.2 - foot + 0.004) * PY * K)
        im.alpha_composite(g, (round(cx * K - g.width / 2), y1 - g.height))
        # 朱の蓋。丼の口より少し広く、つまみが付く
        lw, lh = w * PX * 1.04 * K, 0.05 * PY * K; ly = y1 - g.height + 0.036 * PY * K
        box = [cx * K - lw / 2, ly - lh, cx * K + lw / 2, ly + lh]
        d.pieslice([box[0] - 6, box[1] - 6, box[2] + 6, box[3] + 6], 180, 360, fill=(246, 226, 188, 255))
        d.pieslice(box, 180, 360, fill=INK + (255,)); d.pieslice([box[0] + 9, box[1] + 7, box[2] - 9, box[3] - 7], 180, 360, fill=(206, 58, 42, 255))
        d.arc([box[0] + lw * 0.12, box[1] + lh * 0.34, box[2] - lw * 0.3, box[3]], 196, 262, fill=(248, 176, 140, 255), width=8)
        k = lw * 0.13; d.rounded_rectangle([cx * K - k, ly - lh - 0.012 * PY * K, cx * K + k, ly - lh + 5], 6, fill=(206, 58, 42, 255), outline=INK + (255,), width=6)
        d.rectangle([box[0], ly - 5, box[2], ly + 5], fill=INK + (255,))
    # 盆の縁と、四隅の柱
    d.rectangle([0, (0.2 - foot) * PY * K, W * K, SH * K], fill=(196, 56, 42, 255)); d.line([(0, (0.2 - foot) * PY * K), (W * K, (0.2 - foot) * PY * K)], fill=INK + (255,), width=8)
    for x in (0, W * K - 40): d.rectangle([x, 0, x + 40, SH * K], fill=(196, 56, 42, 255), outline=INK + (255,), width=8)
    d.rectangle([0, 0, W * K - 1, 14], fill=INK + (255,)); d.rectangle([0, SH * K - 12, W * K - 1, SH * K - 1], fill=INK + (255,))
    return im.convert('RGB').resize((W, SH), Image.LANCZOS)

def back(base, i):
    """裏。板目に、焼き印の屋号。崩れて飛び散ったときに見える"""
    K = 2; u = Image.new('RGB', (W * K, BH * K), base); q = ImageDraw.Draw(u); rng = np.random.default_rng(i + 5)
    lo = tuple(max(0, c - 26) for c in base); hi = tuple(min(255, c + 20) for c in base)
    for k in range(4):
        y0 = BH * K * k / 4
        for j in range(9):
            y = y0 + (j + 0.5) * BH * K / 36 + rng.normal(0, 2); a = rng.uniform(2, 7); f = rng.uniform(0.004, 0.011); ph = rng.uniform(0, 6)
            q.line([(x, y + a * np.sin(x * f + ph)) for x in range(0, W * K + 8, 8)], fill=lo if j % 3 else hi, width=2)
        if k: q.line([(0, y0), (W * K, y0)], fill=INK, width=4)
    brand = tuple(max(0, c - 74) for c in base) if sum(base) > 330 else (226, 196, 140)
    f = ImageFont.truetype(os.environ['BRAND_FONT'], 74)
    cx, cy = W * K / 2, BH * K / 2
    q.rounded_rectangle([cx - 190, cy - 66, cx + 190, cy + 66], 20, fill=base, outline=brand, width=8)
    q.text((cx, cy + 2), 'ぺろり庵', font=f, fill=brand, anchor='mm')
    q.rectangle([0, 0, W * K - 1, BH * K - 1], outline=(240, 226, 196), width=7); q.rectangle([9, 9, W * K - 10, BH * K - 10], outline=INK, width=10)
    return u.resize((W, BH), Image.LANCZOS)

top = Image.open(RAW / 'seiro_top.png').convert('RGB').resize((W, TH), Image.LANCZOS)
black, red, bamboo, crest = strips()
tray = Image.new('RGB', (W, SH), (52, 30, 34)); d = ImageDraw.Draw(tray); d.rectangle((0, 0, W, 16), fill=(206, 62, 44)); d.rectangle((0, SH - 12, W, SH), fill=INK); d.rectangle((0, 0, W - 1, SH - 1), outline=(240, 226, 196), width=4)
KINDS = [(black, top, (84, 62, 56)), (red, top, (190, 56, 42)), (bamboo, top, (206, 166, 96)), (bowls(), None, (150, 60, 44)), (tray, None, (60, 32, 34)), (crest, top, (84, 62, 56))]
out = Image.new('RGB', (W * len(KINDS), SH + TH + BH))
for i, (side, t, base) in enumerate(KINDS):
    x = i * W; out.paste(side, (x, 0))
    if t is None:
        t = Image.new('RGB', (W, TH), (214, 74, 52) if i == 4 else (238, 224, 194)); q = ImageDraw.Draw(t); q.rectangle((0, 0, W - 1, TH - 1), outline=INK, width=8)
        if i == 3:
            # 真上から見た、朱の蓋が 4 つ
            q.rectangle((8, 8, W - 9, TH - 9), fill=(120, 48, 40))
            for a in range(2):
                for c in range(2):
                    ex, ey = 100 + a * 184, 68 + c * 120
                    for rr, col in ((78, INK), (72, (206, 58, 42)), (60, (178, 44, 34)), (55, (214, 70, 50)), (22, INK), (17, (206, 58, 42))): q.ellipse((ex - rr, ey - rr * 0.68, ex + rr, ey + rr * 0.68), fill=col)
                    q.arc((ex - 64, ey - 44, ex + 64, ey + 44), 200, 262, fill=(250, 184, 150), width=5)
    out.paste(t, (x, SH))
    out.paste(back(base, i), (x, SH + TH))
out.save(os.environ.get('ART_TRY', 'media/art') + '/boxes.webp', quality=78, method=6); print(out.size)
