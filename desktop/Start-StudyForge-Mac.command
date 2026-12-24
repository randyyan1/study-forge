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
  if command -v node >/dev/null 2>&1; then
    nohup env SF_PORT="$PORT" node "$APP_DIR/desktop/sf-serve.mjs" >>"$LOG_FILE" 2>&1 &
  else
    nohup python3 - "$APP_DIR" "$PORT" "$SCRIPT_DIR/csp-policy.json" >>"$LOG_FILE" 2>&1 <<'PY' &
import http.server, json, os, socketserver, sys
app_dir, port, csp_file = sys.argv[1], int(sys.argv[2]), sys.argv[3]
with open(csp_file, 'r', encoding='utf-8') as f:
    CSP = (json.load(f).get('csp') or '').strip()
os.chdir(app_dir)

class SFHandler(http.server.SimpleHTTPRequestHandler):
    def do_GET(self):
        parsed = self.path.split('?', 1)
        if parsed[0] == '/job-proxy':
            from urllib.parse import parse_qs, urlparse
            import urllib.request
            target = parse_qs(parsed[1] if len(parsed) > 1 else '').get('url', [''])[0]
            try:
                u = urlparse(target)
                ok = u.scheme == 'https' and (u.hostname or '').lower().endswith('jobbank.gc.ca')
            except Exception:
                ok = False
            if not ok:
                self.send_response(400); self.end_headers(); self.wfile.write(b'Bad job URL'); return
            try:
                req = urllib.request.Request(target, headers={'User-Agent': 'StudyForge/1.0'})
                with urllib.request.urlopen(req, timeout=12) as r:
                    body = r.read()
                    self.send_response(r.status)
                    self.send_header('Content-Type', 'text/html; charset=utf-8')
                    self.send_header('Cache-Control', 'no-store')
                    self.end_headers()
                    self.wfile.write(body)
            except Exception as err:
                self.send_response(502); self.end_headers(); self.wfile.write(str(err).encode('utf-8', 'replace'))
            return
        return super().do_GET()
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        '.js': 'application/javascript; charset=utf-8',
        '.mjs': 'application/javascript; charset=utf-8',
        '.css': 'text/css; charset=utf-8',
        '.html': 'text/html; charset=utf-8',
        '.json': 'application/json; charset=utf-8',
        '.webmanifest': 'application/manifest+json; charset=utf-8',
        '.svg': 'image/svg+xml',
        '.glb': 'model/gltf-binary',
        '.gltf': 'model/gltf+json',
        '.woff2': 'font/woff2',
    }
    def end_headers(self):
        p = self.path.split('?', 1)[0].split('#', 1)[0]
        if CSP and (p == '/' or p.endswith('/') or p.lower().endswith('.html')):
            self.send_header('Content-Security-Policy', CSP)
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('X-Frame-Options', 'SAMEORIGIN')
        self.send_header('Referrer-Policy', 'no-referrer')
        super().end_headers()

class ReusableTCPServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True

ReusableTCPServer(('127.0.0.1', port), SFHandler).serve_forever()
PY
  fi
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
