# BRD — Business Requirements Document
## Page-QuotaLimit (ocq.jmrg.cl)

| Campo | Valor |
|---|---|
| Proyecto | Page-QuotaLimit |
| Producto | Panel web para control de IPs con cuota agotada |
| Versión doc | 1.0 |
| Fecha | 2026-12-26 |
| Dueño / stakeholder | Joseph (usuario único) |
| Estado | Aprobado para planificación / pendiente de implementación |

## 1. Resumen ejecutivo
Al reiniciar el router para cambiar IP pública, algunas IPs quedan con cuota agotada (`Free Limit Reached`) u otros estados de cooldown. Hoy no hay un registro central y confiable para saber qué IPs están bloqueadas y cuándo vuelven a estar disponibles. Se necesita una página simple, accesible desde cualquier dispositivo, que registre IPs y muestre el tiempo restante de recuperación.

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
- Registro de IP pública IPv4/IPv6 con tag y nota corta.
- Alta manual, detección de IP pública, y alta múltiple (una por línea).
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

## 7. Reglas de negocio
- **RN-1** Tags permitidos: `Consumed`, `200k`, `Unknown`.
- **RN-2** `Consumed`: la cuota se reinicia a las **21:00:00** en la zona horaria configurada. Por defecto **GMT-3 fijo** (offset -03:00).
- **RN-3** `200k`: la cuota se recupera **5 horas** después de marcarla.
- **RN-4** `Unknown`: no tiene contador.
- **RN-5** Umbral Amarillo por defecto: **2 horas** antes del fin (configurable).
- **RN-6** Estado:
  - Rojo = cooldown activo y restante > umbral.
  - Amarillo = cooldown activo y restante <= umbral.
  - Verde = cooldown cumplido / disponible (no se elimina).
- **RN-7** La zona horaria es configurable (todas las zonas IANA/UTC/GMT/offset). Al cambiarla se recalculan todas las IPs.
- **RN-8** No se eliminan registros por vencimiento; el borrado es manual (botón `x`).

## 8. Supuestos
- El droidian permanece encendido y con red.
- Existe DDNS `josephjmrg.ddns.net` actualizado.
- Python 3 disponible en droidian (fallback: Node).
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
- La página funciona en Brave/Firefox móvil y escritorio.
- El servicio se recupera tras reinicio del host (servicio systemd).