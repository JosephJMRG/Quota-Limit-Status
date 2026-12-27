# Especificación — Page-QuotaLimit

| Campo | Valor |
|---|---|
| Proyecto | Page-QuotaLimit |
| Versión doc | 1.1 |

## 1. Contexto
Herramienta personal para llevar control de IPs públicas cuyo “Free Limit”/cuota se agotó al rotar IPs (reinicio de router). Se necesita saber cuándo vuelven a estar disponibles.

## 2. Objetivos
- Registrar IPs (IPv4/IPv6) con estado de cuota.
- Mostrar tiempo restante para recuperar disponibilidad.
- Compartir estado desde servidor (droidian) accesible en red/Internet.
- Operación simple, rápida en móvil.

## 3. Usuarios y acceso
- Usuario único (dueño). Sin multiusuario.
- Acceso protegido por **contraseña**. El backend emite un **JWT** tras login.
- La contraseña y el secreto JWT se configuran en `.env` (placeholders en repo; valores reales solo en servidor).

## 4. Requisitos funcionales

### RF-01 Listado y dashboard
- Mostrar dashboard con contadores: `Total`, `Consumed`, `200k`, `Unknown`.
- Mostrar lista de IPs en subsecciones/columnas lógicas:
  - **Rojo**: límite alcanzado, falta mucho (> umbral).
  - **Amarillo**: pronto a refrescar (<= umbral y > 0).
  - **Verde**: reiniciado/disponible (contador cumplido) o sin cooldown activo.

### RF-02 Alta de IP
- Formulario: IP (texto/textarea), nota (máx 14 chars), tag (`Consumed|200k|Unknown`).
- Alta individual o **múltiple**: una IP por línea; se ignoran líneas vacías y espacios.
- Formato de línea (compatible hacia atrás):
  - `IP` (línea simple).
  - `IP - Limit reached - HH:MM` o `IP - Not Limit reached - HH:MM` (separador `-` o `|`, sin distinguir mayúsculas).
  - `HH:MM` es la **hora del reloj a la que se registró que esa IP entró en límite**, no tiempo restante; se recibe en hora local de la zona configurada y se guarda en UTC en `limit_reached_at` (ver §7).
  - Si la línea trae estado sin `HH:MM`: `limit_reached_at = now`. Si trae `HH:MM` sin estado: se asume `Limit reached`. `HH:MM` inválido: se reporta y omite esa línea.
  - Línea simple sin estado ni hora: conserva el comportamiento anterior (`limit_reached = 1`, `limit_reached_at = now`).
- Comportamiento lote:
  - Se agregan las IPs válidas no duplicadas.
  - Duplicadas (existentes o repetidas en el lote) se **omiten**.
  - Se muestra resumen: agregadas N / omitidas M y cuáles.
  - Se hace **highlight** temporal en la lista sobre las IPs existentes que colisionaron (scroll a la primera).
  - Líneas inválidas: se reportan y se omiten; se agregan las válidas (comportamiento tolerante, **decisión aceptada**, no “todo o nada”).
- Nota y tag se aplican al lote completo.

### RF-03 Detección de IP pública
- Botón **“Detectar IP pública”**: consulta IP pública y la coloca en el campo (no guarda).
- Botón **“Detectar y agregar”**: consulta IP pública y la agrega directo con tag/nota actuales.
- Selector `IPv4/IPv6` (por defecto IPv4).
- Si la IP detectada ya existe: no duplicar; highlight en la existente.
- Si falla la consulta: mensaje inline, no rompe UI.
- Implementación en cliente (fetch a endpoint público con timeout); la persistencia ocurre solo al agregar.

### RF-04 Edición
- Editar IP, nota, tag y estado de límite (`limit_reached`).
- Acción manual para pasar una IP activa a `Limit reached` (con `HH:MM` opcional del registro, por defecto ahora) o volver a `Not Limit reached` (conservando `limit_reached_at` como dato informativo).
- Validar formato y duplicados igual que en alta; si la IP editada colisiona con otra existente → rechazar y resaltar la colisionada.

### RF-05 Borrado
- Botón `x` sutil por fila. **Sin confirmación**. Elimina el registro.
- **Auto-borrado en Verde**: cuando una IP lleva en estado Verde más de `green_auto_delete_hours` (configurable, por defecto **2 horas**), se elimina automáticamente de la tabla. `0` desactiva el auto-borrado.
  - Referencia de "tiempo en verde": para cooldowns vencidos (`Consumed`/`200k`) se usa el fin del cooldown (`ends_at`); para registros sin cooldown activo (`limit_reached=0`/`Unknown`) se usa `updated_at`/`limit_reached_at`.

### RF-06 Contadores y estados
- Si `limit_reached = 0` (`Not Limit reached`) o `tag = Unknown`: sin contador (Verde / `—`). El campo `limit_reached_at` se conserva y se muestra como dato informativo (“registrado a las HH:MM”).
- `Consumed` con `limit_reached = 1`: countdown hasta el **primer reset 21:00:00** (zona configurada) que ocurre **desde `limit_reached_at`** (momento en que se marcó la IP).
  - El fin se ancla al registro: si se marcó antes de las 21:00, vence a las 21:00 de ese mismo día; si se marcó a las 21:00 o después, vence a las 21:00 del día siguiente.
  - Al llegar a 0 la IP pasa a **Verde** y **permanece en Verde** (no se reinicia el cooldown al día siguiente) hasta que el usuario la marque de nuevo como limitada o la elimine.
