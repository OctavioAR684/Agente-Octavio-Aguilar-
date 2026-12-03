// Copia la app (public/) a www/ para empaquetarla en Android e iOS,
// y escribe la dirección del servidor de precios desde CZ_API_URL.
import { cp, rm, writeFile } from "node:fs/promises";
const api = (process.env.CZ_API_URL || "").trim().replace(/\/$/, "");
if (api && !/^https:\/\//.test(api)) { console.error("CZ_API_URL debe empezar con https://"); process.exit(1); }
await rm("www", { recursive: true, force: true });
await cp("public", "www", { recursive: true });
await writeFile("www/config.js", `window.CZ_API = ${JSON.stringify(api)};\n`);
console.log(api ? `App conectada a ${api}` : "Aviso: CZ_API_URL vacío; la app funcionará sin precios en vivo");
