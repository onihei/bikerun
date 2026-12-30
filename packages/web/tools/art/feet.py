"""立て絵の、地面に着いている幅を測って、src/gfx/feet.json に書く。pack.py のあとに走らせる。

  $PY tools/art/feet.py

1 枚につき [左端, 右端] (絵の幅に対する割合)。折り返しの台と、足もとの影の幅になる。
"""
import json
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
db = json.loads((ROOT / 'src/gfx/atlas.json').read_text())
pages: dict[str, np.ndarray] = {}
out: dict[str, list[float]] = {}
for name, (page, x, y, w, h, wm, hm) in db['sprites'].items():
    if page not in pages:
        f = ROOT / f'media/art/{page}.webp'
        if not f.exists():
            continue
        pages[page] = np.asarray(Image.open(f).convert('RGBA'))[..., 3]
    a = pages[page][y : y + h, x : x + w] > 127
    rows = np.flatnonzero(a.any(1))
    if not len(rows):
        continue
    bottom = rows[-1]
    # 足もとの 8 cm ぶん。遠近をつけて描いた箱でも、手前の辺が入る
    band = max(4, round(0.08 / hm * h))
    cols = np.flatnonzero(a[max(0, bottom - band) : bottom + 1].any(0))
    out[name] = [round(float(cols[0]) / w, 3), round(float(cols[-1] + 1) / w, 3)]
(ROOT / 'src/gfx/feet.json').write_text('{\n' + ',\n'.join(f'  {json.dumps(k)}: {json.dumps(v)}' for k, v in sorted(out.items())) + '\n}\n')
print(len(out), '枚')
