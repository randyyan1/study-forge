#!/usr/bin/env bash
set -euo pipefail

REPO_DIR="${REPO_DIR:-/opt/studyforge}"
WEB_ROOT="${WEB_ROOT:-/var/www/studyforge}"
BRANCH="${BRANCH:-main}"

cd "$REPO_DIR"
git fetch origin "$BRANCH" --quiet
LOCAL_HEAD="$(git rev-parse HEAD)"
REMOTE_HEAD="$(git rev-parse "origin/$BRANCH")"

if [ "$LOCAL_HEAD" = "$REMOTE_HEAD" ]; then
  exit 0
fi

git reset --hard "origin/$BRANCH" --quiet

mkdir -p "$WEB_ROOT"
cp -f "$REPO_DIR/index.html" "$REPO_DIR/oauth-callback.html" "$REPO_DIR/oauth-callback.js" "$REPO_DIR/manifest.webmanifest" "$REPO_DIR/sw.js" "$WEB_ROOT/"
for dir in js styles icons models; do
  if [ -d "$REPO_DIR/$dir" ]; then
    rm -rf "${WEB_ROOT:?}/$dir"
    cp -r "$REPO_DIR/$dir" "$WEB_ROOT/$dir"
  fi
done

# Relay restarts are handled without sudo by root-owned studyforge-relay-watch.path
# watching /opt/studyforge/desktop/ibkr-relay-template.mjs.
echo "Updated Study Forge to $REMOTE_HEAD"
