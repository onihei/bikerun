#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

REMOTE="susipero"
REMOTE_BASE="workspace/perorian"
# server の待ち受けポート。nginx の proxy_pass（scripts/add-perorian-nginx.py）と合わせる
PORT="${PORT:-10500}"

# 本番には pnpm が入っていないので、package.json の packageManager と同じ版を npx で使う
PNPM="$(node -p "require('./package.json').packageManager")"

echo "=== Build ==="
# 本番は https://susipero.com/perorian/ 配下で配信される
VITE_BASE_PATH=/perorian/ pnpm build

# 依存の導入に失敗したら、dist を差し替える前にここで止まる
echo "=== Install production dependencies ==="
# COPYFILE_DISABLE: macOS の tar が ._* ファイルを混ぜるのを防ぐ
COPYFILE_DISABLE=1 tar --no-xattrs -cf - \
  package.json pnpm-lock.yaml pnpm-workspace.yaml \
  packages/shared/package.json packages/server/package.json packages/web/package.json \
  | ssh "$REMOTE" "tar -xf - -C $REMOTE_BASE"
ssh "$REMOTE" "cd $REMOTE_BASE && CI=true npx --yes $PNPM install --prod --frozen-lockfile --filter '@perorian/server...'"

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
ssh "$REMOTE" "cd $REMOTE_BASE && (PORT=$PORT pm2 restart perorian --update-env || PORT=$PORT pm2 start packages/server/dist/index.js --name perorian) && pm2 save"

echo "=== Health check ==="
ssh "$REMOTE" "curl -fsS --retry 10 --retry-delay 1 --retry-connrefused http://localhost:$PORT/api/highscores"
echo

echo "=== Done: https://susipero.com/perorian/ ==="
