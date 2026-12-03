# Publicar Cazaofertas MX en Google Play y App Store

Todo el código, la configuración y el material para las tiendas ya está listo. Lo que queda son pasos que solo puede hacer el dueño de la app: abrir las cuentas de desarrollador (llevan pago y verificación de identidad) y pegar las llaves. Una vez hecho, **cada vez que subas un cambio a GitHub, la app se compila y se sube sola.**

| Qué | Costo | Tiempo |
|---|---|---|
| Cuenta de GitHub (ya la tienes) | Gratis | — |
| Cloudflare (servidor de precios) | Gratis para empezar | 10 min |
| SerpApi (precios de Google Shopping) | Plan gratis limitado; luego de pago | 5 min |
| Mercado Libre Developers | Gratis | 10 min |
| Google Play Console | Pago único de USD 25 | 1–3 días de verificación |
| Apple Developer Program | USD 99 al año | 1–2 días de verificación |

---

## 1. Sube el proyecto a GitHub
1. En github.com crea un repositorio nuevo, por ejemplo `cazaofertas` (puede ser privado).
2. Sube el contenido de esta carpeta (botón *Add file → Upload files*, o con `git push`).
3. En la pestaña **Actions** verás tres procesos: *Servidor*, *App Android* y *App iOS*. La primera vez, *App Android* ya produce un **APK instalable**. Lo descargas desde el proceso terminado, en *Artifacts*, y lo puedes instalar en cualquier Android.

## 2. Pon en línea el servidor de precios
1. Crea tu cuenta en dash.cloudflare.com.
2. En **Workers & Pages → KV**, crea un espacio llamado `KV` y copia su *ID*.
3. En **Mi perfil → API Tokens**, crea un token con la plantilla *Edit Cloudflare Workers*.
4. En GitHub, ve a tu repositorio → **Settings → Secrets and variables → Actions**:
   - Pestaña *Secrets*: `CLOUDFLARE_API_TOKEN`, `SERPAPI_KEY`, `ML_CLIENT_ID`, `ML_CLIENT_SECRET` y, si quieres avisos, `TELEGRAM_BOT_TOKEN`.
   - Pestaña *Variables*: `CF_KV_ID` = el ID del paso 2.
5. Vuelve a ejecutar **Actions → Servidor**. Al final aparece tu dirección, del tipo `https://cazaofertas.<usuario>.workers.dev`.
6. Crea la variable `CZ_API_URL` con esa dirección. Desde ahí, la app de Android y la de iPhone ya traen precios en vivo.
7. Tu aviso de privacidad queda en `https://…workers.dev/privacidad.html` y los términos en `/terminos.html`. **Antes de publicar, llena los datos marcados en `public/privacidad.html` y `public/terminos.html`** (responsable, domicilio y correo de soporte); la ley mexicana los pide.

Dónde sacar las llaves: **SerpApi** en serpapi.com → *Sign up* → *Your Private API Key*. **Mercado Libre** en developers.mercadolibre.com.mx → *Crear aplicación* → copia *Client ID* y *Client Secret*.

## 3. Google Play
1. Crea tu cuenta en play.google.com/console (pago único de USD 25 y verificación de identidad).
2. Abre `cazaofertas-llave-android.zip` (viene aparte) y copia sus cuatro valores como *Secrets* de GitHub: `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` y `ANDROID_KEY_PASSWORD`.
3. Ejecuta **Actions → App Android**: ahora genera también `app-release.aab`, firmado.
4. En Play Console: *Crear app* → nombre "Cazaofertas MX", idioma Español (Latinoamérica), app gratuita.
5. Llena la ficha y la sección *Contenido de la app* copiando `store/play/ficha.md`, y sube las imágenes de `store/play/`.
6. Ve a *Pruebas → Prueba interna* → crea una versión → sube el `.aab` → publica a tus testers.
   - Las cuentas personales nuevas deben hacer una **prueba cerrada con al menos 12 personas durante 14 días** antes de poder publicar en producción. Invita a amigos y familiares.
7. Opcional, para que GitHub suba las versiones solo: crea una cuenta de servicio en Google Cloud con acceso a Play Console y guarda su JSON como secreto `PLAY_SERVICE_ACCOUNT_JSON`.
8. Cuando termine la prueba: *Producción → Crear versión → Enviar a revisión*. La revisión suele tardar de horas a unos días.

## 4. App Store (iPhone)
1. Inscríbete en developer.apple.com/programs (USD 99 al año).
2. En appstoreconnect.apple.com:
   - *Apps → +*: nombre "Cazaofertas MX", Bundle ID `mx.cazaofertas.app` (si no aparece, regístralo en *Certificates, IDs & Profiles → Identifiers*), SKU `cazaofertas`.
   - *Users and Access → Integrations → App Store Connect API → +*: rol **Admin**. Descarga el archivo `.p8` (solo se puede bajar una vez) y anota *Key ID* e *Issuer ID*.
3. En GitHub, crea los *Secrets*: `APPLE_TEAM_ID` (lo ves en developer.apple.com → *Membership*), `ASC_KEY_ID`, `ASC_ISSUER_ID` y `ASC_KEY_P8` (pega el contenido completo del `.p8`).
4. Ejecuta **Actions → App iOS**: firma la app y la sube a App Store Connect. En unos minutos aparece en **TestFlight**.
5. Llena la ficha copiando `store/apple/ficha.md`, sube las capturas de `store/apple/`, elige la compilación y toca *Enviar a revisión*.

## 5. Actualizaciones
Cambia el número de versión en `package.json` (por ejemplo, `1.0.1`) y sube los cambios a GitHub. Android y iOS se compilan solos y el número de compilación sube automáticamente.

## Si algo falla
- **El APK se instala pero no muestra precios:** falta la variable `CZ_API_URL` o el servidor no tiene llaves. Mientras tanto, la app ofrece los enlaces directos a cada tienda.
- **Mercado Libre rechaza el token:** genera un *refresh token* con el flujo de autorización de su documentación y guárdalo como secreto `ML_REFRESH_TOKEN`.
- **Apple rechaza por "funcionalidad mínima":** en las *Notas para el revisor* explica el escáner de códigos de barras y el seguimiento con avisos. Ya vienen redactadas en `store/apple/ficha.md`.
