# LatinCriptoChat

El chat cripto en vivo de Venezuela y LatAm. Entra con tu alias en 1 clic.

Salas: `#venezuela`, `#bitcoin`, `#p2p-y-tasas`, `#memecoins`, `#general`.

## Desplegar en Render (1 clic)

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/efrenvzpiva-spec/latincriptochat)

1. Abre el enlace: https://render.com/deploy?repo=https://github.com/efrenvzpiva-spec/latincriptochat
2. Inicia sesión en Render (puedes usar tu cuenta de GitHub) y aprueba la creación de los recursos.
3. Render lee el archivo `render.yaml` y crea:
   - un servicio web `latincriptochat` (plan gratuito, Node 20), y
   - una base de datos PostgreSQL `latincriptochat-db` (plan gratuito) conectada con `DATABASE_URL`.
4. (Opcional) Completa las variables de pago y contacto que te pida (ver abajo). Puedes dejarlas vacías y agregarlas después.
5. Espera a que termine el despliegue. Render te da una URL pública tipo `https://latincriptochat.onrender.com`.

Si prefieres hacerlo a mano: en Render crea un **Web Service** desde este repositorio con
- Build Command: `npm ci --include=dev && npm run build`
- Start Command: `npm start`

y crea una base **PostgreSQL** en Render; copia su *Internal Database URL* en la variable `DATABASE_URL` del servicio web.

> Nota: `npm run build` ejecuta también las migraciones (`scripts/migrate.mjs`) contra `DATABASE_URL`, así que las tablas se crean solas.
> Sin `DATABASE_URL`, en producción la app usa una base en memoria (PGlite): funciona, pero los mensajes se pierden cada vez que el servicio se reinicia. Por eso se recomienda la base PostgreSQL.
> El PostgreSQL gratuito de Render vence a los 30 días; para algo permanente conviene pasar a un plan pago o a otra base Postgres (por ejemplo Neon o Supabase) y poner su URL en `DATABASE_URL`.

## Variables de entorno (opcionales)

Mientras no configures direcciones reales, la app muestra datos de pago DEMO. Define:

| Variable | Para qué sirve |
| --- | --- |
| `DONATION_USDT_TRC20` | Dirección USDT (red TRC-20) para donaciones |
| `DONATION_BINANCE_PAY_ID` | ID de Binance Pay para donaciones |
| `DONATION_LIGHTNING` | Dirección Lightning o Lightning Address |
| `CONTACT_HANDLE` | Usuario de contacto (ej. `@EfrenVz`) para patrocinios y VIP |

Además, `DATABASE_URL` apunta a la base PostgreSQL (la configura sola el `render.yaml`).

## Desarrollo local

```bash
npm install
npm run dev
```

Abre [http://127.0.0.1:3000](http://127.0.0.1:3000). Sin `DATABASE_URL` usa una base local en la carpeta `.pglite`.

## Producción local

```bash
npm ci --include=dev
npm run build
npm start
```
