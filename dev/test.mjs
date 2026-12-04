// Pruebas sin internet: simula las respuestas de SerpApi, Mercado Libre y Telegram.
//   node dev/test.mjs
import assert from "node:assert/strict";
import worker from "../src/worker.js";

const store = new Map();
const KV = {
  async get(k, t) { const v = store.get(k); return v == null ? null : t === "json" ? JSON.parse(v) : v; },
  async put(k, v) { store.set(k, v); },
  async list({ prefix }) { return { keys: [...store.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name })), list_complete: true }; },
};
const sent = [];
globalThis.fetch = async (url, opt = {}) => {
  const u = String(url);
  const ok = body => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  if (u.startsWith("https://serpapi.com/") && u.includes("engine=google_shopping")) {
    assert.match(u, /gl=mx/);
    return ok({ shopping_results: [
      { title: "Freidora de aire Ninja Foodi DZ201 7.6 L", source: "Walmart.com.mx", extracted_price: 3054, extracted_old_price: 4499, link: "https://www.walmart.com.mx/ip/x", thumbnail: "https://img/x.jpg", delivery: "Envío gratis" },
      { title: "Freidora de aire Ninja Foodi DZ201", source: "Liverpool", extracted_price: 3524.25, product_link: "https://www.google.com/shopping/product/1" },
      { title: "Forro de silicona para freidora Ninja DZ201", source: "Amazon.com.mx", extracted_price: 189, link: "https://www.amazon.com.mx/dp/acc" },
      { title: "Freidora Ninja Foodi DZ201 usada", source: "Mercado Libre", extracted_price: 1500, link: "https://x", second_hand_condition: "usado" },
      { title: "Licuadora Oster", source: "Coppel", extracted_price: 999, link: "https://www.coppel.com/x" },
    ] });
  }
  if (u.startsWith("https://serpapi.com/") && u.includes("engine=amazon")) {
    return ok({ organic_results: [{ title: "Sony WH-CH520 Audífonos Inalámbricos", extracted_price: 899, link_clean: "https://www.amazon.com.mx/dp/B0BS1QCFHX", thumbnail: "https://m.media-amazon.com/x.jpg", rating: 4.5, reviews: 1200 }] });
  }
  if (u === "https://api.mercadolibre.com/oauth/token") { assert.match(String(opt.body), /grant_type=client_credentials/); return ok({ access_token: "APP_USR-test", expires_in: 21600 }); }
  if (u.startsWith("https://api.mercadolibre.com/sites/MLM/search")) {
    assert.equal(opt.headers.authorization, "Bearer APP_USR-test");
    return ok({ results: [
      { title: "Freidora De Aire Ninja Foodi Dz201 6 En 1", price: 2899, original_price: 4699, permalink: "https://articulo.mercadolibre.com.mx/MLM-1", thumbnail: "http://http2.mlstatic.com/a.jpg", shipping: { free_shipping: true }, condition: "new" },
      { title: "Freidora Ninja Foodi Dz201 usada", price: 1200, permalink: "https://articulo.mercadolibre.com.mx/MLM-2", condition: "used" },
    ] });
  }
  if (u.startsWith("https://api.telegram.org/")) { sent.push(JSON.parse(opt.body)); return ok({ ok: true }); }
  throw new Error("fetch inesperado: " + u);
};

const env = { KV, SERPAPI_KEY: "k", ML_CLIENT_ID: "id", ML_CLIENT_SECRET: "s", TELEGRAM_BOT_TOKEN: "t", DEMO: "0" };
const call = async (path, init) => { const r = await worker.fetch(new Request("https://app.test" + path, init), env); return [r.status, await r.json()]; };

let [st, d] = await call("/api/health");
assert.deepEqual(d.providers, ["Google Shopping", "Mercado Libre API"]);

