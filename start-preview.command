#!/bin/bash
# Real Mad Honey — private preview launcher for macOS.
# Double-click this file in Finder. It installs what it needs the first time,
# starts the site at http://localhost:3000 and opens it in your browser.
# Close this Terminal window (or press Ctrl+C) to stop the site.

cd "$(dirname "$0")" || exit 1
echo ""
echo "Real Mad Honey — private preview"
echo "--------------------------------"

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js is not installed on this Mac."
  echo "Install the LTS version from https://nodejs.org, then double-click this file again."
  open "https://nodejs.org/en/download"
  read -n 1 -s -r -p "Press any key to close…"
  exit 1
fi

NODE_MAJOR=$(node -p 'process.versions.node.split(".")[0]')
if [ "$NODE_MAJOR" -lt 20 ]; then
  echo "Node.js 20 or newer is needed (this Mac has $(node -v)). Update it from https://nodejs.org."
  read -n 1 -s -r -p "Press any key to close…"
  exit 1
fi

if [ ! -f .env ]; then
  cp .env.example .env
  sed -i '' 's/^PREVIEW_PASSWORD=change-me$/PREVIEW_PASSWORD=preview/' .env
  echo "Created .env — preview password: preview"
fi

if [ ! -d node_modules ]; then
  echo "First run: installing dependencies (about a minute)…"
  npm install --no-fund --no-audit || { read -n 1 -s -r -p "Install failed. Press any key to close…"; exit 1; }
fi

PORT=$(grep -E '^PORT=' .env | cut -d= -f2)
PORT=${PORT:-3000}
( sleep 4; open "http://localhost:${PORT}/" ) &
npm run dev
