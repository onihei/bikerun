#!/usr/bin/env bash
set -euo pipefail

REMOTE="susipero"
REMOTE_BASE="workspace/bikerun"
# server の待ち受けポート。nginx の proxy_pass（scripts/add-bikerun-nginx.py）と合わせる
PORT="${PORT:-10170}"

echo "=== Build ==="
# 本番は https://susipero.com/bikerun/ 配下で配信される
VITE_BASE_PATH=/bikerun/ pnpm build

echo "=== Deploy shared/dist ==="
ssh "$REMOTE" "rm -rf $REMOTE_BASE/packages/shared/dist"
scp -r packages/shared/dist "$REMOTE:$REMOTE_BASE/packages/shared/dist"

echo "=== Deploy server/dist ==="
ssh "$REMOTE" "rm -rf $REMOTE_BASE/packages/server/dist"
scp -r packages/server/dist "$REMOTE:$REMOTE_BASE/packages/server/dist"

echo "=== Deploy web/dist ==="
ssh "$REMOTE" "rm -rf $REMOTE_BASE/packages/web/dist"
scp -r packages/web/dist "$REMOTE:$REMOTE_BASE/packages/web/dist"

echo "=== Restart pm2 (PORT=$PORT) ==="
ssh "$REMOTE" "cd $REMOTE_BASE && (PORT=$PORT pm2 restart bikerun --update-env || PORT=$PORT pm2 start packages/server/dist/index.js --name bikerun) && pm2 save"

echo "=== Done: https://susipero.com/bikerun/ ==="
