#!/usr/bin/env bash
# Plantilla de instalación del servicio (droidian / systemd --user).
# REVISA y AJUSTA rutas antes de ejecutar.
set -euo pipefail

SERVICE_NAME="${SERVICE_NAME:-page-quotalimit}"
APP_DIR="${APP_DIR:-$HOME/services/Page-QuotaLimit}"
NODE_BIN="${NODE_BIN:-$(command -v node || true)}"
UNIT_DIR="$HOME/.config/systemd/user"
UNIT_FILE="$UNIT_DIR/${SERVICE_NAME}.service"

echo "==> Instalando servicio ${SERVICE_NAME}"
echo "    APP_DIR=${APP_DIR}"
echo "    NODE_BIN=${NODE_BIN}"

if [ ! -d "$APP_DIR" ]; then
  echo "ERROR: no existe APP_DIR: $APP_DIR" >&2
  exit 1
fi
if [ -z "$NODE_BIN" ] || [ ! -x "$NODE_BIN" ]; then
  echo "ERROR: no se encontró node en PATH. Instala Node.js >=22.13 y/o define NODE_BIN." >&2
  exit 1
fi
if [ ! -f "$APP_DIR/.env" ]; then
  echo "ERROR: falta $APP_DIR/.env (copia .env.example y define valores reales; .env.example es la plantilla versionable de la raíz)." >&2
  exit 1
fi

mkdir -p "$UNIT_DIR"
cat > "$UNIT_FILE" <<EOF
[Unit]
Description=Page-QuotaLimit (ocq.jmrg.cl)
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
WorkingDirectory=${APP_DIR}
EnvironmentFile=${APP_DIR}/.env
ExecStart=${NODE_BIN} server/app.js
Restart=always
RestartSec=3

[Install]
WantedBy=default.target
EOF

systemctl --user daemon-reload
systemctl --user enable --now "${SERVICE_NAME}.service"
systemctl --user --no-pager --full status "${SERVICE_NAME}.service" | sed -n '1,20p'

echo "OK: instalado. Habilita linger si quieres que sobreviva logout:"
echo "    loginctl enable-linger $USER"