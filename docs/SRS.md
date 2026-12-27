# SRS — Software Requirements Specification
## Page-QuotaLimit (ocq.jmrg.cl)

| Campo | Valor |
|---|---|
| Proyecto | Page-QuotaLimit |
| Versión doc | 1.1 |
| Fecha | 2026-12-26 |
| Estado | Especificado / pendiente implementación |

## 1. Introducción

### 1.1 Propósito
Definir los requisitos de software para una web app que registra IPs públicas con cuota agotada y calcula su disponibilidad según reglas de cooldown.

### 1.2 Alcance
Sistema web cliente-servidor. Backend en droidian (Node.js >=22.13, módulo integrado `node:sqlite` con `DatabaseSync` + SQLite) expuesto en puerto 1715. Frontend modular servido por el mismo backend.

### 1.3 Definiciones
- **IP**: dirección IPv4 o IPv6 pública.
- **Consumed**: tag con reset diario a hora fija.
- **200k**: tag con cooldown de 5 horas.
- **Unknown**: tag sin cooldown.
- **Amarillo**: estado "pronto a refrescar" (restante <= umbral).
- **Reset Consumed**: 21:00:00 en la zona horaria configurada.
- **limit_reached**: estado de límite de la IP (`Limit reached` = 1, `Not Limit reached` = 0).
- **limit_reached_at**: instante ISO UTC en que se registró el límite; derivado de una hora del reloj (`HH:MM`) en hora local de la zona configurada. No es tiempo restante.

## 2. Descripción general

### 2.1 Arquitectura
- **Frontend**: HTML/CSS/JS modular (`web/`), sin bundler.
- **Backend**: Node.js >=22.13 (`server/`), API REST JSON, sirve estáticos; persistencia SQLite vía módulo integrado `node:sqlite` (`DatabaseSync`).
- **DB**: SQLite (`data/quota.db`).
- **Auth**: contraseña en `.env` -> JWT firmado (HMAC) con `JWT_SECRET`.
- **Despliegue**: systemd en droidian; DNS CNAME `ocq.jmrg.cl` -> `josephjmrg.ddns.net` (DNS-only).

### 2.2 Restricciones
- Puerto 1715.
- Sin dependencias pesadas (runtime Node.js y módulos integrados preferidos).
- No secretos en repo.
- Brave/Firefox, móvil/escritorio.

## 3. Requisitos funcionales

### 3.1 Autenticación
- **SRS-AUTH-01**: `POST /api/login` recibe `{password}` y retorna JWT si coincide con `APP_PASSWORD`.
- **SRS-AUTH-02**: Endpoints `/api/*` (excepto login) requieren `Authorization: Bearer <jwt>` válido.
- **SRS-AUTH-03**: JWT inválido/expirado => 401.
- **SRS-AUTH-04**: Rate-limit básico en login (por IP, ventana en memoria).

### 3.2 Gestión de IPs
- **SRS-IP-01**: Crear IP con `ip`, `tag`, `note` y, opcionalmente, `limit_reached` y `limit_reached_at`.
- **SRS-IP-02**: Aceptar IPv4 e IPv6 válidas; normalizar antes de guardar/comparar.
- **SRS-IP-03**: `note` máximo 14 caracteres (rechazar si excede).
- **SRS-IP-04**: `tag` ∈ {Consumed, 200k, Unknown}.
- **SRS-IP-05**: Rechazar duplicado (409) con id de la existente.
- **SRS-IP-06**: Alta por lote (`ips[]`): procesar línea a línea; aceptar líneas simples (`IP`) y `IP - Limit reached - HH:MM` / `IP - Not Limit reached - HH:MM` (separador `-` o `|`, sin distinguir mayúsculas), o entradas con `ip`/`limit_reached`/`limit_reached_at`; agregar válidas no duplicadas; omitir duplicadas e inválidas (incluido `HH:MM` inválido, que se reporta); devolver resumen `{added, skipped_duplicates, invalid}`. Nota y tag del formulario aplican a todo el lote.
- **SRS-IP-07**: Editar IP/nota/tag/estado (`limit_reached`, `limit_reached_at`) por id.
- **SRS-IP-08**: Borrar IP por id (sin confirmación en UI).
- **SRS-IP-09**: Al crear sin estado explícito, registrar `limit_reached = 1` y `limit_reached_at = now (UTC)` (comportamiento v1.0); con `limit_reached = 0`, `limit_reached_at` puede quedar null o conservarse como dato informativo.
- **SRS-IP-10**: Si la línea trae estado sin `HH:MM`, `limit_reached_at = now`; si trae `HH:MM` sin estado, asumir `Limit reached`; si trae `HH:MM` inválido (fuera de `00:00`–`23:59`), reportar y omitir esa línea.
- **SRS-IP-11**: Cambio manual de estado sobre una IP activa: pasar a `Limit reached` con `HH:MM` opcional (por defecto ahora) o volver a `Not Limit reached`; misma validación de IP y duplicados que en alta.

