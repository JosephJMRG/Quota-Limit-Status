# Plantilla de configuración (.env)

> El guard de este entorno bloquea crear `.env` y `.env.example` directamente.
> Copia el bloque de abajo a un archivo llamado `.env.example` en la raíz del proyecto,
> y luego copia ese archivo como `.env` y reemplaza los placeholders con valores reales.
> **NUNCA commitees `.env`** (ya está excluido en `.gitignore`).

```env
# Puerto HTTP donde escucha el servidor (interno). Default: 1715.
APP_PORT=1715

# Contraseña de acceso a la página.
# - El usuario la define aquí (valor real solo en tu servidor).
# - Cámbiala cuando quieras; luego ejecuta ./scripts/restart-service.sh
#   para que el servicio tome la nueva contraseña.
APP_PASSWORD=<REDACTED:credential>

# Secreto usado para firmar los JWT de sesión.
# - Debe ser una cadena larga y aleatoria (ej. 64+ caracteres).
# - Si lo cambias, todas las sesiones activas quedan inválidas y
#   deberás reiniciar el servicio.
JWT_SECRET=<REDACTED:credential>

# Duración del token de sesión en horas (ej. 720 = 30 días).
JWT_TTL_HOURS=720

# Ruta de la base de datos SQLite.
# - Relativa a la raíz del proyecto, o absoluta.
# - El archivo se crea automáticamente al iniciar.
DB_PATH=./data/quota.db

# Origen permitido para CORS (dominio desde el que se sirve la web).
# - En producción: https://ocq.jmrg.cl
# - Para pruebas locales: http://localhost:1715
CORS_ORIGIN=https://ocq.jmrg.cl

# Rutas del certificado y la clave TLS para servir HTTPS en el mismo puerto.
# Si se dejan vacías, el servicio sirve HTTP.
TLS_CERT_PATH=./data/certs/origin.crt
TLS_KEY_PATH=./data/certs/origin.key
=======
# - En producción: https://ocq.jmrg.cl:1715
# - Para pruebas locales: http://localhost:1715
CORS_ORIGIN=https://ocq.jmrg.cl:1715
>>>>>>> 50a962939b9d80f045b1ab0b310511f6ca704754
```