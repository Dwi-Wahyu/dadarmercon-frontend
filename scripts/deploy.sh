#!/usr/bin/env bash
set -euo pipefail

# Resolve script directory even if invoked through symlink
SOURCE="${BASH_SOURCE[0]}"
while [ -h "$SOURCE" ]; do
  DIR="$(cd -P "$(dirname "$SOURCE")" && pwd)"
  SOURCE="$(readlink "$SOURCE")"
  [[ $SOURCE != /* ]] && SOURCE="$DIR/$SOURCE"
done
SCRIPT_DIR="$(cd -P "$(dirname "$SOURCE")" && pwd)"

# Support running from either root/scripts or frontend/scripts
if [ -f "${SCRIPT_DIR}/../svelte.config.js" ]; then
  FRONTEND_DIR="$(cd -P "${SCRIPT_DIR}/.." && pwd)"
else
  FRONTEND_DIR="$(cd -P "${SCRIPT_DIR}/../frontend" && pwd)"
fi

MODE="${1:-production}"
VPS_HOST="${VPS_HOST:-dadarmerconvps}"
REMOTE_DIR="/var/www/dadarmercon"
RELEASE_ID="local-$(date +%Y%m%d%H%M%S)"
RELEASE_DIR="${REMOTE_DIR}/releases/${RELEASE_ID}"

echo "🚀 [DadarMercon Frontend] Building static SPA bundle (mode: ${MODE})..."
cd "${FRONTEND_DIR}"

if [ "${MODE}" = "production" ] && [ ! -f .env.production ] && [ -f .env.example ]; then
  echo "⚠️  .env.production belum ada, menggunakan .env.example sebagai fallback build-time..."
  cp .env.example .env.production
fi

if [ -f bun.lock ]; then
  bun install --frozen-lockfile --silent
else
  bun install --silent
fi

NODE_ENV="${MODE}" bunx vite build --mode "${MODE}"

test -f build/index.html
if grep -rnIE --exclude='*.map' "JWT_SECRET|R2_SECRET_ACCESS_KEY|VAPID_PRIVATE_KEY|BEGIN [A-Z ]*PRIVATE KEY|postgres://|redis://" build/; then
  echo "❌ [DadarMercon Frontend] Secret/credential terdeteksi di hasil build!"
  exit 1
fi

echo "📦 [DadarMercon Frontend] Syncing static build/ to ${VPS_HOST}:${RELEASE_DIR}/..."
ssh "${VPS_HOST}" "mkdir -p '${RELEASE_DIR}'"
rsync -az --delete build/ "${VPS_HOST}:${RELEASE_DIR}/"

echo "🔄 [DadarMercon Frontend] Switching current symlink atomically..."
ssh "${VPS_HOST}" "bash -s" -- "${REMOTE_DIR}" "${RELEASE_DIR}" "${RELEASE_ID}" <<'EOF'
set -euo pipefail
BASE="$1"
REL="$2"
REL_ID="$3"
PREV="$(readlink -f "${BASE}/current" 2>/dev/null || true)"

ln -sfn "${REL}" "${BASE}/current"

if ! curl -sfk -H "Host: dadar-mercon-kudapan.my.id" "https://127.0.0.1/" >/dev/null; then
  echo "❌ Health check failed! Rolling back to ${PREV:-none}..."
  if [ -n "$PREV" ] && [ -d "$PREV" ] && [ "$PREV" != "$REL" ]; then
    ln -sfn "$PREV" "${BASE}/current"
  fi
  exit 1
fi

cd "${BASE}/releases"
(ls -1dt */ 2>/dev/null | grep -v "^${REL_ID}/$" || true) | tail -n +3 | xargs -r rm -rf
EOF

echo "✅ [DadarMercon Frontend] Deployed to ${REMOTE_DIR}/current (${RELEASE_ID})!"
