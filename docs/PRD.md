# PRD — Product Requirements Document
## Page-QuotaLimit (ocq.jmrg.cl)

| Campo | Valor |
|---|---|
| Producto | Page-QuotaLimit |
| Versión doc | 1.1 |
| Fecha | 2026-12-26 |
| Dueño | Joseph |
| Plataforma | Web (Brave/Firefox, móvil y escritorio) |

## 1. Visión del producto
Una página web pequeña y rápida para registrar IPs públicas con cuota agotada y ver, de un vistazo, cuáles siguen bloqueadas y cuáles ya se reiniciaron. Persistida en servidor propio (droidian), accesible como `ocq.jmrg.cl`.

## 2. Usuario objetivo
- Persona única que rota IPs reiniciando router y necesita recordar qué IPs están en cooldown.

## 3. Casos de uso / historias

- **HU-1** Como usuario, quiero agregar una IP manualmente con tag y nota para registrarla rápido.
- **HU-2** Como usuario, quiero pegar varias IPs (una por línea) para cargarlas en lote.
- **HU-3** Como usuario, quiero detectar mi IP pública con un botón para no escribirla a mano.
- **HU-4** Como usuario, quiero ver un dashboard con totales para saber el estado general.
- **HU-5** Como usuario, quiero ver cada IP en Rojo/Amarillo/Verde con cuenta regresiva para saber cuándo puedo reusarla.
- **HU-6** Como usuario, quiero que las IPs vencidas pasen a Verde (no se borren) para conservar historial.
- **HU-7** Como usuario, quiero editar una IP/nota/tag si me equivoqué.
- **HU-8** Como usuario, quiero borrar una IP con una `x` sin confirmación.
- **HU-9** Como usuario, quiero cambiar la zona horaria y el umbral Amarillo y que todo se recalcule.
- **HU-10** Como usuario, quiero que la página se actualice sola cada 5s y también tener un botón manual.
- **HU-11** Como usuario, quiero que la app esté protegida por contraseña.
- **HU-12** Como usuario, quiero pegar un lote de IPs ya comprometidas con su estado y hora del reloj en que registré el límite (p. ej. `181.42.153.89 - Limit reached - 02:51`) para no perder el registro de cada rotación del día.
- **HU-13** Como usuario, quiero cambiar manualmente el estado de una IP activa a `Limit reached` (con hora opcional) o volver a `Not Limit reached` si alcanza el límite antes del siguiente reset.

## 4. Funcionalidades (MVP)

### 4.1 Autenticación
- Pantalla/campo de contraseña.
- Login contra `/api/login`; recibe JWT; se guarda en memoria/localStorage de sesión (solo token, no los datos).
- Si token expira o es inválido: volver a pedir login.

### 4.2 Dashboard
- Contadores: `Total`, `Consumed`, `200k`, `Unknown`.
- Resumen de reset Consumed (hora objetivo y/o tiempo global de referencia).
- Botón `Actualizar ahora` + indicador de auto-refresh (5 s).

### 4.3 Alta de IPs
- Textarea para IP(s) (una por línea) + input nota (máx 14) + selector tag (`Consumed`, `200k`, `Unknown`) + botón `Agregar`.
- Botón `Detectar IP pública`: rellena el campo con la IP detectada (no guarda).
- Botón `Detectar y agregar`: detecta y agrega la IP directamente (usa tag/nota actuales).
- Selector `IPv4/IPv6` para la detección (default IPv4).
- Validación: IPv4/IPv6. Normalización antes de comparar.
- Duplicados: no se agregan; se omiten con aviso y highlight en la fila existente.
- Lote: agrega válidas, omite duplicadas e inválidas (se reportan las inválidas, sin “todo o nada”); muestra resumen.
- Formato de línea compatible hacia atrás: `IP`, `IP - Limit reached - HH:MM` o `IP - Not Limit reached - HH:MM` (separador `-` o `|`, sin distinguir mayúsculas). `HH:MM` es la **hora del reloj de registro del límite** para esa IP (no tiempo restante), en hora local de la zona configurada (`00:00`–`23:59`); se asocia a la fecha actual del servidor, se convierte a UTC y, si cae en el futuro respecto a `server_now`, se interpreta como el día anterior.
- Si la línea trae estado sin `HH:MM`, `limit_reached_at = now`; si trae `HH:MM` sin estado, se asume `Limit reached`; `HH:MM` inválido se reporta y omite esa línea. En líneas simples sin estado ni hora se conserva el comportamiento anterior (`Limit reached`, `limit_reached_at = now`).
- Nota y tag del formulario siguen aplicando a todo el lote.

### 4.4 Listado por estado
Subsecciones visibles (mismo listado, agrupado):
- **Rojo** — “Límite alcanzado / mucho tiempo de espera”.
- **Amarillo** — “Pronto a refrescar”.
- **Verde** — “Reiniciado / disponible”.

