#!/usr/bin/env python3
"""susipero の /etc/nginx/nginx.conf に bikerun の location 群を挿入する。

tuberun / kaeru 等と同じ方式:
  /bikerun/api/* -> 127.0.0.1:$PORT（既定 10500）へ rewrite プロキシ
  /bikerun/      -> packages/web/dist の静的配信（SPAフォールバック）
ルート proxy の `location / {` の直前に挿入する。冪等。
書き込み先は /tmp/nginx.conf.bikerun（sudo で /etc/nginx/nginx.conf へコピーする）。
"""

import os
import sys

CONF = "/etc/nginx/nginx.conf"
PORT = int(os.environ.get("PORT", "10500"))

BLOCK = f"""\
location = /bikerun {{
    return 301 /bikerun/;
}}

location ^~ /bikerun/api/ {{
    rewrite ^/bikerun(/api/.*)$ $1 break;
    proxy_pass http://127.0.0.1:{PORT};
}}

location ^~ /bikerun/assets/ {{
    alias /home/onihei/workspace/bikerun/packages/web/dist/assets/;
    add_header Cache-Control "public, max-age=31536000, immutable";
}}

location ^~ /bikerun/ {{
    alias /home/onihei/workspace/bikerun/packages/web/dist/;
    index index.html;
    try_files $uri $uri/ /bikerun/index.html;
    add_header Cache-Control "no-cache, no-store, must-revalidate";
}}

"""

MARKER = "        location / {"


def main() -> int:
    with open(CONF, encoding="utf-8") as f:
        src = f.read()
    if "/bikerun/" in src:
        print("bikerun block already present; nothing to do")
        return 0
    if MARKER not in src:
        print(f"marker not found: {MARKER!r}", file=sys.stderr)
        return 1
    i = src.index(MARKER)
    out = src[:i] + BLOCK + src[i:]
    with open("/tmp/nginx.conf.bikerun", "w", encoding="utf-8") as f:
        f.write(out)
    print(f"wrote /tmp/nginx.conf.bikerun (api port {PORT})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
