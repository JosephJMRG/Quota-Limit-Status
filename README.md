# Page-QuotaLimit (ocq.jmrg.cl)

Aplicación web para registrar IPs públicas con cuota agotada y ver cuánto falta para que vuelvan a estar disponibles. Persistencia **en servidor** (droidian), acceso por contraseña (JWT).

- URL prevista: `http://ocq.jmrg.cl:1715/` (DNS-only + DDNS)
- Puerto interno/externo: `1715` (por defecto; configurable por env)
- Estado: documentación/planning. **No desplegado por este paquete.**

## Qué hace

- Registra IPs públicas **IPv4 e IPv6** con tag (`Consumed`, `200k`, `Unknown`) y nota corta (máx 14 caracteres).
- Alta manual o por detección de IP pública (“Detectar IP pública” / “Detectar y agregar”).
- Alta múltiple: varias IPs a la vez (una por línea). Las duplicadas se omiten con aviso + highlight en la lista.
- Dashboard: total, Consumed, 200k, Unknown.
- Lista en 3 subsecciones por estado: **Rojo** (límite alcanzado, falta mucho), **Amarillo** (pronto a refrescar), **Verde** (reiniciado/disponible). Las IPs no se borran al vencer: pasan a Verde.
- Contadores:
  - `Consumed`: cuenta regresiva hasta el reset diario **21:00** en la zona horaria configurada (por defecto **GMT-3 fijo**, offset -03:00).
  - `200k`: cuenta regresiva de **5 horas** desde que se marcó.
  - `Unknown`: sin contador.
- Umbral “Amarillo”: **2 horas** por defecto (configurable).
- Zona horaria configurable (todas las zonas IANA/UTC/GMT/offset disponibles). Al cambiar, se recalculan todas las IPs.
- Auto-refresco cada **5 s** + botón “Actualizar ahora”.
- Borrado con `x` sutil (sin confirmación). Edición de IP/nota/tag.
- Responsive (Brave/Firefox, escritorio y móvil). ~14 filas visibles con scroll.

## Estructura

```
Page-QuotaLimit/
  README.md
  .env.example          # plantilla (sin secretos)
  .env                  # SOLO placeholders; el usuario define valores reales
  .gitignore
  docs/
    ESPECIFICACION.md   # requisitos y modelo
    API.md              # contrato REST
    DESPLIEGUE.md       # droidian + Cloudflare/DDNS + operación
  scripts/
    restart-service.sh  # reinicia servicio (aplica nuevo .env)
    install-service.sh  # plantilla de instalación del servicio
  server/               # (a implementar) backend Python stdlib + SQLite
  web/                  # (a implementar) frontend modular HTML/CSS/JS
  data/                 # (runtime) quota.db
```

## Seguridad (importante)

- El servicio queda **expuesto a Internet** (DNS + puerto directo). No publicar sin contraseña fuerte.
- La contraseña/JWT se definen en `.env` (el repo solo trae placeholders). **Nunca** commitear secretos.
- `scripts/restart-service.sh` reinicia el servicio para que la nueva contraseña/JWT del `.env` quede activa.
- Riesgo residual: superficie pública. Recomendado: contraseña fuerte, firewall, y considerar Cloudflare proxy/túnel si más adelante se quiere HTTPS/WAF (ver docs).

## Operación rápida (cuando esté implementado)

```bash
cp .env.example .env   # editar valores reales
# instalar/activar servicio (ver docs/DESPLIEGUE.md)
./scripts/restart-service.sh
```

## Documentación

- [docs/ESPECIFICACION.md](docs/ESPECIFICACION.md)
- [docs/API.md](docs/API.md)
- [docs/DESPLIEGUE.md](docs/DESPLIEGUE.md)

## Supuestos / pendientes de confirmar

- Python 3 disponible en droidian (stack propuesto: Python stdlib + sqlite3). Si no, fallback a Node.
- Nombre del servicio systemd y ruta de instalación en droidian (plantilla en `scripts/install-service.sh`).
- Puerto externo igual a `1715` (o distinto al interno) — confirmar en router.
- Lista de zonas horarias: se embebe lista IANA completa + opciones UTC/GMT/offset.
- Alta por lote: nota y tag se aplican a todo el lote; líneas inválidas se reportan y se omiten (se agregan las válidas). Confirmar si se prefiere “todo o nada”.
- “GMT-3 fijo” por defecto es un offset fijo (-03:00), no el horario legal estacional de Chile; se puede elegir `America/Santiago` en el selector.
