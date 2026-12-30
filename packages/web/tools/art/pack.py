"""切り抜き絵 (art/raw/*.png) を余白で切り分け、縁を整え、1 枚の大きな絵に詰める。
  python tools/art/pack.py [ページ名...]
出力: media/art/<ページ>.webp と src/gfx/atlas.json
"""
from concurrent.futures import ProcessPoolExecutor
import json, os, sys
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage as nd
from sprites import LAMPS, PAGES, TILES, UI, UI_BACKS, UI_SHEETS

ROOT = Path(__file__).resolve().parents[2]
RAW, OUT, META = ROOT / 'art/raw', ROOT / 'media/art', ROOT / 'src/gfx/atlas.json'
if os.environ.get('ART_TRY'):
    # 試し刷り。ゲームの絵には触らない
    OUT = Path(os.environ['ART_TRY']); META = OUT / 'atlas.json'
PAD = 8


def load(p):
    a = np.asarray(Image.open(p).convert('RGBA')).astype(np.float32)
    # 生成された透明部分に残る、うすいもやを消す
    a[..., 3] = np.clip((a[..., 3] - 56) / (206 - 56), 0, 1) * 255
    return a


def parts(a, want, gap):
    """つながった島ごとに切り分け、左上から並べる"""
    m = a[..., 3] > 90
    g = nd.binary_dilation(m, iterations=gap) if gap else m
    lab, n = nd.label(g)
    if n == 0: return []
    size = nd.sum(m, lab, range(1, n + 1))
    box = nd.find_objects(lab)
    keep = sorted(range(n), key=lambda i: -size[i])[:want]
    out = []
    for i in keep:
        y, x = box[i]
        c = a[y, x].copy()
        c[..., 3] *= (lab[y, x] == i + 1)
        out.append((x.start, y.start, c))
    return out


def order(ps, rows):
    if rows <= 1: return [p[2] for p in sorted(ps, key=lambda p: p[0])]
    ps = sorted(ps, key=lambda p: p[1] + p[2].shape[0] / 2)
    k = len(ps) // rows
    r = []
    for i in range(rows): r += [p[2] for p in sorted(ps[i * k:(i + 1) * k], key=lambda p: p[0])]
    return r


def trim(c):
    ys, xs = np.where(c[..., 3] > 60)
    return c[ys.min():ys.max() + 1, xs.min():xs.max() + 1]


def bleed(c):
    """透明な所の色を、いちばん近い絵の色で埋める (縁が黒ずまない)"""
    m = c[..., 3] > 170
    if m.all() or not m.any(): return c
    idx = nd.distance_transform_edt(~m, return_distances=False, return_indices=True)
    c[..., :3] = c[..., :3][tuple(idx)]
    return c


def resize(c, h):
    k = h / c.shape[0]
    w = max(4, round(c.shape[1] * k))
    pre = c.copy(); pre[..., :3] *= pre[..., 3:] / 255
    im = np.stack([np.asarray(Image.fromarray(pre[..., i]).resize((w, round(h)), Image.LANCZOS if k < 1 else Image.BICUBIC)) for i in range(4)], -1)
    al = np.clip(im[..., 3:], 1, 255)
    im[..., :3] = np.where(im[..., 3:] > 1, im[..., :3] / al * 255, 0)
    return np.clip(im, 0, 255)


def lamps(name, c):
    """灯りの丸の中の、白い照りやうすい黄を、黄色いインクに刷り直す。墨の線と網点は、そのまま"""
    H, W = c.shape[:2]
    y, x = np.mgrid[0:H, 0:W]
    for cx, cy, rx, ry, *box in LAMPS.get(name, ()):
        u, v = np.abs((x + .5) / W - cx) / rx, np.abs((y + .5) / H - cy) / ry
        d = np.maximum(u, v) if box else np.hypot(u, v)
        lo = np.minimum(c[..., 0], c[..., 1]) / 255
        # 明るい所ほど、しっかり。ふちは、ぼかしてつなぐ
        k = np.clip((1 - d) / .08, 0, 1) * np.clip((lo - .52) / .16, 0, 1)
        blue = np.minimum(c[..., 2], np.maximum(0, lo - .54) * 255)
        c[..., 2] += (blue - c[..., 2]) * k
        for i, least in ((0, .84), (1, .7)):
            c[..., i] += (np.maximum(c[..., i], least * 255) - c[..., i]) * k
    return c


