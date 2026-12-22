#!/bin/bash
# StudyForge v9 — Zero-Install MacBook App Mode Launcher
# Starts a loopback-only HTTP server (for camera, mic, crypto & offline cache) and opens in app mode.

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
APP_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
PORT=4173
URL="http://127.0.0.1:$PORT/"
LOG_DIR="$HOME/Library/Logs/StudyForge"
LOG_FILE="$LOG_DIR/server.log"
MAX_LOG_BYTES=1048576

mkdir -p "$LOG_DIR"
chmod 700 "$LOG_DIR" 2>/dev/null || true
rm -f /tmp/studyforge-server.log 2>/dev/null || true

# Rotate server.log once it exceeds 1 MB (keep at most 1 backup)
if [ -f "$LOG_FILE" ]; then
  LOG_SIZE=$(wc -c < "$LOG_FILE" 2>/dev/null | tr -d ' ')
  if [ "${LOG_SIZE:-0}" -gt "$MAX_LOG_BYTES" ]; then
    mv -f "$LOG_FILE" "$LOG_FILE.1"
  fi
fi

is_studyforge_up() {
  curl -fsS --max-time 2 "${URL}manifest.webmanifest" 2>/dev/null | grep -Eqi '"name"[[:space:]]*:[[:space:]]*"Study ?Forge'
}

if lsof -iTCP:$PORT -sTCP:LISTEN -t >/dev/null 2>&1; then
  if ! is_studyforge_up; then
    MSG="Port $PORT is already used by another app (not StudyForge). Stop it and retry."
    echo "$MSG" >&2
    osascript -e "display dialog \"$MSG\" buttons {\"OK\"} default button \"OK\" with icon caution" >/dev/null 2>&1 || true
    exit 1
  fi
else
  cd "$APP_DIR" || exit 1
  nohup python3 -m http.server "$PORT" --bind 127.0.0.1 >>"$LOG_FILE" 2>&1 &
  STARTED=0
  for _ in 1 2 3 4 5 6 7 8 9 10; do
    if is_studyforge_up; then
      STARTED=1
      break
    fi
    sleep 0.25
  done
  if [ "$STARTED" -ne 1 ]; then
    MSG="StudyForge server failed to respond on $URL. Check $LOG_FILE."
    echo "$MSG" >&2
    osascript -e "display dialog \"$MSG\" buttons {\"OK\"} default button \"OK\" with icon caution" >/dev/null 2>&1 || true
    exit 1
  fi
fi

# Prefer standalone app window via Chrome/Brave/Edge, fall back to default browser
if [ -d "/Applications/Google Chrome.app" ]; then
  open -na "Google Chrome" --args --app="$URL"
elif [ -d "/Applications/Brave Browser.app" ]; then
  open -na "Brave Browser" --args --app="$URL"
elif [ -d "/Applications/Microsoft Edge.app" ]; then
  open -na "Microsoft Edge" --args --app="$URL"
else
  open "$URL"
fi
