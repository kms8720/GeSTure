#!/bin/bash
set -euo pipefail
cd -- "$(dirname -- "$0")/jeju-exhibition"
export PATH="$HOME/.local/share/gesture-runtime/node/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
export EXHIBITION_PROFILE=school CONNECTION_MODE=lan PUBLIC_ORIGIN='' JOIN_ENTRY_URL=''
export WIFI_SSID='' WIFI_PASSWORD='' VITE_SOCKET_URL=''
export PORT="${SCHOOL_PORT:-3012}"
if [[ ! -f node_modules/tsx/package.json || ! -f .env ]]; then
  printf '%s\n' '최초 준비: jeju-exhibition 폴더에서 npm ci, npm run setup을 실행하세요.' >&2
  exit 1
fi
if /usr/sbin/lsof -nP -iTCP:"$PORT" -sTCP:LISTEN >/dev/null 2>&1; then
  printf '포트 %s에서 실행 중인 전시 창을 확인해 주세요.\n' "$PORT" >&2
  exit 1
fi
CI=1 npm run build -- --outDir dist-school 2>&1 | cat
exec ./scripts/start-mac.command