class Sky:
    """低い所から詰める"""
    def __init__(s, W, H): s.W, s.H, s.n = W, H, [(0, 0, W)]
    def put(s, w, h):
        best = None
        for i, (x, _, _) in enumerate(s.n):
            if x + w > s.W: continue
            y, rest, j = 0, w, i
            while rest > 0:
                y = max(y, s.n[j][1]); rest -= s.n[j][2]; j += 1
            if y + h > s.H: continue
            if best is None or (y + h, x) < best[:2]: best = (y + h, x, y)
        if best is None: return None
        _, x, y = best
        new = []
        for (nx, ny, nw) in s.n:
            a, b = nx, nx + nw
            if b <= x or a >= x + w: new.append((nx, ny, nw)); continue
            if a < x: new.append((a, ny, x - a))
            if b > x + w: new.append((x + w, ny, b - x - w))
        new.append((x, y + h, w)); new.sort()
        m = [new[0]]
        for q in new[1:]:
            if q[1] == m[-1][1] and m[-1][0] + m[-1][2] == q[0]: m[-1] = (m[-1][0], m[-1][1], m[-1][2] + q[2])
            else: m.append(q)
        s.n = m
        return x, y


def loop(c, share=0.16):
    """横に継ぎ目なくつながる帯にする。右端を左端に重ね、差のいちばん小さい線で切り替える"""
    W = c.shape[1]; k = int(W * share)
    pre = c.copy(); pre[..., :3] *= pre[..., 3:] / 255
    head, tail = pre[:, :k], pre[:, W - k:]
    e = ((head - tail) ** 2).sum(-1)
    # 墨の線の上は、切り目が目立たない
    ink = np.minimum(head[..., :3].sum(-1), tail[..., :3].sum(-1)) / 765
    e = nd.gaussian_filter(e, 1.2) * (0.25 + ink) + 40
    e[:, :6] = e[:, -6:] = 1e9
    cost = e.copy()
    for y in range(1, len(e)):
        up = cost[y - 1]
        cost[y] += np.minimum(np.minimum(up, np.r_[1e12, up[:-1]] + 60), np.r_[up[1:], 1e12] + 60)
    x = int(cost[-1].argmin()); m = np.zeros((len(e), k), np.float32)
    for y in range(len(e) - 1, -1, -1):
        m[y, x:] = 1
        if y:
            lo, hi = max(0, x - 1), min(k, x + 2)
            x = lo + int((cost[y - 1, lo:hi] + 60 * np.abs(np.arange(lo, hi) - x)).argmin())
    m = nd.gaussian_filter(m, (0, 0.7))[..., None]
    out = pre[:, :W - k].copy(); out[:, :k] = tail * (1 - m) + head * m
    al = np.clip(out[..., 3:], 1, 255); out[..., :3] = np.where(out[..., 3:] > 1, out[..., :3] / al * 255, 0)
    return np.clip(out, 0, 255)


# WebP の質。76 と 86 は、実寸で見分けがつかず、重さは 3 割ちがう。74 から下は、うすい網点が溶けはじめる
Q, QA = 76, 85


