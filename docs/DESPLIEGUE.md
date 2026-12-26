# Despliegue - Page-QuotaLimit (droidian + Cloudflare)

> **Riesgo ALTO**: expone un servicio a Internet y maneja contraseña/JWT. Revisa cada paso, no pegues secretos en logs, y confirma puertos/firewall. Este documento no ejecuta cambios.

## 0. Supuestos a confirmar
- Droidian tiene `node` (Node.js >=22.13, confirmado instalado; verificar versión). El backend usa el módulo integrado `node:sqlite` (`DatabaseSync`) y runtime Node.js.
- Ruta de instalación en droidian: `~/services/Page-QuotaLimit` (ajustar si usas otra).
- Nombre del servicio: `page-quotalimit`.
- Puerto: `1715` (interno y externo, salvo que hagas NAT distinto).
- DDNS ya actualiza `josephjmrg.ddns.net` a tu IP pública.

## 1. Preparar el paquete
En tu PC (origen):
1. Copia `C:\Users\Notebook\Desktop\desk\OCG\Page-QuotaLimit\` al droidian (scp/rsync/sftp).
2. En el droidian:
   ```bash
   cd ~/services/Page-QuotaLimit
   cp .env.example .env
   chmod 600 .env
   nano .env   # define APP_PASSWORD y JWT_SECRET reales
   ```
   Nota: `.env.example` es la plantilla versionable en la raíz del proyecto; `.env` es el archivo real (excluido del repo).

`.env` (ejemplo de estructura, **no uses estos valores**):
```env
APP_PORT=1715
APP_PASSWORD=<REDACTED:credential>
JWT_SECRET=<REDACTED:credential>
JWT_TTL_HOURS=720
DB_PATH=./data/quota.db
CORS_ORIGIN=http://ocq.jmrg.cl:1715
```

## 2. Probar en local (droidian)
```bash
cd ~/services/Page-QuotaLimit
node --version
node server/app.js
# en otra terminal:
curl -s http://127.0.0.1:1715/
```
Debe responder el HTML. Detener con Ctrl+C. Verifica que `node --version` sea >=22.13 (requiere módulo integrado `node:sqlite`).

## 3. Servicio 24/7 (systemd --user, recomendado en droidian)
Ajusta rutas si tu home no es `/home/droidian`.

Crear `~/.config/systemd/user/page-quotalimit.service`:
```ini
[Unit]
Description=Page-QuotaLimit (ocq.jmrg.cl)
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
WorkingDirectory=%h/services/Page-QuotaLimit
EnvironmentFile=%h/services/Page-QuotaLimit/.env
ExecStart=/usr/bin/node server/app.js
Restart=always
RestartSec=3

[Install]
WantedBy=default.target
```

Activar:
```bash
mkdir -p ~/.config/systemd/user
# (pegar el archivo de arriba)
systemctl --user daemon-reload
systemctl --user enable --now page-quotalimit.service
systemctl --user status page-quotalimit.service
```

Para que siga activo tras cerrar sesión (si aplica):
```bash
loginctl enable-linger $USER
```

Logs:
```bash
journalctl --user -u page-quotalimit.service -f
```

## 4. Reiniciar después de cambiar la contraseña / .env
Cada vez que edites `.env` (contraseña o JWT_SECRET):

```bash
cd ~/services/Page-QuotaLimit
./scripts/restart-service.sh
```

El script ejecuta `systemctl --user restart page-quotalimit.service` (y muestra estado). Así el proceso toma los nuevos valores.

## 5. Cloudflare + DDNS (DNS-only, puerto directo)

Objetivo: `ocq.jmrg.cl` resuelva a tu IP pública dinámica (vía `josephjmrg.ddns.net`) y el puerto 1715 llegue al droidian.

### 5.1 DDNS
- Asegura que `josephjmrg.ddns.net` ya apunta a tu IP pública actual (tu cliente DDNS existente). Comprueba:
  ```bash
  nslookup josephjmrg.ddns.net
  curl -4 ifconfig.me
  ```

### 5.2 Registro en Cloudflare
1. Entra a Cloudflare  selecciona la zona `jmrg.cl`.
2. DNS  **Add record**.
3. Completa:
   - **Type:** `CNAME`
   - **Name:** `ocq`
   - **Target:** `josephjmrg.ddns.net`
   - **Proxy status:** **DNS only** (nube gris). *Importante para puerto directo/no estándar.*
   - **TTL:** Auto
4. Guardar.

> ¿Por qué DNS-only? El proxy naranja de Cloudflare solo cubre puertos HTTP/HTTPS estándar y termina TLS en Cloudflare. Para exponer `http://ocq.jmrg.cl:1715` directo, el DNS debe ser solo DNS (nube gris).

### 5.3 Router / firewall (puerto directo)
- En el router, crea un **port forward**: TCP puerto externo `1715`  IP local del droidian puerto `1715`.
- Permite el puerto en el firewall del droidian si existe (`ufw`/`nftables`).
- Riesgo: queda accesible desde Internet. Mantén contraseña fuerte.

### 5.4 Prueba
```bash
curl -I http://ocq.jmrg.cl:1715/
```
Desde navegador: `http://ocq.jmrg.cl:1715/`.

## 6. Opción alternativa (más segura): Cloudflare Tunnel
Si no quieres abrir puertos en el router:
- Usa `cloudflared` tunnel hacia `http://localhost:1715`.
- Entonces el registro puede ir proxied (nube naranja) y obtienes HTTPS en `https://ocq.jmrg.cl` (sin exponer puerto).
- Requiere instalar y autenticar `cloudflared` en droidian. (No incluido en este MVP; recomendado si endureces exposición.)

## 7. Backup
- Respaldar `data/quota.db` periódicamente (copia de archivo con el servicio detenido, o copia en caliente + WAL).
- Respaldar `.env` fuera del repo (contiene secretos).

## 8. Checklist de verificación
- [ ] `node --version` OK en droidian (>=22.13).
- [ ] `.env` con contraseña/JWT reales, permisos 600.
- [ ] Servicio activo y `restart-service.sh` funciona.
- [ ] `http://127.0.0.1:1715/` responde local.
- [ ] CNAME `ocq` -> `josephjmrg.ddns.net` (DNS only).
- [ ] Port forward 1715 TCP activo.
- [ ] Login funciona; endpoints sin token rechazan.
- [ ] Alta/edición/borrado persiste tras reiniciar servicio.