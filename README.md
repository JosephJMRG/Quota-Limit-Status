# Page-QuotaLimit (ocq.jmrg.cl)

Aplicación web para registrar IPs públicas con cuota agotada y ver cuánto falta para que vuelvan a estar disponibles. Persistencia **en servidor** (droidian), acceso por contraseña (JWT).

- URL prevista: `http://ocq.jmrg.cl:1715/` (DNS-only + DDNS)
- Puerto interno/externo: `1715` (por defecto; configurable por env)
- Versión de especificación: **v1.1** (doc 1.1)
- Estado: documentación/planning. **No desplegado por este paquete.**

## Qué hace

- Registra IPs públicas **IPv4 e IPv6** con tag (`Consumed`, `200k`, `Unknown`) y nota corta (máx 14 caracteres).
- Alta manual o por detección de IP pública (“Detectar IP pública” / “Detectar y agregar”).
- Alta múltiple: varias IPs a la vez (una por línea). Acepta líneas simples (`IP`) o con estado y hora registrada: `IP - Limit reached - HH:MM` / `IP - Not Limit reached - HH:MM` (separador `-` o `|`, sin distinguir mayúsculas). Las duplicadas se omiten con aviso + highlight en la lista.
- Cada IP guarda `limit_reached` (`Limit reached` = 1, `Not Limit reached` = 0) y `limit_reached_at` (hora registrada ISO UTC a la que se detectó el límite; **hora del reloj, no tiempo restante**). Esto permite dar de alta IPs ya comprometidas conservando su hora.
- Dashboard: total, Consumed, 200k, Unknown.
- Lista en 3 subsecciones por estado: **Rojo** (límite alcanzado, falta mucho), **Amarillo** (pronto a refrescar), **Verde** (reiniciado/disponible). Las IPs no se borran al vencer: pasan a Verde.
- Contadores:
  - `Consumed` con `Limit reached`: cuenta regresiva hasta el **primer reset 21:00** (zona configurada, por defecto **GMT-3 fijo**) contado desde la hora en que se marcó la IP. Al vencer queda en **Verde** y no se reinicia al día siguiente (hay que volver a marcarla como limitada).
  - `200k` con `Limit reached`: cuenta regresiva de **5 horas** desde la hora registrada del límite.
  - `Not Limit reached` o `Unknown`: sin contador (Verde / `-`); `limit_reached_at` se conserva como dato informativo ("registrado a las HH:MM").
- Cambio manual de estado: una IP activa puede pasarse a `Limit reached` (con `HH:MM` opcional del registro, por defecto ahora) o volver a `Not Limit reached`.
- Umbral "Amarillo": **2 horas** por defecto (configurable).
- Auto-borrado en verde: una IP en **Verde** se elimina automáticamente tras **2 horas** (configurable; `0` desactiva).
- Zona horaria configurable (todas las zonas IANA/UTC/GMT/offset disponibles). Al cambiar, se recalculan todas las IPs.
- Auto-refresco cada **5 s** + botón "Actualizar ahora".
- Borrado con `x` sutil (sin confirmación). Edición de IP/nota/tag/estado.
- Responsive (Brave/Firefox, escritorio y móvil). ~14 filas visibles con scroll.

## Estructura

```
Page-QuotaLimit/
  README.md
  .env.example          # plantilla versionable (sin secretos)
  .env                  # configuración real (excluido del repo); el usuario define valores reales
  .gitignore
  docs/
    ESPECIFICACION.md   # requisitos y modelo
    API.md              # contrato REST
    DESPLIEGUE.md       # droidian + Cloudflare/DDNS + operación
  scripts/
    restart-service.sh  # reinicia servicio (aplica nuevo .env)
    install-service.sh  # plantilla de instalación del servicio
  server/               # (a implementar) backend Node.js (node:sqlite) + SQLite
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

## Control de versiones

- Regla de versionado: se incrementa el minor en `+0.1` (v1.0 → **v1.1**, `Versión doc | 1.1`). Cuando el minor llega a `X.10` se suma 1 a la parte entera y el minor vuelve a `0` (secuencia `1.8 → 1.9 → 1.10 → 2.0`, nunca `1.9 → 1.10` como decimal). Aplica a la versión de estos documentos y a la versión de especificación de este README.

## Supuestos / pendientes de confirmar

- Node.js >=22.13 en droidian (confirmado instalado; verificar versión).
- Nombre del servicio systemd y ruta de instalación en droidian (plantilla en `scripts/install-service.sh`).
- Puerto externo igual a `1715` (o distinto al interno) - confirmar en router.
- Lista de zonas horarias: se embebe lista IANA completa + opciones UTC/GMT/offset.
- Alta por lote: nota y tag se aplican a todo el lote; líneas inválidas se reportan y se omiten (se agregan las válidas). **Decisión aceptada** (no "todo o nada").
- "GMT-3 fijo" por defecto es un offset fijo (-03:00), no el horario legal estacional de Chile; se puede elegir `America/Santiago` en el selector.
