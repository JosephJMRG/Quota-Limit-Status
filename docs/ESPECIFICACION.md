# Especificación — Page-QuotaLimit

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
- Comportamiento lote:
  - Se agregan las IPs válidas no duplicadas.
  - Duplicadas (existentes o repetidas en el lote) se **omiten**.
  - Se muestra resumen: agregadas N / omitidas M y cuáles.
  - Se hace **highlight** temporal en la lista sobre las IPs existentes que colisionaron (scroll a la primera).
  - Líneas inválidas: se reportan y se omiten; se agregan las válidas (comportamiento tolerante). *Confirmar si se prefiere “todo o nada”.*
- Nota y tag se aplican al lote completo.

### RF-03 Detección de IP pública
- Botón **“Detectar IP pública”**: consulta IP pública y la coloca en el campo (no guarda).
- Botón **“Detectar y agregar”**: consulta IP pública y la agrega directo con tag/nota actuales.
- Selector `IPv4/IPv6` (por defecto IPv4).
- Si la IP detectada ya existe: no duplicar; highlight en la existente.
- Si falla la consulta: mensaje inline, no rompe UI.
- Implementación en cliente (fetch a endpoint público con timeout); la persistencia ocurre solo al agregar.

### RF-04 Edición
- Editar IP, nota y/o tag.
- Validar formato; si la IP editada colisiona con otra existente → rechazar y resaltar la colisionada.

### RF-05 Borrado
- Botón `x` sutil por fila. **Sin confirmación**. Elimina el registro.

### RF-06 Contadores y estados
- `Consumed`: countdown hasta el próximo reset diario a las **21:00:00** en la zona horaria configurada.
  - Si `ahora < hoy 21:00 tz` → objetivo = hoy 21:00.
  - Si `ahora >= hoy 21:00 tz` → objetivo = mañana 21:00.
- `200k`: countdown de **5 horas** desde `cooldown_started_at`.
- `Unknown`: sin contador.
- Al llegar a 0: el registro pasa a **Verde (Reiniciado/Disponible)**. **No se elimina**.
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
- **Portabilidad:** Python 3 stdlib (preferido) o Node; sin dependencias pesadas.
- **Mantenibilidad:** código modular (server/web separados).

## 6. Modelo de datos

### Tabla `ips`
| campo | tipo | nota |
|---|---|---|
| id | TEXT PK | UUID |
| ip | TEXT UNIQUE NOT NULL | IPv4 o IPv6 normalizada |
| tag | TEXT NOT NULL | `Consumed` \| `200k` \| `Unknown` |
| note | TEXT NOT NULL DEFAULT '' | máx 14 chars |
| cooldown_started_at | TEXT NULL | ISO UTC; inicio cooldown (marca/manual) |
| created_at | TEXT NOT NULL | ISO UTC |
| updated_at | TEXT NOT NULL | ISO UTC |

### Tabla `settings`
| key | value (ejemplo) |
|---|---|
| tz | `Etc/GMT+3` (default, GMT-3 fijo) |
| yellow_threshold_min | `120` |
| consumed_reset_time | `21:00` |

## 7. Reglas de normalización
- IPv4: validar octetos 0-255.
- IPv6: normalizar forma canónica (stdlib `ipaddress` / equivalente JS).
- Duplicado se compara por forma normalizada.
- Nota: trim; máximo 14 caracteres (cortar o rechazar; definir en implementación: rechazar con mensaje).

## 8. Casos borde
- IP inválida / vacía.
- Duplicada en alta individual o dentro del lote.
- Lote mezcla válidas, inválidas y duplicadas.
- Cambio de zona horaria con contadores activos.
- Cruce de 21:00 (Consumed pasa a Verde) durante la sesión.
- 200k cumple 5 h durante la sesión.
- Reloj del servidor/cliente desfasado (se usa hora del servidor en API; UI recalcula con delta).
- DB vacía / corrupta (init seguro).
- Token expirado → forzar re-login.

## 9. Fuera de alcance (YAGNI)
- Multiusuario, roles, auditoría.
- Sync P2P.
- Detección automática del límite por integración con proveedor.
- HTTPS nativo en la app (usar proxy/túnel si se requiere).
