#!/bin/bash
# StudyForge v8 — Zero-Install MacBook App Mode Launcher
# Starts a local HTTP server (for camera, mic, crypto & offline cache) and opens in app mode.

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
APP_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
PORT=4173
URL="http://127.0.0.1:$PORT/"

# Check if already running on port
if ! lsof -iTCP:$PORT -sTCP:LISTEN -t >/dev/null 2>&1; then
  cd "$APP_DIR" || exit 1
  nohup python3 -m http.server $PORT --bind 127.0.0.1 >/tmp/studyforge-server.log 2>&1 &
  sleep 0.6
fi

# Prefer standalone app window via Chrome/Brave/Arc/Edge, fall back to default browser
if [ -d "/Applications/Google Chrome.app" ]; then
  open -na "Google Chrome" --args --app="$URL"
elif [ -d "/Applications/Brave Browser.app" ]; then
  open -na "Brave Browser" --args --app="$URL"
elif [ -d "/Applications/Microsoft Edge.app" ]; then
  open -na "Microsoft Edge" --args --app="$URL"
else
  open "$URL"
fi