def build(page, spec):
    cards = []
    for sheet in spec['sheets']:
        p = RAW / sheet['src']
        if not p.exists(): print('  なし', sheet['src']); continue
        a = load(p)
        names = sheet['names']
        if sheet.get('by') == 'frame':
            # 決めた枠のまま。{名前: (x0, y0, x1, y1)}、縮尺は ppm
            for name, (x0, y0, x1, y1) in names.items():
                c = a[y0:y1, x0:x1].copy()
                cards.append((name, c.shape[0] / sheet['ppm'], bleed(resize(bleed(c), c.shape[0] * sheet.get('k', 0.8)))))
            continue
        if sheet.get('by') == 'box':
            # 1 枚の台紙から切り出した部品。同じ縮尺のまま (m = px / 台紙の ppm)
            if not names: continue
            for name, (bx, by) in names.items():
                c = min(parts(a, 40, sheet.get('gap', 3)), key=lambda p: abs(p[0] - bx) + abs(p[1] - by))[2]
                c = trim(c); h = c.shape[0] / sheet['ppm']
                cards.append((name, h, bleed(resize(bleed(c), c.shape[0] * sheet.get('k', 0.8)))))
            continue
        ps = order(parts(a, len(names), sheet.get('gap', 3)), sheet.get('rows', 1))
        if len(ps) != len(names): print('  数が合わない', sheet['src'], len(ps), len(names))
        for (name, h), c in zip(names.items(), ps):
            if h is None: continue
            c = trim(c)
            if sheet.get('flip'): c = c[:, ::-1].copy()
            ppm = sheet.get('ppms', {}).get(name, sheet.get('ppm', spec.get('ppm', 300)))
            c = lamps(name, resize(bleed(c), min(c.shape[0] * 1.15, h * ppm)))
            if sheet.get('base'):
                # 山の上に置く絵。下の紙のふちが、白い線に見えるので、切り落とす
                n = round(c.shape[0] * (1 - sheet['base'])); h *= n / c.shape[0]; c = c[:n].copy()
            cards.append((name, h, bleed(c)))
    W, H = spec.get('size', (2048, 2048))
    order_ = sorted(cards, key=lambda c: (-c[2].shape[0], -c[2].shape[1]))
    sky = Sky(W, H); img = np.zeros((H, W, 4), np.float32); meta = {}
    img[..., :3] = (236, 222, 190)
    for name, h, c in order_:
        ch, cw = c.shape[:2]
        at = sky.put(cw + PAD * 2, ch + PAD * 2)
        if at is None: print('  !! 入らない', name, cw, ch); continue
        x, y = at[0] + PAD, at[1] + PAD
        big = np.pad(c, ((PAD, PAD), (PAD, PAD), (0, 0)), mode='edge')
        al = np.pad(c[..., 3], PAD); big[..., 3] = al
        img[at[1]:at[1] + ch + PAD * 2, at[0]:at[0] + cw + PAD * 2] = big
        meta[name] = [page, x, y, cw, ch, round(h * cw / ch, 4), round(h, 4)]
    used = max(q[1] for q in sky.n)
    # 使った高さまでで切る (GPU の場所を節約)
    H2 = min(H, (used + 15) // 16 * 16)
    img = img[:H2]
    OUT.mkdir(parents=True, exist_ok=True)
    Image.fromarray(img.astype(np.uint8)).save(OUT / f'{page}.webp', quality=spec.get('q', Q), alpha_quality=QA, method=6, exact=True)
    print(page, len(meta), '枚', f'高さ {used}/{H}', f'{(OUT / f"{page}.webp").stat().st_size // 1024} KB')
    return meta, [W, H2]


def descreen(a, keep):
    """濃い網点を薄める。目地やひびのような太い線は、そのまま残す。keep = 網点を残す割合"""
    blur = lambda s: np.stack([nd.gaussian_filter(a[..., i], s, mode='wrap') for i in range(3)], -1)
    g = blur(2.6)
    line = np.clip((blur(16).mean(-1) - g.mean(-1) - 16) / 26, 0, 1)[..., None]
    return (g * (1 - keep) + a * keep) * (1 - line) + a * line


# 夜の坂の石畳は、点が大きくて金網に見える
SOFTEN = {'t_stone': 0.26, 't_asphalt': 0.4}


def tiles(only=()):
    for name, (src, n, kind, tone) in TILES.items():
        if only and name not in only: continue
        p = RAW / src
        if not p.exists(): print('  なし', src); continue
        if kind == 'tile':
            a = np.asarray(Image.open(p).convert('RGB').resize((n, n), Image.LANCZOS)).astype(np.float32)
            low = np.stack([nd.gaussian_filter(a[..., i], n * 0.09, mode='wrap') for i in range(3)], -1)
            a = a - low + low.mean((0, 1)) * 0.6 + low * 0.4
            if name in SOFTEN: a = descreen(a, SOFTEN[name])
            for ax in (0, 1):
                # 端の 1/8 を、反対の端の続きに重ねて消す
                k = n // 8
                t = np.linspace(0, 1, k); t = t * t * (3 - 2 * t)
                a = np.moveaxis(a, ax, 0)
                head, tail = a[:k].copy(), a[-k:].copy()
                body = a[:-k].copy()
                body[:k] = tail * (1 - t)[:, None, None] + head * t[:, None, None]
                a = np.moveaxis(body, 0, ax)
            a = np.stack([np.asarray(Image.fromarray(a[..., i]).resize((n, n), Image.BICUBIC)) for i in range(3)], -1)
            if tone: a = (a - a.mean((0, 1))) * 0.95 + np.array(tone)
            Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).save(OUT / f'{name}.webp', quality=Q, method=6)
        else:
            a = load(p)
            if kind == 'far':
                c = trim(a)
                # 左右の紙の縁を落とし、下をまっすぐ切って、輪につなぐ
                if tone: c = c[:round(c.shape[0] * tone)]
                c = bleed(c)[:, 16:-16]
                c = loop(c); c = bleed(resize(bleed(c), c.shape[0] * n / c.shape[1]))
            else:
                rows = []
                for _, _, r in sorted(parts(a, 3, 4), key=lambda q: q[1]):
                    r = trim(r)[:, 14:-14]; W = 1536; h = 160
                    r = np.pad(r, ((max(0, 0), 0), (0, 0), (0, 0)))
                    b = loop(bleed(r), 0.2); b[..., :3] *= b[..., 3:] / 255
                    im = np.stack([np.asarray(Image.fromarray(b[..., i]).resize((W, h), Image.LANCZOS)) for i in range(4)], -1)
                    al = np.clip(im[..., 3:], 1, 255); im[..., :3] = im[..., :3] / al * 255
                    rows.append(bleed(np.clip(im, 0, 255)))
                c = np.concatenate([rows[2], rows[1], rows[0]], 0)
            Image.fromarray(c.astype(np.uint8)).save(OUT / f'{name}.webp', quality=Q, alpha_quality=QA, method=6, exact=True)
        f = OUT / f'{name}.webp'
        print('tile', name, Image.open(f).size, f.stat().st_size // 1024, 'KB')


def ui():
    (OUT / 'ui').mkdir(parents=True, exist_ok=True)
    for src, (names, h) in UI_SHEETS.items():
        p = RAW / src
        if not p.exists(): print('  なし', src); continue
        names = names.split()
        for name, c in zip(names, order(parts(load(p), len(names), 2), 1)):
            c = trim(c); c = bleed(resize(bleed(c), min(h, c.shape[0])))
            Image.fromarray(c.astype(np.uint8)).save(OUT / 'ui' / f'{name}.webp', quality=Q, alpha_quality=QA, method=6)
    for name, (src, h) in UI.items():
        p = RAW / src
        if not p.exists(): print('  なし', src); continue
        c = trim(load(p)); c = bleed(resize(bleed(c), min(h, c.shape[0])))
        f = OUT / 'ui' / f'{name}.webp'
        Image.fromarray(c.astype(np.uint8)).save(f, quality=Q, alpha_quality=QA, method=6)
        print('ui', name, c.shape[1], c.shape[0], f.stat().st_size // 1024, 'KB')
    for name in UI_BACKS:
        f = OUT / 'ui' / f'{name}.webp'
        Image.open(RAW / f'{name}.png').convert('RGB').save(f, quality=78, method=6)
        print('ui', name, f.stat().st_size // 1024, 'KB')


if __name__ == '__main__':
    if sys.argv[1:2] == ['ui']: ui(); sys.exit()
    if sys.argv[1:2] == ['tiles']: tiles(sys.argv[2:]); sys.exit()
    if not sys.argv[1:]: ui(); tiles()
    want = sys.argv[1:] or list(PAGES)
    db = json.loads(META.read_text()) if META.exists() else {'pages': {}, 'sprites': {}}
    with ProcessPoolExecutor(6) as pool:
        done = list(pool.map(build, want, [PAGES[p] for p in want]))
    for p, (m, size) in zip(want, done):
        db['sprites'] = {k: v for k, v in db['sprites'].items() if v[0] != p} | m
        db['pages'][p] = size
    META.write_text(json.dumps(db, ensure_ascii=False, separators=(',', ':')))
