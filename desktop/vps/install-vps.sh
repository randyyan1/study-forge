#!/usr/bin/env bash
# Study Forge Ubuntu/Debian VPS Bootstrapper (Static PWA + IBKR Relay + Private GitHub Deploy Key)
# Usage: sudo REPO_SSH_URL="git@github.com:<USER>/study-forge.git" bash install-vps.sh
set -euo pipefail

REPO_SSH_URL="${REPO_SSH_URL:-}"
if [ -z "$REPO_SSH_URL" ]; then
  echo "Usage: sudo REPO_SSH_URL=\"git@github.com:<YOUR_USER>/study-forge.git\" bash $0"
  exit 1
fi

apt-get update -y
apt-get install -y git curl caddy ufw nodejs

if ! id -u studyforge >/dev/null 2>&1; then
  useradd --system --create-home --shell /bin/bash studyforge
fi

mkdir -p /opt/studyforge /var/www/studyforge /etc/studyforge
chown -R studyforge:studyforge /opt/studyforge /var/www/studyforge
chmod 750 /etc/studyforge

# Generate dedicated read-only SSH Deploy Key for PRIVATE GitHub repos
SSH_DIR="/home/studyforge/.ssh"
mkdir -p "$SSH_DIR"
if [ ! -f "$SSH_DIR/github_deploy" ]; then
  ssh-keygen -t ed25519 -N "" -f "$SSH_DIR/github_deploy" -C "studyforge-vps-readonly"
fi
chown -R studyforge:studyforge "$SSH_DIR"
chmod 700 "$SSH_DIR"
chmod 600 "$SSH_DIR/github_deploy"

echo "====================================================================="
echo "1) Add this READ-ONLY Deploy Key in GitHub:"
echo "   Repo -> Settings -> Deploy keys -> Add deploy key (keep Write OFF)"
cat "$SSH_DIR/github_deploy.pub"
echo "====================================================================="
read -rp "Press Enter after adding the Deploy Key in GitHub... "

sudo -u studyforge GIT_SSH_COMMAND="ssh -i $SSH_DIR/github_deploy -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new" \
  git clone --branch main "$REPO_SSH_URL" /opt/studyforge

bash -c "REPO_DIR=/opt/studyforge WEB_ROOT=/var/www/studyforge /opt/studyforge/desktop/vps/update-from-git.sh"

# No sudoers entry required: root-owned studyforge-relay-watch.path restarts the relay safely on file change
rm -f /etc/sudoers.d/studyforge-relay

if [ ! -f /etc/studyforge/relay.env ]; then
  cp /opt/studyforge/desktop/vps/relay.env.example /etc/studyforge/relay.env
  SECRET="$(openssl rand -hex 32)"
  sed -i "s/REPLACE_WITH_64_CHAR_HEX_FROM_OPENSSL_RAND_HEX_32/$SECRET/" /etc/studyforge/relay.env
  chown root:studyforge /etc/studyforge/relay.env
  chmod 640 /etc/studyforge/relay.env
fi

cp /opt/studyforge/desktop/vps/Caddyfile /etc/caddy/Caddyfile
cp /opt/studyforge/desktop/vps/studyforge-relay.service /etc/systemd/system/
cp /opt/studyforge/desktop/vps/studyforge-serve.service /etc/systemd/system/
cp /opt/studyforge/desktop/vps/studyforge-sync.service /etc/systemd/system/
if [ ! -f /etc/studyforge/cloud.env ]; then
  cp /opt/studyforge/desktop/vps/cloud.env.example /etc/studyforge/cloud.env
  chown root:studyforge /etc/studyforge/cloud.env
  chmod 640 /etc/studyforge/cloud.env
fi
cp /opt/studyforge/desktop/vps/studyforge-sync.timer /etc/systemd/system/
cp /opt/studyforge/desktop/vps/studyforge-relay-watch.path /etc/systemd/system/
cp /opt/studyforge/desktop/vps/studyforge-relay-watch.service /etc/systemd/system/
cp /opt/studyforge/desktop/vps/studyforge-serve-watch.path /etc/systemd/system/
cp /opt/studyforge/desktop/vps/studyforge-serve-watch.service /etc/systemd/system/

systemctl daemon-reload
systemctl enable --now caddy studyforge-relay.service studyforge-serve.service studyforge-sync.timer studyforge-relay-watch.path studyforge-serve-watch.path

# Lock firewall: SSH + Tailscale only (install Tailscale: curl -fsSL https://tailscale.com/install.sh | sh)
ufw allow ssh
ufw --force enable

echo "Done! Next steps:"
echo "1. Install Tailscale: curl -fsSL https://tailscale.com/install.sh | sh && tailscale up"
echo "2. Expose privately over Tailscale HTTPS: tailscale serve --bg http://127.0.0.1:8080"
echo "3. Set KILL_SWITCH_STATUS_URL & IBKR_ACCOUNT_ID in /etc/studyforge/relay.env"
echo "   Drive sync secrets, if used, go in /etc/studyforge/cloud.env"
echo "4. Emergency kill switch over SSH: sudo touch /etc/studyforge/HOST_KILL_SWITCH"
