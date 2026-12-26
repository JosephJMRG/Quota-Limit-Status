#!/usr/bin/env bash
# Plantilla de instalación del servicio (droidian / systemd --user).
# REVISA y AJUSTA rutas antes de ejecutar.
set -euo pipefail

SERVICE_NAME="${SERVICE_NAME:-page-quotalimit}"
APP_DIR="${APP_DIR:-$HOME/services/Page-QuotaLimit}"
PYTHON_BIN="${PYTHON_BIN:-/usr/bin/python3}"
UNIT_DIR="$HOME/.config/systemd/user"
UNIT_FILE="$UNIT_DIR/${SERVICE_NAME}.service"

echo "==> Instalando servicio ${SERVICE_NAME}"
echo "    APP_DIR=${APP_DIR}"
echo "    PYTHON_BIN=${PYTHON_BIN}"

if [ ! -d "$APP_DIR" ]; then
  echo "ERROR: no existe APP_DIR: $APP_DIR" >&2
  exit 1
fi
if [ ! -f "$APP_DIR/.env" ]; then
  echo "ERROR: falta $APP_DIR/.env (copia .env.example y define valores reales)." >&2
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
ExecStart=${PYTHON_BIN} server/app.py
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
