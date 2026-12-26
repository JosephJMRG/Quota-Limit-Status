# PRD — Product Requirements Document
## Page-QuotaLimit (ocq.jmrg.cl)

| Campo | Valor |
|---|---|
| Producto | Page-QuotaLimit |
| Versión doc | 1.0 |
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
- Lote: agrega válidas, omite duplicadas e inválidas; muestra resumen.

### 4.4 Listado por estado
Subsecciones visibles (mismo listado, agrupado):
- **Rojo** — “Límite alcanzado / mucho tiempo de espera”.
- **Amarillo** — “Pronto a refrescar”.
- **Verde** — “Reiniciado / disponible”.

Cada fila muestra:
- IP
- Nota (máx 14)
- Tag
- Cuenta regresiva (HH:MM:SS) o `—` (Unknown / Verde)
- Hora de agregado/actualizado (local)
- Acciones: `Editar` (o inline) y `x` borrar

Comportamiento:
- Filas compactas, altura uniforme, contenedor con scroll (~14 filas visibles).
- Duplicado detectado → scroll y highlight temporal (ej. 2 s).
- Borrado inmediato, sin confirmación.

### 4.5 Edición
- Editar IP, nota, tag.
- Guardar / cancelar.
- Misma validación y manejo de duplicado que en alta.

### 4.6 Reglas de cooldown
- `Consumed`: próximo reset a las 21:00:00 en la zona configurada. Si ya pasó hoy, usa mañana.
- `200k`: 5 horas desde `cooldown_started_at`.
- `Unknown`: sin contador.
- `Amarillo` cuando restante <= umbral (default 120 min, configurable). `Rojo` cuando > umbral. `Verde` cuando <= 0.
- Al vencer, pasa a Verde y queda registrada.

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
- [ ] Zona horaria y umbral configurables; recalculan.
- [ ] Auto-refresh 5s + botón manual.
- [ ] Persiste en servidor (SQLite) y sobrevive reinicio.
- [ ] Responsive en Brave/Firefox.