[st, d] = await call("/api/search?q=freidora%20ninja%20foodi%20dz201");
assert.equal(st, 200);
assert.equal(d.demo, false);
const real = d.results.filter(r => !r.suspect);
assert.equal(real[0].store, "Mercado Libre");          // la más barata
assert.equal(real[0].price, 2899);
assert.equal(real[0].img, "https://http2.mlstatic.com/a.jpg"); // http → https
assert.ok(!d.results.some(r => /usada/i.test(r.title)), "descarta usados");
assert.ok(!d.results.some(r => /Licuadora/.test(r.title)), "descarta lo que no coincide");
{ const f = d.results.find(r => /Forro/.test(r.title)); assert.ok(!f || f.suspect, "accesorios fuera o marcados"); }
assert.ok((await import("../src/worker.js")).rank("audifonos sony", [{ title: "Sony EX14AP audífonos", store: "A", price: 139, url: "https://a" }, { title: "Sony WH-1000XM5 audífonos", store: "B", price: 6999, url: "https://b" }, { title: "Sony WH-CH520 audífonos", store: "C", price: 899, url: "https://c" }]).every(r => !r.suspect), "un modelo barato no es accesorio");
assert.ok((await import("../src/worker.js")).rank("audifonos sony", [{ title: "Gaming Headset para Sony Playstation 4", store: "A", price: 176, url: "https://a" }, { title: "Sony WH-CH520 audífonos", store: "C", price: 899, url: "https://c" }]).find(r => /Headset/.test(r.title)).suspect, "los genéricos para Sony son accesorio");
assert.equal(d.results.find(r => r.store === "Walmart").was, 4499);
const [, d2] = await call("/api/search?q=freidora%20ninja%20foodi%20dz201");
assert.equal(d2.cached, true);

// Búsqueda con talla y palabras de relleno: no debe quedar vacía
const { rank, parseQuery } = await import("../src/worker.js");
const pq = parseQuery("Tennis nike para hombre talla 27");
assert.equal(pq.searchQ, "nike tenis"); assert.equal(pq.gender, "h"); assert.equal(pq.size, "27");
const tenis = rank("Tennis nike para hombre talla 27", [
  { title: "Tenis Nike Court Vision Low Hombre", store: "Liverpool", price: 1499, url: "https://a" },
  { title: "Nike Air Max SC", store: "Innovasport", price: 1899, url: "https://b" },
  { title: "Tenis Nike Revolution 7", store: "eBay - vendedor", price: 1200, url: "https://c" },
  { title: "Gorra Adidas", store: "Coppel", price: 300, url: "https://d" },
  { title: "Kapsen Tenis para Hombre ultraligeros", store: "Amazon México", price: 590, url: "https://e" },
]);
assert.ok(!tenis.some(r => /Kapsen/.test(r.title)), "si pides Nike, no muestra otras marcas");
assert.ok(tenis.find(r => /Air Max/.test(r.title)).similar, "Nike sin la palabra tenis queda como parecido");
const g = rank("tenis nike hombre", [{ title: "Tenis Nike Revolution 7 Mujer", store: "Liverpool", price: 999, url: "https://x" }, { title: "Tenis Nike Revolution 7 Hombre", store: "Coppel", price: 1099, url: "https://y" }]);
assert.ok(g.find(r => /Mujer/.test(r.title)).similar && !g.find(r => /Hombre/.test(r.title)).similar, "si pides de hombre, lo de mujer queda como parecido");
assert.ok(tenis.length >= 3, "trae resultados aunque el título no tenga la talla");
assert.ok(!tenis.some(r => /Gorra/.test(r.title)), "descarta lo que no tiene nada que ver");
assert.ok(tenis.find(r => r.store.startsWith("eBay")).intl, "marca tiendas internacionales");

