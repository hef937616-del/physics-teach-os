#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

if [ ! -d "dist/client" ]; then
  echo "首次启动：正在构建前端静态资源..."
  npm run build
fi

export PORT="${PORT:-3860}"
echo "正在启动 Physics TeachOS（端口 $PORT）..."
(sleep 1.2 && open "http://localhost:$PORT") >/dev/null 2>&1 &
exec node server/index.mjs