Cada fila muestra:
- IP
- Nota (máx 14)
- Tag
- Cuenta regresiva (HH:MM:SS) o `—` (Unknown / `Not Limit reached` / Verde)
- Estado de límite (`Limit reached` / `Not Limit reached`)
- Hora registrada del límite (`registrado a las HH:MM`, solo informativa cuando no hay contador)
- Hora de agregado/actualizado (local)
- Acciones: `Editar` (o inline) y `x` borrar

Comportamiento:
- Filas compactas, altura uniforme, contenedor con scroll (~14 filas visibles).
- Duplicado detectado → scroll y highlight temporal (ej. 2 s).
- Borrado inmediato, sin confirmación.

### 4.5 Edición
- Editar IP, nota, tag y estado de límite (`Limit reached` / `Not Limit reached`).
- Acción manual para poner una IP activa en `Limit reached` con `HH:MM` opcional del registro (por defecto ahora), o volver a `Not Limit reached` conservando `limit_reached_at` como dato informativo.
- Guardar / cancelar.
- Misma validación de IP y manejo de duplicado que en alta.

### 4.6 Reglas de cooldown
- `limit_reached = 0` (`Not Limit reached`) o `tag = Unknown`: sin contador (Verde / `—`); `limit_reached_at` se conserva como dato informativo (“registrado a las HH:MM”).
- `Consumed` con `limit_reached = 1`: próximo reset a las 21:00:00 en la zona configurada. Si ya pasó hoy, usa mañana. `limit_reached_at` se muestra como hora de registro.
- `200k` con `limit_reached = 1`: 5 horas desde `limit_reached_at`.
- `Amarillo` cuando restante <= umbral (default 120 min, configurable). `Rojo` cuando > umbral. `Verde` cuando <= 0.
- Al vencer, pasa a Verde sin borrar el registro.

### 4.7 Configuración
- Zona horaria: selector con todas las zonas IANA/UTC/GMT/offset.
- Default: `Etc/GMT+3` (GMT-3 fijo, -03:00).
- Umbral Amarillo: minutos (default 120).
- Al guardar: persiste en servidor y la UI recalcula.

### 4.8 Actualización
- Auto-refresco cada 5 segundos.
- Botón manual “Actualizar ahora”.
- El tick de countdown puede ser local (1s visual) pero el estado fuente se resincroniza cada 5s / al actualizar.

## 5. UX / UI
- Un solo panel, sin navegación compleja.
- Mobile-first / responsive.
- Colores de estado claros: rojo/amarillo/verde (con texto, no solo color).
- Acciones destructivas discretas (`x` pequeña) pero accesibles.
- Mensajes inline (error/éxito/resumen lote).

## 6. Contenido y copy (referencia)
- Título: `IPs con cuota agotada`
- Subtítulo: `Reset Consumed: 21:00 (zona configurable, default GMT-3)`
- Estados: `Límite alcanzado`, `Pronto a refrescar`, `Reiniciado`

## 7. Métricas de éxito (personales)
- Carga útil en < 2 s en red local.
- Agregar una IP en <= 3 interacciones.
- Cero duplicados guardados.
- Contadores coherentes al cambiar zona horaria.

## 8. Fuera de alcance
- Notificaciones push.
- Login multiusuario.
- Import/export CSV (futuro posible, no MVP).
- Detección automática de “Free Limit Reached”.

## 9. Criterios de aceptación del MVP
- [ ] Login con contraseña funciona; sin login no hay acceso a datos.
- [ ] CRUD IP + lote + detección IP pública.
- [ ] Duplicado resalta fila existente.
- [ ] Consumed/200k/Unknown con reglas correctas.
- [ ] Rojo/Amarillo/Verde correcto; vencidas pasan a Verde.
- [ ] Alta por lote backward-compatible con `IP - Limit reached - HH:MM` / `IP - Not Limit reached - HH:MM`: cada IP conserva su estado y hora registrada (hora del reloj, no tiempo restante); `HH:MM` en hora local de la zona configurada con ajuste al día anterior si cae en el futuro; inválidas se reportan y omiten.
- [ ] Con `Not Limit reached` o `Unknown`: sin contador, `limit_reached_at` visible como dato informativo.
- [ ] Cambio manual de estado a `Limit reached` (`HH:MM` opcional, por defecto ahora) y vuelta a `Not Limit reached`; misma validación de IP/duplicados.
- [ ] Zona horaria y umbral configurables; recalculan.
- [ ] Auto-refresh 5s + botón manual.
- [ ] Persiste en servidor (SQLite) y sobrevive reinicio.
- [ ] Responsive en Brave/Firefox.