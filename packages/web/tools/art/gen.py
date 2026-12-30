"""OpenAI の画像生成。 gen.py jobs.json [同時数]
jobs: [{out, prompt, size, quality, background, refs:[…], model, format, n}]"""
import base64, json, os, sys, time, uuid, urllib.request, urllib.error
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
KEY = os.environ['OPEN_AI_API_KEY']
def multipart(fields, files):
    b = uuid.uuid4().hex
    out = b''
    for k, v in fields.items():
        out += f'--{b}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode()
    for k, p in files:
        mt = 'image/png' if p.endswith('.png') else 'image/webp' if p.endswith('.webp') else 'image/jpeg'
        out += f'--{b}\r\nContent-Disposition: form-data; name="{k}"; filename="{Path(p).name}"\r\nContent-Type: {mt}\r\n\r\n'.encode() + Path(p).read_bytes() + b'\r\n'
    return out + f'--{b}--\r\n'.encode(), f'multipart/form-data; boundary={b}'
def run(j):
    out = Path(j['out'])
    if out.exists(): return f'skip {out}'
    out.parent.mkdir(parents=True, exist_ok=True)
    f = dict(model=j.get('model', 'gpt-image-2.6-sunburst'), prompt=j['prompt'], size=j.get('size', '1024x1536'), quality=j.get('quality', 'medium'), background=j.get('background', 'opaque'), output_format=j.get('format', 'png'))
    for k in ('complexity', 'frame_count', 'frame_duration_ms'):
        if k in j: f[k] = j[k]
    t = time.time()
    for a in range(3):
        try:
            if j.get('refs'):
                body, ct = multipart(f, [('image[]', r) for r in j['refs']])
                url = 'https://api.openai.com/v1/images/edits'
            else:
                body, ct = json.dumps(f).encode(), 'application/json'
                url = 'https://api.openai.com/v1/images/generations'
            d = json.load(urllib.request.urlopen(urllib.request.Request(url, body, {'Authorization': 'Bearer ' + KEY, 'Content-Type': ct}), timeout=300))
            out.write_bytes(base64.b64decode(d['data'][0]['b64_json']))
            out.with_suffix('.txt').write_text(j['prompt'])
            u = d.get('usage', {})
            return f'{out.name} {time.time()-t:.0f}s out_tokens={u.get("output_tokens")} (${(u.get("output_tokens") or 0)*30e-6:.3f})'
        except urllib.error.HTTPError as e:
            msg = e.read().decode()[:400]
            if e.code in (429, 500, 502, 503) and a < 2: time.sleep(8 * (a + 1)); continue
            return f'{out.name} NG {e.code} {msg}'
        except Exception as e:
            if a < 2: time.sleep(4); continue
            return f'{out.name} NG {e}'
jobs = json.load(open(sys.argv[1]))
with ThreadPoolExecutor(int(sys.argv[2]) if len(sys.argv) > 2 else 4) as ex:
    for r in ex.map(run, jobs): print(r, flush=True)
