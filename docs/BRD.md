# BRD — Business Requirements Document
## Page-QuotaLimit (ocq.jmrg.cl)

| Campo | Valor |
|---|---|
| Proyecto | Page-QuotaLimit |
| Producto | Panel web para control de IPs con cuota agotada |
| Versión doc | 1.1 |
| Fecha | 2026-12-26 |
| Dueño / stakeholder | Joseph (usuario único) |
| Estado | Implementado en v1.1; pendiente de despliegue en droidian |

## 1. Resumen ejecutivo
Al reiniciar el router para cambiar IP pública, algunas IPs quedan con cuota agotada (`Free Limit Reached`) u otros estados de cooldown. Hoy no hay un registro central y confiable para saber qué IPs están bloqueadas y cuándo vuelven a estar disponibles. Se necesita una página simple, accesible desde cualquier dispositivo, que registre IPs y muestre el tiempo restante de recuperación. En un mismo día la IP puede rotar varias veces, por lo que cada IP conserva su propio estado (`Limit reached` / `Not Limit reached`) y la hora del reloj a la que se registró que entró en límite, no un tiempo restante.

## 2. Problema de negocio
- Las IPs rotan manualmente (reinicio router) y se pierde el rastro de cuáles están agotadas.
- Sin visibilidad del tiempo restante, se prueban IPs al azar o se pierde tiempo.
- Se requiere acceso desde varios navegadores/dispositivos (no solo local en un navegador).

## 3. Objetivos de negocio
- **OB-1** Registrar y consultar IPs con cuota agotada en menos de 10 segundos.
- **OB-2** Saber en todo momento cuánto falta para que una IP vuelva a estar disponible.
- **OB-3** Mantener el registro persistente y disponible 24/7.
- **OB-4** Evitar reingreso accidental de IPs duplicadas.

## 4. Alcance

### Incluido (MVP)
- Registro de IP pública IPv4/IPv6 con tag, nota corta, estado de límite y hora registrada.
- Alta manual, detección de IP pública, y alta múltiple (una por línea, con estado/hora registrada opcional).
- Cambio manual de estado (`Limit reached` / `Not Limit reached`) sobre IPs activas.
- Dashboard con contadores por estado/tag.
- Contadores regresivos por regla de negocio (Consumed / 200k / Unknown).
- Estados visuales Rojo / Amarillo / Verde; las IPs no se eliminan al vencer.
- Persistencia en servidor (droidian), acceso web protegido por contraseña.
- Despliegue en subdominio `ocq.jmrg.cl` (DNS-only + DDNS) puerto 1715.

### Fuera de alcance (YAGNI)
- Multiusuario / roles / auditoría.
- Detección automática del estado de cuota por integración externa.
- App móvil nativa.
- Historial de eventos detallado por IP.
- HTTPS nativo en la app (se puede resolver por túnel/proxy en fase posterior).

## 5. Stakeholders
| Rol | Interés | Influencia |
|---|---|---|
| Joseph (dueño) | Registrar/consultar IPs rápido desde móvil/PC | Alta |

## 6. Requisitos de negocio (alto nivel)
- **BR-1** El sistema debe permitir agregar una IP pública (v4/v6) con un tag de estado de cuota.
- **BR-2** El sistema debe mostrar cuánto falta para el reset de cuota según el tipo.
- **BR-3** El sistema debe clasificar IPs en Rojo/Amarillo/Verde según tiempo restante.
- **BR-4** El sistema debe conservar las IPs aun después de que el cooldown termine.
- **BR-5** El sistema debe impedir duplicados y señalar la IP existente.
- **BR-6** El sistema debe estar disponible 24/7 en el servidor personal (droidian).
- **BR-7** El acceso debe estar protegido por contraseña.
- **BR-8** El sistema debe permitir dar de alta IPs ya comprometidas conservando su estado (`Limit reached` / `Not Limit reached`) y su hora registrada, y cambiar manualmente el estado de una IP activa cuando alcance el límite antes del siguiente reset.

