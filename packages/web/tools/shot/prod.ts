/**
 * 組み立てた物を、本番の nginx (scripts/add-perorian-nginx.py) と同じ決まりで配る。
 *   VITE_BASE_PATH=/perorian/ npx vite build && tsx tools/shot/prod.ts [5192]
 * assets/ だけを長く保存させ、ほかは保存させない。圧縮もしない。api は手元のサーバーへ渡す。
 */
import { createReadStream, existsSync, statSync } from 'node:fs'
import { createServer, request } from 'node:http'
import { extname, join, normalize } from 'node:path'

const TYPE: Record<string, string> = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2', '.m4a': 'audio/x-m4a', '.txt': 'text/plain' }
const port = Number(process.argv[2] ?? 5192)
const api = Number(process.env.API ?? 10500)
const root = join(process.cwd(), 'dist')

createServer((req, res) => {
  const path = decodeURIComponent((req.url ?? '/').split('?')[0])
  if (!path.startsWith('/perorian/')) return void res.writeHead(301, { location: '/perorian/' }).end()
  if (path.startsWith('/perorian/api/')) {
    const up = request({ host: 'localhost', port: api, method: req.method, path: path.slice(8), headers: req.headers }, (r) => {
      res.writeHead(r.statusCode ?? 502, r.headers)
      r.pipe(res)
    })
    up.on('error', () => res.writeHead(502).end())
    return void req.pipe(up)
  }
  const kept = path.startsWith('/perorian/assets/')
  let file = join(root, normalize(path.slice(8)))
  if (!existsSync(file) || statSync(file).isDirectory()) {
    if (kept) return void res.writeHead(404).end()
    file = join(root, 'index.html')
  }
  const { size, mtime } = statSync(file)
  res.writeHead(200, {
    'content-type': TYPE[extname(file)] ?? 'application/octet-stream',
    'content-length': size,
    'last-modified': mtime.toUTCString(),
    'cache-control': kept ? 'public, max-age=31536000, immutable' : 'no-cache, no-store, must-revalidate',
  })
  createReadStream(file).pipe(res)
}).listen(port, () => console.log(`http://localhost:${port}/perorian/`))