### 3.3 Cálculo de estado
- **SRS-CALC-01**: Hora de referencia: reloj del servidor (`server_now` en `/api/state`); UI calcula delta para mostrar.
- **SRS-CALC-02 (Consumed)**: con `limit_reached = 1`, próximo reset = 21:00:00 en zona configurada. Si hora actual >= reset de hoy, usar día siguiente. `limit_reached_at` se muestra como hora de registro.
- **SRS-CALC-03 (200k)**: con `limit_reached = 1`, fin = `limit_reached_at + 5 horas`.
- **SRS-CALC-04 (`limit_reached = 0` o `Unknown`)**: sin fin/countdown (Verde / `—`); `limit_reached_at` se conserva y muestra como dato informativo (“registrado a las HH:MM”).
- **SRS-CALC-05**: `remaining = end - now`.
- **SRS-CALC-06**: Estado:
  - `GREEN` si `remaining <= 0` o sin cooldown aplicable.
  - `YELLOW` si `0 < remaining <= yellow_threshold`.
  - `RED` si `remaining > yellow_threshold`.
- **SRS-CALC-07**: Al vencer, el registro permanece en estado GREEN y **no reinicia** el cooldown al día siguiente; conserva `limit_reached_at` hasta que el usuario lo cambie o lo elimine.
- **SRS-CALC-08**: Interpretación de `HH:MM`: validar `00:00`–`23:59`; se recibe en hora local de la zona configurada (default `Etc/GMT+3`), se asocia a la fecha actual del servidor y se convierte a UTC para guardar en `limit_reached_at`. Si el instante resultante queda en el futuro respecto a `server_now`, se interpreta como el día anterior.

### 3.4 Configuración
- **SRS-CFG-01**: `tz` configurable; default `Etc/GMT+3` (GMT-3 fijo).
- **SRS-CFG-02**: Aceptar zonas IANA/UTC/GMT/offset válidas.
- **SRS-CFG-03**: `yellow_threshold_min` configurable; default 120.
- **SRS-CFG-04**: Cambio de tz/umbral recalcula estados en UI para todos los registros.
- **SRS-CFG-05**: `green_auto_delete_hours` configurable; default 2. Una IP en GREEN se elimina automáticamente cuando lleva >= ese tiempo en verde (`0` desactiva).

### 3.5 UI
- **SRS-UI-01**: Dashboard con total/Consumed/200k/Unknown.
- **SRS-UI-02**: Formulario alta (textarea multilínea, nota, tag, agregar).
- **SRS-UI-03**: Botones `Detectar IP pública` y `Detectar y agregar` con selector IPv4/IPv6.
- **SRS-UI-04**: Duplicado => highlight temporal + scroll a fila existente.
- **SRS-UI-05**: Lista agrupada en Rojo/Amarillo/Verde, filas compactas, ~14 visibles con scroll.
- **SRS-UI-06**: Auto-refresh cada 5s y botón manual.
- **SRS-UI-07**: Borrado con `x` sin confirmación. Además, auto-borrado configurable de IPs en verde tras `green_auto_delete_hours` (default 2h, 0 desactiva).
- **SRS-UI-08**: Responsive móvil/escritorio; Brave/Firefox.
- **SRS-UI-09**: Mostrar por fila el estado `Limit reached` / `Not Limit reached` y la hora registrada (“registrado a las HH:MM”); sin contador si `limit_reached = 0` o `Unknown`.
- **SRS-UI-10**: Acción de cambio manual de estado en edición (`Limit reached` con `HH:MM` opcional / `Not Limit reached`).

## 4. Requisitos no funcionales
- **SRS-NFR-01 (Disponibilidad)**: servicio 24/7, reinicio automático (Restart=always).
- **SRS-NFR-02 (Seguridad)**: no exponer secretos; `.env` con permisos restrictivos; CORS limitado; rate-limit login.
- **SRS-NFR-03 (Rendimiento)**: manejar 500 IPs sin paginación perceptible (<200ms respuestas locales).
- **SRS-NFR-04 (Persistencia)**: SQLite; datos sobreviven reinicio.
- **SRS-NFR-05 (Portabilidad)**: Node.js >=22.13 con módulos integrados (sin dependencias npm obligatorias para el MVP; persistencia con `node:sqlite`).
- **SRS-NFR-06 (Usabilidad)**: operación principal en <=3 interacciones.

