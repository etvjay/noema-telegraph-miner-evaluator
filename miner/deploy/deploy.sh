#!/usr/bin/env bash
# Noema miner — Vultr VPS deploy script.
# Run ON the VPS as root, AFTER uploading the miner tarball (see HOST-SETUP.md).
# It never touches the registration wallet key: the tarball must NOT contain
# .wallet.key (the packaging step excludes it), and this script never copies
# any key onto the host. Registration (bond + on-chain tx) is a separate,
# manual step — this script only gets the miner serving over HTTPS.
set -euo pipefail

TARBALL="${1:-/tmp/noema-miner.tar.gz}"
APP_DIR="/opt/noema-miner"
MINER_USER="noema"
MINER_PORT="${PORT:-8081}"
DOMAIN="${DOMAIN:-}"

if [[ "$(id -u)" -ne 0 ]]; then
  echo "ERROR: run as root" >&2; exit 1
fi
if [[ ! -f "$TARBALL" ]]; then
  echo "ERROR: tarball not found: $TARBALL (upload it first, see HOST-SETUP.md)" >&2; exit 1
fi
if [[ -z "$DOMAIN" ]]; then
  echo "ERROR: set DOMAIN=<your domain> (e.g. DOMAIN=miner.example.com $0)" >&2; exit 1
fi

echo "==> Installing Node 20 + Caddy + firewall"
apt-get update -qq
apt-get install -y -qq ca-certificates curl gnupg ufw debian-keyring debian-archive-keyring apt-transport-https > /dev/null
# Node 20 (NodeSource)
curl -fsSL https://deb.nodesource.com/setup_20.x | bash - > /dev/null
apt-get install -y -qq nodejs > /dev/null
node --version
# Caddy (official repo)
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | tee /etc/apt/sources.list.d/caddy-stable.list > /dev/null
apt-get update -qq
apt-get install -y -qq caddy > /dev/null
caddy version

echo "==> Creating service user and installing miner code"
id -u "$MINER_USER" >/dev/null 2>&1 || useradd --system --home-dir "$APP_DIR" --shell /usr/sbin/nologin "$MINER_USER"
rm -rf "$APP_DIR"
mkdir -p "$APP_DIR"
tar -xzf "$TARBALL" -C "$APP_DIR"
chown -R "$MINER_USER:$MINER_USER" "$APP_DIR"
cd "$APP_DIR"
# The tarball must not contain node_modules, dist or .wallet.key; verify:
if [[ -e "$APP_DIR/.wallet.key" ]]; then
  echo "ERROR: .wallet.key found in the deployed code — remove it and re-package. Refusing to continue." >&2
  exit 1
fi
sudo -u "$MINER_USER" npm install --omit=dev
sudo -u "$MINER_USER" npm run build
sudo -u "$MINER_USER" npm test

echo "==> systemd unit (binds 127.0.0.1:$MINER_PORT only)"
cat > /etc/systemd/system/noema-miner.service <<EOF
[Unit]
Description=Noema Economic Object Miner (Telegraph)
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=$MINER_USER
Group=$MINER_USER
WorkingDirectory=$APP_DIR
Environment=PORT=$MINER_PORT
ExecStart=/usr/bin/node $APP_DIR/dist/server.js
Restart=always
RestartSec=5
NoNewPrivileges=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable --now noema-miner.service
sleep 3
systemctl is-active --quiet noema-miner.service || { echo "ERROR: miner service failed to start"; systemctl status noema-miner.service --no-pager; exit 1; }
curl -fsS "http://127.0.0.1:$MINER_PORT/health"

echo "==> Caddy reverse proxy + automatic HTTPS for $DOMAIN"
# Caddyfile ships next to this script (scp'd to /tmp) or inside the tarball.
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
if [[ -f "$SCRIPT_DIR/Caddyfile" ]]; then
  cp "$SCRIPT_DIR/Caddyfile" /etc/caddy/Caddyfile
elif [[ -f /tmp/Caddyfile ]]; then
  cp /tmp/Caddyfile /etc/caddy/Caddyfile
elif [[ -f "$APP_DIR/deploy/Caddyfile" ]]; then
  cp "$APP_DIR/deploy/Caddyfile" /etc/caddy/Caddyfile
else
  echo "ERROR: Caddyfile not found next to deploy.sh, in /tmp, or in $APP_DIR/deploy/" >&2; exit 1
fi
sed -i "s/__DOMAIN__/$DOMAIN/g" /etc/caddy/Caddyfile
systemctl reload caddy
sleep 5
curl -fsS "https://$DOMAIN/health"
curl -fsS "https://$DOMAIN/telegraph.yaml" | sha256sum

echo "==> Firewall"
ufw allow OpenSSH > /dev/null
ufw allow 80/tcp > /dev/null
ufw allow 443/tcp > /dev/null
ufw --force enable > /dev/null || true

echo "OK: miner live at https://$DOMAIN"
echo "Next: update telegraph.yaml base_url to https://$DOMAIN and recompute its SHA-256 (see HOST-SETUP.md step 5)."
