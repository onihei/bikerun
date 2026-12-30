"""続きのコマから、ちらつきを探す。 flicker.py 出力 名前...  (shots/<名前>-NN.png を 1/60 秒おきに撮っておく)
真ん中のコマだけが前後の両方から同じ向きに飛び離れている量 = ちらつき"""
import sys, glob
import numpy as np
from PIL import Image
out, names = sys.argv[1], sys.argv[2:]
tiles = []
for n in names:
    F = [np.asarray(Image.open(f).convert('RGB')).astype(np.float32).mean(2) for f in sorted(glob.glob(f'shots/{n}-*.png'))]
    acc = np.zeros_like(F[0])
    for a, b, c in zip(F, F[1:], F[2:]):
        u, v = b - a, b - c
        acc = np.maximum(acc, np.where(u * v > 0, np.minimum(abs(u), abs(v)), 0))
    print(n, f'{len(F)} コマ', '平均 %.2f' % acc.mean(), '強い画素(>60) %.3f%%' % ((acc > 60).mean() * 100))
    heat = np.clip(acc / 90, 0, 1)
    base = F[len(F) // 2] * 0.35
    im = np.stack([base + heat * 255, base + heat * 120, base], 2).clip(0, 255).astype(np.uint8)
    tiles.append(Image.fromarray(im).resize((390, 844)))
o = Image.new('RGB', (390 * len(tiles), 844))
for i, t in enumerate(tiles): o.paste(t, (390 * i, 0))
o.save(out)