- `200k` con `limit_reached = 1`: countdown de **5 horas** desde `limit_reached_at`.
- Al llegar a 0: el registro pasa a **Verde (Reiniciado/Disponible)**. **No se elimina por el cooldown** ni se borra `limit_reached_at`; puede ser eliminado manualmente o por la regla de auto-borrado en verde (RF-05).
- Umbral Amarillo: por defecto **120 minutos (2 h)** antes del fin del cooldown; configurable.
  - Rojo: restante > umbral.
  - Amarillo: 0 < restante <= umbral.
  - Verde: restante <= 0 o sin cooldown.

### RF-07 Refresco
- Auto-refresco cada **5 segundos** (recalcula contadores/estados; puede reconsultar `/api/state` o recalcular localmente con reloj).
- Botón **“Actualizar ahora”** (reconsulta estado del servidor).

### RF-08 Configuración
- Zona horaria configurable. Por defecto: **GMT-3 fijo** (offset `-03:00`, equivalente `Etc/GMT+3`).
- Debe permitir elegir **todas** las zonas disponibles: IANA (ej. `America/Santiago`), UTC, GMT, offsets.
- Al cambiar zona horaria: se recalculan y re-renderizan todas las IPs/contadores.
- Umbral Amarillo configurable (minutos/horas; default 2 h).

### RF-09 Persistencia
- Server-side. Base de datos SQLite en `data/quota.db`.
- Nada dependiente de localStorage para los datos (localStorage solo opcional para token de sesión).

### RF-10 Responsive
- Usable en Brave y Firefox, escritorio y móvil.
- Filas compactas, altura uniforme, ~14 filas visibles con scroll.

## 5. Requisitos no funcionales
- **Disponibilidad:** servicio 24/7 en droidian (systemd/servicio).
- **Rendimiento:** lista pequeña (decenas/cientos de IPs), sin paginación necesaria.
- **Seguridad:** auth JWT, password en `.env`, CORS restringido, rate-limit login.
- **Portabilidad:** Node.js >=22.13 con módulos integrados (sin dependencias npm obligatorias para el MVP; persistencia con 
ode:sqlite).
- **Mantenibilidad:** código modular (server/web separados).

## 6. Modelo de datos

### Tabla `ips`
| campo | tipo | nota |
|---|---|---|
| id | TEXT PK | UUID |
| ip | TEXT UNIQUE NOT NULL | IPv4 o IPv6 normalizada |
| tag | TEXT NOT NULL | `Consumed` \| `200k` \| `Unknown` |
| note | TEXT NOT NULL DEFAULT '' | máx 14 chars |
| limit_reached | INTEGER NOT NULL DEFAULT 1 | `Limit reached` = 1, `Not Limit reached` = 0 |
| limit_reached_at | TEXT NULL | ISO UTC; instante en que se registró el límite |
| created_at | TEXT NOT NULL | ISO UTC |
| updated_at | TEXT NOT NULL | ISO UTC |

Aún no hay implementación ni migración: cambio limpio de especificación al modelo `limit_reached` + `limit_reached_at`.

### Tabla `settings`
| key | value (ejemplo) |
|---|---|
| tz | `Etc/GMT+3` (default, GMT-3 fijo) |
| yellow_threshold_min | `120` |
| consumed_reset_time | `21:00` |
| green_auto_delete_hours | `2` |

## 7. Reglas de normalización
- IPv4: validar octetos 0-255.
- IPv6: normalizar forma canónica (stdlib `ipaddress` / equivalente JS).
- Duplicado se compara por forma normalizada.
- Nota: trim; máximo 14 caracteres (cortar o rechazar; definir en implementación: rechazar con mensaje).
- `HH:MM`: validar `00:00`–`23:59`; se recibe en hora local de la zona configurada (default `Etc/GMT+3`, GMT-3 fijo), se asocia a la fecha actual del servidor y se convierte a UTC para guardar en `limit_reached_at`. Si ese instante queda en el futuro respecto a `server_now`, se interpreta como el día anterior (registro de una hora ya pasada).

## 8. Casos borde
- IP inválida / vacía.
- Duplicada en alta individual o dentro del lote.
- Lote mezcla válidas, inválidas y duplicadas; líneas con `HH:MM` inválido se reportan y omiten, agregando las válidas.
- Lote con líneas `IP - Limit reached - HH:MM` / `IP - Not Limit reached - HH:MM` (o `|`), estado sin `HH:MM`, y `HH:MM` sin estado.
- Múltiples rotaciones de IP en un mismo día: cada IP conserva su propia hora registrada y estado.
- `HH:MM` local cae en el futuro respecto a `server_now` → se asocia al día anterior.
- `Not Limit reached` o `Unknown` con `limit_reached_at` presente → sin contador, hora visible como dato informativo.
- Cambio manual de estado a `Limit reached` (`HH:MM` opcional, por defecto ahora) y vuelta a `Not Limit reached`, con la misma validación de IP/duplicados.
- Cambio de zona horaria con contadores activos.
- Cruce de 21:00 (Consumed pasa a Verde) durante la sesión y **no vuelve a Rojo** al día siguiente (queda Verde hasta nueva marca).
- 200k cumple 5 h desde `limit_reached_at` durante la sesión.
- Reloj del servidor/cliente desfasado (se usa hora del servidor en API; UI recalcula con delta).
- DB vacía / corrupta (init seguro).
- Token expirado → forzar re-login.

## 9. Fuera de alcance (YAGNI)
- Multiusuario, roles, auditoría.
- Sync P2P.
- Detección automática del límite por integración con proveedor.
- HTTPS nativo en la app (usar proxy/túnel si se requiere).