## 7. Reglas de negocio
- **RN-1** Tags permitidos: `Consumed`, `200k`, `Unknown`.
- **RN-2** `Consumed`: la cuota se reinicia al **primer 21:00:00** (zona configurada, default GMT-3 fijo) contado desde la hora en que se marcó la IP. Al vencer queda Verde y no se reinicia al día siguiente.
- **RN-3** `200k` con `Limit reached`: la cuota se recupera **5 horas** después de la hora registrada del límite (`limit_reached_at`).
- **RN-4** `Unknown`, o cualquier IP con `Not Limit reached`: no tiene contador (Verde / `—`); si existe hora registrada, se muestra como dato informativo (“registrado a las HH:MM”).
- **RN-5** Umbral Amarillo por defecto: **2 horas** antes del fin (configurable).
- **RN-6** Estado:
  - Rojo = `Limit reached` con cooldown activo y restante > umbral.
  - Amarillo = `Limit reached` con cooldown activo y restante <= umbral.
  - Verde = cooldown cumplido / disponible, `Not Limit reached` o `Unknown` (no se elimina).
- **RN-7** La zona horaria es configurable (todas las zonas IANA/UTC/GMT/offset). Al cambiarla se recalculan todas las IPs.
- **RN-8** El vencimiento del cooldown no borra el registro (pasa a Verde y permanece). Los registros en Verde se auto-eliminan tras `green_auto_delete_hours` (default 2h, configurable; 0 desactiva). Borrado manual con `x`.
- **RN-9** Cada IP registra `limit_reached` (`Limit reached` = 1, `Not Limit reached` = 0) y `limit_reached_at` (instante ISO UTC en que se registró el límite). Las horas como `02:51`, `02:56`, `02:59`, `03:03`, `03:05`, `03:11`, `03:22` son **horas del reloj de registro** de cada IP, no tiempo restante; en un mismo día una IP puede rotar varias veces y cada una conserva su propia hora.
- **RN-10** `HH:MM` se recibe en hora local de la zona configurada (default `Etc/GMT+3`, GMT-3 fijo), válido `00:00`–`23:59`; se asocia a la fecha actual del servidor y se convierte a UTC. Si ese instante queda en el futuro respecto a `server_now`, se interpreta como el día anterior.
- **RN-11** En alta por lote, las líneas inválidas se reportan y omiten, agregando las válidas (comportamiento tolerante aprobado).

## 8. Supuestos
- El droidian permanece encendido y con red.
- Existe DDNS `josephjmrg.ddns.net` actualizado.
- Node.js >=22.13 disponible en droidian (confirmado instalado; verificar versión).
- El usuario definirá la contraseña/JWT real en `.env`.

## 9. Dependencias
- Router/ISP (cambio de IP pública).
- DDNS + Cloudflare DNS (resolución de `ocq.jmrg.cl`).
- Puerto 1715 accesible (port-forward).

## 10. Riesgos
| Riesgo | Impacto | Mitigación |
|---|---|---|
| Servicio expuesto a Internet | Alto | Contraseña fuerte, JWT, rate-limit login, firewall; evaluar Cloudflare Tunnel |
| Contraseña débil/filtrada | Alto | `.env` fuera de repo, secreto JWT largo, reinicio al rotar |
| Reloj/zona mal configurada | Medio | Zona configurable, mostrar zona activa, cálculo determinista |
| Pérdida de DB | Medio | Backup de `data/quota.db` |
| DDNS/IP cambiante | Medio | DNS-only CNAME a DDNS |

## 11. Criterios de éxito
- El usuario puede agregar una IP y verla persistida tras recargar desde otro dispositivo.
- El contador muestra correctamente el tiempo restante y cambia a Verde al cumplirse.
- El usuario puede dar de alta un lote de IPs ya comprometidas conservando cada estado y hora registrada, y el lote tolerante agrega las válidas y reporta las inválidas.
- El usuario puede cambiar manualmente una IP activa a `Limit reached` (con `HH:MM` opcional) y volver a `Not Limit reached`; el estado persiste.
- La página funciona en Brave/Firefox móvil y escritorio.
- El servicio se recupera tras reinicio del host (servicio systemd).