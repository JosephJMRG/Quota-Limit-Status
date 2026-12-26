# API — Page-QuotaLimit

Base: `http://<host>:1715`
Formato: JSON (`Content-Type: application/json`)
Auth: `Authorization: Bearer <jwt>` en endpoints protegidos.

## Auth

### POST /api/login
Request:
```json
{ "password": "<REDACTED:credential>"token": "<REDACTED:credential>", "expires_in_hours": 720 }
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
      "ip": "181.42.153.37",
      "tag": "Consumed",
      "note": "router",
      "cooldown_started_at": "2026-12-26T17:55:00Z",
      "created_at": "2026-12-26T17:55:00Z",
      "updated_at": "2026-12-26T17:55:00Z"
    }
  ]
}
```

## IPs

### POST /api/ips
Crea una o varias IPs.

Request (una):
```json
{ "ip": "181.42.153.37", "tag": "Consumed", "note": "casa" }
```

Request (lote):
```json
{ "ips": ["181.42.153.37", "2001:db8::1"], "tag": "200k", "note": "lote1" }
```

Response 200:
```json
{
  "added": [ { "id": "...", "ip": "181.42.153.37", "tag": "Consumed", "note": "casa" } ],
  "skipped_duplicates": [ { "ip": "1.2.3.4", "existing_id": "..." } ],
  "invalid": [ { "ip": "999.1.1.1", "reason": "invalid_ip" } ]
}
```
Notas:
- 200 aunque haya omitidas/inválidas (resultado parcial). 400 solo si el payload es inválido.
- La comparación de duplicados usa IP normalizada.
- `cooldown_started_at` se setea al crear para `Consumed` y `200k`; `Unknown` puede ser null.

### PUT /api/ips/:id
Request:
```json
{ "ip": "181.42.153.37", "tag": "Consumed", "note": "editada" }
```
Response 200: objeto IP actualizado.
Errores: `404` no existe, `409` duplicada (`{ "error":"duplicate", "existing_id":"..." }`), `400` inválida.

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