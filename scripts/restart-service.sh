#!/usr/bin/env bash
# Reinicia el servicio para aplicar cambios de .env (contraseña/JWT/puerto).
# Uso: ./scripts/restart-service.sh
set -euo pipefail

SERVICE_NAME="${SERVICE_NAME:-page-quotalimit}"

if command -v systemctl >/dev/null 2>&1; then
  if systemctl --user list-unit-files | grep -q "^${SERVICE_NAME}"; then
    systemctl --user daemon-reload
    systemctl --user restart "${SERVICE_NAME}.service"
    systemctl --user --no-pager --full status "${SERVICE_NAME}.service" | sed -n '1,20p'
    echo "OK: servicio ${SERVICE_NAME} reiniciado (user)."
    exit 0
  fi
  if systemctl list-unit-files | grep -q "^${SERVICE_NAME}"; then
    sudo systemctl daemon-reload
    sudo systemctl restart "${SERVICE_NAME}.service"
    sudo systemctl --no-pager --full status "${SERVICE_NAME}.service" | sed -n '1,20p'
    echo "OK: servicio ${SERVICE_NAME} reiniciado (system)."
    exit 0
  fi
fi

echo "No se encontró unidad systemd '${SERVICE_NAME}'." >&2
echo "Si corres el proceso a mano, detenlo y vuelve a ejecutar: python3 server/app.py" >&2
exit 1
