# API — Page-QuotaLimit

| Campo | Valor |
|---|---|
| Proyecto | Page-QuotaLimit |
| Versión doc | 1.1 |

Base: `http://<host>:1715`
Formato: JSON (`Content-Type: application/json`)
Auth: `Authorization: Bearer <jwt>` en endpoints protegidos.

## Auth

### POST /api/login
Request:
```json
{ "password": "<REDACTED:credential>" }
```

Response 200:
```json
{ "token": "<REDACTED:credential>", "expires_in_hours": 720 }
```
Errores: `401` contraseña incorrecta, `429` rate-limit.

## Estado

### GET /api/state
Devuelve estado completo (para carga inicial y “Actualizar ahora”).

Response 200:
```json
{
  "server_now": "2026-12-26T18:00:00Z",
  "settings": {
    "tz": "Etc/GMT+3",
    "yellow_threshold_min": 120,
    "consumed_reset_time": "21:00"
  },
  "ips": [
    {
      "id": "uuid",
      "ip": "181.42.153.89",
      "tag": "Consumed",
      "note": "router",
      "limit_reached": 1,
      "limit_reached_at": "2026-12-26T05:51:00Z",
      "created_at": "2026-12-26T05:51:00Z",
      "updated_at": "2026-12-26T05:51:00Z"
    },
    {
      "id": "uuid2",
      "ip": "181.42.153.37",
      "tag": "Consumed",
      "note": "router",
      "limit_reached": 0,
      "limit_reached_at": "2026-12-26T06:22:00Z",
      "created_at": "2026-12-26T06:22:00Z",
      "updated_at": "2026-12-26T06:22:00Z"
    }
  ]
}
```
Notas:
- `limit_reached`: `1` = `Limit reached`, `0` = `Not Limit reached`.
- `limit_reached_at`: instante ISO UTC en que se registró el límite (derivado de `HH:MM` en hora local de la zona configurada; no es tiempo restante). Se conserva aunque `limit_reached = 0` o `tag = Unknown`, como dato informativo.

## IPs

### POST /api/ips
Crea una o varias IPs. `limit_reached` y `limit_reached_at` son opcionales.

Request (una):
```json
{ "ip": "181.42.153.89", "tag": "Consumed", "note": "casa", "limit_reached": 1, "limit_reached_at": "02:51" }
```

Request (lote, formato de texto con hora registrada por IP):
```json
{
  "ips": [
    "181.42.153.89 - Limit reached - 02:51",
    "181.42.153.12 - 02:56",
    "181.42.153.66 - 02:59",
    "181.42.153.116 - 03:03",
    "181.42.153.217 - 03:05",
    "181.42.153.170 - 03:11",
    "181.42.153.37 - Not Limit reached - 03:22"
  ],
  "tag": "Consumed",
  "note": "lote1"
}
```
Las horas `02:51`, `02:56`, `02:59`, `03:03`, `03:05`, `03:11`, `03:22` son **las horas del reloj a las que se registró que cada IP entró en límite** en un mismo día de rotaciones, no tiempo restante. Las líneas con solo `HH:MM` se asumen `Limit reached`. El lote también admite líneas simples (`"181.42.153.37"` o `"2001:db8::1"`) y entradas por línea como objetos `{ "ip", "limit_reached", "limit_reached_at" }` (aceptando `HH:MM` local o ISO UTC).

Response 200:
```json
{
  "added": [ { "id": "...", "ip": "181.42.153.89", "tag": "Consumed", "note": "casa", "limit_reached": 1, "limit_reached_at": "2026-12-26T05:51:00Z" } ],
  "skipped_duplicates": [ { "ip": "1.2.3.4", "existing_id": "..." } ],
  "invalid": [ { "ip": "999.1.1.1", "reason": "invalid_ip" } ]
}
```
Notas:
- 200 aunque haya omitidas/inválidas (resultado parcial): las inválidas se reportan y omiten, se agregan las válidas. 400 solo si el payload es inválido.
- La comparación de duplicados usa IP normalizada; `tag` y `note` del request se aplican a todo el lote.
- Formato de línea: separador `-` o `|`, sin distinguir mayúsculas (`IP`, `IP - Limit reached - HH:MM`, `IP - Not Limit reached - HH:MM`). Sin `HH:MM`, `limit_reached_at = now`; con `HH:MM` sin estado, se asume `Limit reached`; línea simple sin estado ni hora conserva el comportamiento anterior (`limit_reached = 1`, `limit_reached_at = now`).
- `HH:MM` se valida `00:00`–`23:59` en hora local de la zona configurada (default `Etc/GMT+3`, GMT-3 fijo), se asocia a la fecha actual del servidor y se convierte a UTC; si el instante queda en el futuro respecto a `server_now`, se interpreta como el día anterior. `HH:MM` inválido se reporta en `invalid` y omite esa línea.
- Cálculo de estado: con `limit_reached = 0` o `tag = Unknown` no hay contador y `limit_reached_at` queda como dato informativo; con `limit_reached = 1`, `Consumed` cuenta hasta el próximo reset 21:00 de la zona configurada y `200k` cuenta `limit_reached_at + 5 horas`.

### PUT /api/ips/:id
Edita IP, nota, tag y estado de límite. Es también la acción de **cambio manual de estado**: enviar `limit_reached: 1` (con `limit_reached_at` / `HH:MM` opcional; por defecto `now`) o `limit_reached: 0` (conserva `limit_reached_at` como dato informativo).

Request:
```json
{ "ip": "181.42.153.37", "tag": "Consumed", "note": "editada", "limit_reached": 1, "limit_reached_at": "03:22" }
```
Response 200: objeto IP actualizado.
Errores: `404` no existe, `409` duplicada (`{ "error":"duplicate", "existing_id":"..." }`), `400` inválida (incluye `HH:MM` fuera de `00:00`–`23:59`). Mismas validaciones de IP, nota y duplicados que en alta.

Nota: modelo de datos v1.1 implementado con `limit_reached` + `limit_reached_at`.

### DELETE /api/ips/:id
Response 200:
```json
{ "deleted": true, "id": "..." }
```
Errores: `404`.

## Settings

### GET /api/settings
Response 200:
```json
{ "tz": "Etc/GMT+3", "yellow_threshold_min": 120, "consumed_reset_time": "21:00" }
```

### PUT /api/settings
Request:
```json
{ "tz": "America/Santiago", "yellow_threshold_min": 120 }
```
Response 200: settings actualizadas.
Notas:
- `tz` debe ser una zona válida (IANA/UTC/GMT/offset soportada por el backend).
- Al cambiar tz no se modifican IPs; el front recalcula con la nueva zona.

## Errores (forma)
```json
{ "error": "code", "message": "humano", "details": {} }
```

## Auth / seguridad
- Todas las rutas `/api/*` excepto `/api/login` requieren JWT válido.
- Token en `Authorization: Bearer`.
- Password/JWT secret en `.env`. Reiniciar servicio tras cambiar `.env` (ver `scripts/restart-service.sh`).

## Endpoints públicos (estáticos)
- `GET /` → `web/index.html`
- `GET /css/*`, `GET /js/*` → assets
(Los assets pueden servirse sin auth o con auth; por simplicidad se recomienda servir assets y proteger `/api/*`. La UI pedirá login para cargar datos.)