## 5. Modelo de datos

### 5.1 `ips`
```sql
CREATE TABLE IF NOT EXISTS ips (
  id TEXT PRIMARY KEY,
  ip TEXT NOT NULL UNIQUE,
  tag TEXT NOT NULL CHECK(tag IN ('Consumed','200k','Unknown')),
  note TEXT NOT NULL DEFAULT '',
  limit_reached INTEGER NOT NULL DEFAULT 1 CHECK(limit_reached IN (0,1)),
  limit_reached_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
```
`limit_reached`: `1` = `Limit reached`, `0` = `Not Limit reached`. `limit_reached_at`: ISO UTC, instante en que se registró el límite (hora del reloj convertida desde la zona configurada). Aún no hay implementación ni migración: cambio limpio de especificación.

### 5.2 `settings`
```sql
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
```
Valores iniciales: `tz=Etc/GMT+3`, `yellow_threshold_min=120`, `consumed_reset_time=21:00`.

## 6. Interfaces externas

### 6.1 HTTP API
Ver `docs/API.md`.

### 6.2 Detección IP pública (cliente)
- IPv4: `https://api4.ipify.org?format=text` (timeout ~5s).
- IPv6 (opcional): `https://api64.ipify.org?format=text` o equivalente. 
- Fallback: mostrar error inline si falla.

### 6.3 Configuración
Archivo `.env` (ver `.env.example`). Cambios aplican tras reinicio (`scripts/restart-service.sh`).

## 7. Criterios de aceptación
- CA-01: Alta IPv4/IPv6 válida persiste y aparece en lista.
- CA-02: Alta lote mezcla válidas/duplicadas/inválidas => resumen correcto, sin duplicados en DB.
- CA-03: Duplicado provoca highlight de la existente.
- CA-04: Consumed muestra countdown al próximo 21:00 de la zona configurada.
- CA-05: 200k muestra countdown de 5 h desde `limit_reached_at`.
- CA-06: Vencido pasa a Verde, no se borra.
- CA-07: Cambiar zona horaria recalcula todas las filas.
- CA-08: Auto-refresh 5s y botón manual funcionan.
- CA-09: Borrar con `x` elimina y persiste.
- CA-10: Sin JWT, `/api/state` responde 401.
- CA-11: UI usable en viewport móvil.
- CA-12: Alta por lote con `HH:MM` por IP conserva estado y hora registrada de cada una; `HH:MM` se interpreta en hora local de la zona configurada (con ajuste al día anterior si cae en el futuro) y se guarda en UTC; `HH:MM` fuera de `00:00`–`23:59` se reporta y omite esa línea, agregando las válidas.
- CA-13: Con `limit_reached = 0` o `tag = Unknown` no hay contador (Verde / `—`) y `limit_reached_at` se muestra como dato informativo.
- CA-14: Cambio manual de estado a `Limit reached` (`HH:MM` opcional, por defecto ahora) y vuelta a `Not Limit reached` persiste y aplica la misma validación de IP/duplicados.

## 8. Trazabilidad (resumen)
| Regla negocio | Requisitos SRS |
|---|---|
| RN-2 reset 21:00 GMT-3 configurable | SRS-CALC-02, SRS-CFG-01/02/04 |
| RN-3 200k 5h desde hora registrada | SRS-CALC-03 |
| RN-5 amarillo 2h configurable | SRS-CALC-06, SRS-CFG-03 |
| RN-6 no borrar al vencer | SRS-CALC-07 |
| RN-9 estado y hora registrada por IP | SRS-IP-01/09, SRS-CALC-01/04 |
| RN-10 interpretación HH:MM local → UTC | SRS-CALC-08, SRS-IP-10 |
| RN-11 lote tolerante | SRS-IP-06/10 |
| BR-5 sin duplicados | SRS-IP-05/06, SRS-UI-04 |
| BR-7 acceso protegido | SRS-AUTH-01..04 |
| BR-8 alta de IPs comprometidas y cambio manual | SRS-IP-06/10/11, SRS-CALC-02/03/04, SRS-UI-09/10 |

## 9. Pendientes de confirmación
- Node.js >=22.13 en droidian (confirmado instalado; verificar versión).
- Nombre/ruta final del servicio en droidian.
- Puerto externo igual a 1715 o NAT distinto.
- Lista de zonas IANA embebida: OK.
- Lote con líneas inválidas: **decisión aceptada** → omitir inválidas y agregar válidas, reportando cada inválida (no “todo o nada”).