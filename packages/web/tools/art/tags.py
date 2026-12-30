"""追加の枚数の札。 art/raw/tags.png (6 枚、左から 1〜6)"""
import sys
from PIL import Image, ImageDraw, ImageFont
F = ImageFont.truetype(sys.argv[1], 210); S = 3
im = Image.new('RGBA', (6 * 460, 460), (0, 0, 0, 0))
for i in range(6):
    n = i + 1; big = n > 3
    t = Image.new('RGBA', (460 * S // 2, 460 * S // 2), (0, 0, 0, 0)); d = ImageDraw.Draw(t); c = t.width / 2; R = c - 14
    d.ellipse((c - R, c - R, c + R, c + R), fill=(246, 234, 206, 255))
    r = R - 20; d.ellipse((c - r, c - r, c + r, c + r), fill=(29, 34, 55, 255)); r -= 14
    col = (232, 172, 44) if big else (216, 62, 42); d.ellipse((c - r, c - r, c + r, c + r), fill=(*col, 255))
    dot = tuple(max(0, v - 34) for v in col)
    for y in range(int(c), int(c + r), 15):
        for x in range(int(c - r), int(c + r), 15):
            q = 1 + 5 * (y - c) / r
            if (x - c) ** 2 + (y - c) ** 2 < (r - 9) ** 2: d.ellipse((x - q + (y // 15 % 2) * 7, y - q, x + q + (y // 15 % 2) * 7, y + q), fill=(*dot, 255))
    s = f'+{n}'; b = d.textbbox((0, 0), s, font=F, stroke_width=0); pos = (c - (b[0] + b[2]) / 2, c - (b[1] + b[3]) / 2)
    d.text((pos[0] + 7, pos[1] + 8), s, font=F, fill=(29, 34, 55, 255), stroke_width=12, stroke_fill=(29, 34, 55, 255))
    d.text(pos, s, font=F, fill=(250, 240, 216, 255), stroke_width=12, stroke_fill=(29, 34, 55, 255))
    d.text(pos, s, font=F, fill=(250, 240, 216, 255))
    im.paste(t.resize((460, 460), Image.LANCZOS), (i * 460, 0))
im.save('art/raw/tags.png'); print(im.size)
