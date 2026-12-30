#!/usr/bin/env python3
"""susipero の /etc/nginx/nginx.conf に perorian の location 群を挿入する。

tuberun / kaeru 等と同じ方式:
  /perorian/api/* -> 127.0.0.1:$PORT（既定 10500）へ rewrite プロキシ
  /perorian/      -> packages/web/dist の静的配信（SPAフォールバック）
ルート proxy の `location / {` の直前に挿入する。冪等。
書き込み先は /tmp/nginx.conf.perorian（sudo で /etc/nginx/nginx.conf へコピーする）。
"""

import os
import sys

CONF = "/etc/nginx/nginx.conf"
PORT = int(os.environ.get("PORT", "10500"))

BLOCK = f"""\
location = /perorian {{
    return 301 /perorian/;
}}

location ^~ /perorian/api/ {{
    rewrite ^/perorian(/api/.*)$ $1 break;
    proxy_pass http://127.0.0.1:{PORT};
}}

location ^~ /perorian/assets/ {{
    alias /home/onihei/workspace/perorian/packages/web/dist/assets/;
    add_header Cache-Control "public, max-age=31536000, immutable";
}}

location ^~ /perorian/ {{
    alias /home/onihei/workspace/perorian/packages/web/dist/;
    index index.html;
    try_files $uri $uri/ /perorian/index.html;
    add_header Cache-Control "no-cache, no-store, must-revalidate";
}}

"""

MARKER = "        location / {"


def main() -> int:
    with open(CONF, encoding="utf-8") as f:
        src = f.read()
    if "/perorian/" in src:
        print("perorian block already present; nothing to do")
        return 0
    if MARKER not in src:
        print(f"marker not found: {MARKER!r}", file=sys.stderr)
        return 1
    i = src.index(MARKER)
    out = src[:i] + BLOCK + src[i:]
    with open("/tmp/nginx.conf.perorian", "w", encoding="utf-8") as f:
        f.write(out)
    print(f"wrote /tmp/nginx.conf.perorian (api port {PORT})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
