#!/usr/bin/env bash
# Builds a self-contained Cloud Run bundle in dist-cloudrun/ (root base path, prebuilt, no server-side build).
set -euo pipefail
cd "$(dirname "$0")/.."
[ -d node_modules ] || npm ci
PUBLIC_BASE_PATH= \
PUBLIC_PUSH_WORKER_URL=https://weather-pwa-push.zeklop-cloudflare.workers.dev \
PUBLIC_VAPID_KEY=BF3yPCN7QaK2_vhIVyGna10aU0jfHBCFwkufLxsA5FGzzdMOImAs97Hz3QzTFzYq1Qn5kQgDRtQQsz5THfGOx9c \
npm run build
rm -rf dist-cloudrun && mkdir -p dist-cloudrun
cp -R build dist-cloudrun/site
cp deploy/cloudrun/server.mjs deploy/cloudrun/package.json deploy/cloudrun/.gcloudignore dist-cloudrun/
echo "Bundle ready: dist-cloudrun/ (start: node server.mjs, PORT=8080)"
