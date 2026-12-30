#!/usr/bin/env bash
# susipero 上で行う初回セットアップ。ローカルから次のように実行する:
#   ssh susipero 'bash -s' < scripts/remote-setup.sh
#   PORT=10501 ssh susipero 'PORT=10501 bash -s' < scripts/remote-setup.sh   # ポートを変える場合
#
# 1. ポートの衝突を確認（使用中なら候補を表示して終了）
# 2. GitHub から clone（2回目以降は pull）
# 3. pnpm install（server の hono 等のランタイム依存に必要）
# 4. nginx の location 群を挿入（sudo がパスワードなしで使えれば適用、無理なら手順を表示）
set -euo pipefail

PORT="${PORT:-10500}"
REPO="https://github.com/onihei/perorian.git"
DIR="$HOME/workspace/perorian"

echo "=== ポート確認 (perorian: $PORT) ==="
LISTEN=$( (ss -tlnp 2>/dev/null || netstat -tlnp 2>/dev/null) | grep LISTEN || true)
echo "使用中: $(echo "$LISTEN" | awk '{print $4}' | sed 's/.*://' | sort -n | uniq | tr '\n' ' ')"
if echo "$LISTEN" | grep -qE "[:.]${PORT}([^0-9]|$)"; then
  echo "!! ポート $PORT は使用中です:"
  echo "$LISTEN" | grep -E "[:.]${PORT}([^0-9]|$)"
  for p in $(seq 10500 10529); do
    if ! echo "$LISTEN" | grep -qE "[:.]${p}([^0-9]|$)"; then
      echo "空きポートの候補: $p  → PORT=$p を指定して再実行し、ローカルの deploy.sh / server / vite.config の 10500 も合わせて変更"
      break
    fi
  done
  exit 1
fi
echo "ポート $PORT は空いています"

echo "=== pm2 ==="
pm2 list || true

echo "=== リポジトリ ==="
if [ -d "$DIR/.git" ]; then
  git -C "$DIR" pull --ff-only
else
  git clone "$REPO" "$DIR"
fi

echo "=== pnpm install ==="
cd "$DIR"
pnpm install --frozen-lockfile

echo "=== nginx ==="
PORT="$PORT" python3 scripts/add-perorian-nginx.py
if [ -f /tmp/nginx.conf.perorian ]; then
  if sudo -n true 2>/dev/null; then
    sudo cp /etc/nginx/nginx.conf "/etc/nginx/nginx.conf.bak.$(date +%Y%m%d%H%M%S)"
    sudo cp /tmp/nginx.conf.perorian /etc/nginx/nginx.conf
    sudo nginx -t
    sudo systemctl reload nginx
    echo "nginx を更新して reload しました"
  else
    echo "sudo にパスワードが必要なので、susipero で次を実行してください:"
    echo "  sudo cp /etc/nginx/nginx.conf /etc/nginx/nginx.conf.bak.\$(date +%Y%m%d%H%M%S)"
    echo "  sudo cp /tmp/nginx.conf.perorian /etc/nginx/nginx.conf && sudo nginx -t && sudo systemctl reload nginx"
  fi
fi

echo "=== 完了。ローカルで ./deploy.sh を実行してください ==="
