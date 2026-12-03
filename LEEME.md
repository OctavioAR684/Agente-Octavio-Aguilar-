# Cazaofertas MX

> **Para publicar en Google Play y App Store, sigue `PUBLICAR.md`.** Este archivo explica cómo funciona el servidor.

Esta es una app que se instala en el celular o se usa desde la laptop, junto con su propio servidor. Escribes un producto y en segundos ves los precios de las tiendas de México, del más barato al más caro.

```
public/        La app (pantallas, ícono, modo sin conexión)
src/worker.js  El servidor: busca en las fuentes, guarda tu lista y revisa precios cada mañana
dev/           Para probar en tu computadora sin publicar nada
wrangler.toml  Configuración para publicar en Cloudflare
```

## Fuentes de precios

| Fuente | Qué aporta | Qué necesitas |
|---|---|---|
| **Google Shopping (vía SerpApi)** | Muchas tiendas en una sola búsqueda: Walmart, Liverpool, Coppel, Amazon, Elektra y otras | Cuenta en serpapi.com y su llave (API key). Tiene un plan gratuito con búsquedas limitadas y planes de pago. |
| **Mercado Libre (API oficial)** | Publicaciones nuevas de Mercado Libre con precio, precio anterior y envío gratis | Una app en developers.mercadolibre.com.mx (Client ID y Client Secret) |
| **Demostración** | Precios de ejemplo, marcados como tales | Nada. Se activa solo mientras no haya llaves. |

Amazon queda pendiente: su nueva Creators API pide una cuenta de afiliado (Amazon Associates). Mientras tanto, Amazon México ya aparece por medio de Google Shopping.

## Publicarla (unos 20 minutos)

Necesitas **Node.js** (nodejs.org, versión LTS) y una cuenta gratuita en **Cloudflare** (dash.cloudflare.com).

1. Descomprime la carpeta, abre una terminal dentro de ella y ejecuta:
   ```
   npx wrangler login
   npx wrangler kv namespace create KV
   ```
2. Copia el `id` que te devuelve el segundo comando y pégalo en `wrangler.toml`, donde dice `PEGA_AQUI_EL_ID_DE_KV`.
3. Publica:
   ```
   npx wrangler deploy
   ```
   Te devuelve una dirección del tipo `https://cazaofertas.<tu-usuario>.workers.dev`. A partir de aquí ya funciona en modo demostración.
4. Activa los precios reales:
   ```
   npx wrangler secret put SERPAPI_KEY
   npx wrangler secret put ML_CLIENT_ID
   npx wrangler secret put ML_CLIENT_SECRET
   ```
   Pega cada llave cuando te la pida; las llaves no se guardan en ningún archivo. En la app, la línea bajo el buscador cambia a "Precios en vivo de: …".
   - Si Mercado Libre rechaza el token, genera un *refresh token* con el flujo de autorización de su documentación y cárgalo con `npx wrangler secret put ML_REFRESH_TOKEN`. El servidor lo renueva solo.

## Avisos al celular por Telegram (opcional)

1. En Telegram, habla con **@BotFather**, escribe `/newbot` y copia el token que te dé.
2. `npx wrangler secret put TELEGRAM_BOT_TOKEN` y pega el token.
3. Mándale cualquier mensaje a tu bot nuevo. Luego pregúntale a **@userinfobot** tu número de chat y escríbelo en la app, en **Ajustes → Avisos por Telegram**.

Cada mañana a las 6:40 (hora de Ciudad de México) se revisan tus productos. Recibes un aviso la primera vez que uno llega a tu precio objetivo, o cuando baja 10% o más.

## Instalarla en el celular

- **iPhone:** abre la dirección en Safari → Compartir → *Agregar a pantalla de inicio*.
- **Android:** abre la dirección en Chrome → menú ⋮ → *Instalar app*.

Para ver la misma lista en la laptop y en el celular, copia el código de **Ajustes** en un dispositivo y pégalo en el otro.

## Probar en tu computadora sin publicar

```
node dev/test.mjs      # pruebas del servidor con respuestas simuladas de las tiendas
node dev/server.mjs    # abre http://localhost:8787 (modo demostración)
```
Si quieres probar con tus llaves: `SERPAPI_KEY=... node dev/server.mjs`.

## Cuidados

- Cada búsqueda se guarda 30 minutos para no gastar consultas de más. Puedes cambiarlo en `CACHE_TTL` dentro de `src/worker.js`.
- Los enlaces de Mercado Libre aceptan parámetros de afiliado (`ML_AFFILIATE_PARAMS` en `wrangler.toml`). Si cobras comisiones, avísales a tus usuarios.
- Respeta los términos de uso de cada fuente: la app solo usa APIs oficiales o autorizadas, sin "raspar" páginas.