// Enlaces de afiliado
const { withAffiliate } = await import("../src/worker.js");
const cfg = { amazon: { tag: "cazaofertas-20" }, liverpool: { wrap: "https://red.example/?u={url}" } };
assert.match(withAffiliate("https://www.amazon.com.mx/s?k=nike", "Amazon México", cfg), /tag=cazaofertas-20/);
assert.equal(withAffiliate("https://www.liverpool.com.mx/x", "Liverpool", cfg), "https://red.example/?u=" + encodeURIComponent("https://www.liverpool.com.mx/x"));
assert.equal(withAffiliate("https://www.coppel.com/x", "Coppel", cfg), "https://www.coppel.com/x");
const mlCfg = (await import("../src/worker.js")).affConfig({ ML_AFF_WORD: "octavioaguilarramirez", ML_AFF_TOOL: "69147150" });
const mlUrl = withAffiliate("https://listado.mercadolibre.com.mx/tenis-nike", "Mercado Libre", mlCfg);
assert.match(mlUrl, /matt_word=octavioaguilarramirez/); assert.match(mlUrl, /matt_tool=69147150/);

// Palabras descriptivas no deben vaciar los resultados
const aud = rank("audifonos sony inalambricos", [
  { title: "Audífonos Sony WH-CH520 Bluetooth", store: "Coppel", price: 899, url: "https://a" },
  { title: "Sony WH-1000XM5 Audífonos con cancelación de ruido", store: "Liverpool", price: 6999, url: "https://b" },
  { title: "Audífonos Sony WF-C510 inalámbricos", store: "Walmart", price: 999, url: "https://c" },
  { title: "Audífonos JBL Tune 520BT", store: "Elektra", price: 799, url: "https://d" },
]);
assert.equal(aud.filter(r => /Sony/.test(r.title)).length, 3, "trae los Sony aunque digan Bluetooth");
assert.ok(!aud.some(r => /JBL/.test(r.title)), "no mezcla otra marca");

// Respaldo con Amazon cuando Google no trae la marca
const [, au] = await call("/api/search?q=audifonos%20sony%20inalambricos");
assert.ok(au.providers.some(p => p.name === "Amazon México" && p.ok), "usa Amazon de respaldo");
assert.ok(au.results.some(r => /Sony/.test(r.title) && r.url.startsWith("https://www.amazon.com.mx/")), "trae Sony con enlace directo a Amazon");

// Tiendas con afiliado: el resultado abre directo en la tienda con el enlace envuelto
{
  const env2 = { ...env, AFFILIATES: JSON.stringify({ walmart: { wrap: "https://ad.admitad.com/g/xyz/?ulp={url}" } }) };
  const r = await worker.fetch(new Request("https://app.test/api/search?q=freidora%20ninja%20foodi%20dz201%20x"), env2);
  const d3 = await r.json();
  const w = d3.results.find(x => x.store === "Walmart");
  assert.ok(w.url.startsWith("https://ad.admitad.com/g/xyz/?ulp=" + encodeURIComponent("https://www.walmart.com.mx/")), "Walmart con enlace de afiliado");
}

const code = "abc123def456";
[st, d] = await call("/api/watch", { method: "PUT", body: JSON.stringify({ code, items: [{ id: "f", name: "freidora ninja foodi dz201", target: 3000 }], telegram: "12345" }) });
assert.equal(st, 200); assert.equal(d.items.length, 1);
[st, d] = await call("/api/watch/refresh?code=" + code, { method: "POST" });
assert.equal(d.items[0].last.best, 2899);
assert.equal(d.alerts.length, 1);
assert.equal(sent.length, 1); assert.match(sent[0].text, /tu objetivo/);
[st] = await call("/api/watch/refresh?code=" + code, { method: "POST" });
assert.equal(st, 429, "límite de una actualización por minuto");
[st] = await call("/api/watch?code=../x");
assert.equal(st, 400);

await worker.scheduled({}, env);
const w = JSON.parse(store.get("w:" + code));
assert.equal(w.items[0].history.length, 1, "una lectura por día");
console.log("Todas las pruebas pasaron ✔");
