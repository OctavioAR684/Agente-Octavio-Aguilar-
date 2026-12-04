// Cazaofertas MX — servidor (Cloudflare Worker, sin dependencias)
// Rutas:
//   GET  /api/health                 qué fuentes de precios están configuradas
//   GET  /api/search?q=...           busca en todas las fuentes en paralelo (con caché)
//   GET  /api/watch?code=...         lista de seguimiento + historial
//   PUT  /api/watch                  guarda la lista {code, items:[{id,name,target}], telegram}
//   POST /api/watch/refresh?code=... actualiza ahora los precios de esa lista
// Cron diario: actualiza todas las listas y avisa por Telegram si un precio llega al objetivo.

const CACHE_TTL = 30 * 60;          // segundos que se guarda una búsqueda
const MAX_ITEMS = 30;               // productos por lista
const HISTORY = 90;                 // lecturas que se guardan por producto
const TZ = "America/Mexico_City";

/* ------------------------------------------------------------------ utilidades */
const json = (data, status = 200, extra = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "access-control-allow-origin": "*", "access-control-allow-methods": "GET,PUT,POST,OPTIONS", "access-control-allow-headers": "content-type", ...extra },
  });
const plain = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const normQ = s => plain(s).replace(/\s+/g, " ").trim().slice(0, 80);
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const num = v => (typeof v === "number" && isFinite(v) ? v : typeof v === "string" ? parseFloat(v.replace(/[^\d.]/g, "")) || 0 : 0);
const https = u => (typeof u === "string" && /^https:\/\//.test(u) ? u : "");
const validCode = c => typeof c === "string" && /^[a-z0-9]{8,32}$/.test(c);
const STORE_ALIASES = [
  [/mercado ?libre/, "Mercado Libre"], [/amazon/, "Amazon México"], [/walmart/, "Walmart"], [/bodega aurrera/, "Bodega Aurrera"],
  [/liverpool/, "Liverpool"], [/coppel/, "Coppel"], [/elektra/, "Elektra"], [/soriana/, "Soriana"], [/chedraui/, "Chedraui"],
  [/costco/, "Costco"], [/sam'?s/, "Sam's Club"], [/home ?depot/, "Home Depot"], [/office ?depot/, "Office Depot"], [/sears/, "Sears"],
  [/sanborns/, "Sanborns"], [/palacio de hierro/, "Palacio de Hierro"], [/cyberpuerta/, "Cyberpuerta"], [/steren/, "Steren"],
  [/best ?buy/, "Best Buy"], [/claro ?shop/, "Claro Shop"], [/shein/, "Shein"], [/aliexpress/, "AliExpress"], [/temu/, "Temu"],
];
const storeName = s => { const p = plain(s); for (const [re, n] of STORE_ALIASES) if (re.test(p)) return n; return String(s || "Tienda").slice(0, 60); };

/* ------------------------------------------------------------------ afiliados */
// AFFILIATES (secreto JSON) — ejemplo:
// {"amazon":{"tag":"tutienda-20"},
//  "mercadolibre":{"wrap":"https://...{url}"},
//  "liverpool":{"wrap":"https://ad.admitad.com/g/XXXX/?ulp={url}"}}
// "tag" agrega ?tag=... (Amazon); "wrap" envuelve el enlace con el de tu red de afiliados.
function affConfig(env) {
  let c = {};
  try { c = JSON.parse(env.AFFILIATES || "{}"); } catch {}
  if (env.AMAZON_TAG && !c.amazon) c.amazon = { tag: env.AMAZON_TAG };
  // Mercado Libre Afiliados: agrega matt_word y matt_tool a cada enlace
  if (env.ML_AFF_WORD && env.ML_AFF_TOOL && !c.mercadolibre) c.mercadolibre = { params: { matt_word: env.ML_AFF_WORD, matt_tool: env.ML_AFF_TOOL } };
  return c;
}
const storeKey = s => plain(s).replace(/mexico|oficial|\.com\.mx|\.com|\.mx/g, "").replace(/[^a-z0-9]/g, "");
function withAffiliate(url, store, cfg) {
  const k = storeKey(store), conf = cfg[k] || (k.startsWith("amazon") ? cfg.amazon : k.startsWith("mercadolibre") ? cfg.mercadolibre : null);
  if (!conf || !https(url)) return url;
  if (conf.tag) { const u = new URL(url); u.searchParams.set("tag", conf.tag); return u.toString(); }
  if (conf.params) { const u = new URL(url); for (const [k, v] of Object.entries(conf.params)) u.searchParams.set(k, String(v)); return u.toString(); }
  if (conf.wrap && conf.wrap.includes("{url}")) return conf.wrap.replace("{url}", encodeURIComponent(url));
  return url;
}
// Búsqueda dentro de cada tienda: se usa cuando la tienda tiene enlace de afiliado configurado,
// para que el usuario llegue directo a la tienda (con tu código) y no a la página de Google.
const STORE_SEARCH = {
  walmart: t => `https://www.walmart.com.mx/search?q=${t}`,
  coppel: t => `https://www.coppel.com/SearchDisplay?searchTerm=${t}`,
  shein: t => `https://www.shein.com.mx/pdsearch/${t}/`,
  elektra: t => `https://www.elektra.mx/${t}?_q=${t}&map=ft`,
  innovasport: t => `https://www.innovasport.com/search?text=${t}`,
  liverpool: t => `https://www.liverpool.com.mx/tienda?s=${t}`,
  sears: t => `https://www.sears.com.mx/resultados/q=${t}`,
  sanborns: t => `https://www.sanborns.com.mx/resultados/q=${t}`,
};
function storeDirect(r, cfg) {
  const k = storeKey(r.store);
  if (!cfg[k] || !STORE_SEARCH[k] || !/google\./.test(r.url || "")) return r.url;
  return STORE_SEARCH[k](encodeURIComponent(String(r.title || "").slice(0, 80)));
}
// Amazon y Mercado Libre: lleva directo a la tienda (no a Google) para que cuente tu comisión
function directUrl(r) {
  const t = encodeURIComponent(String(r.title || "").slice(0, 90));
  if (r.store === "Amazon México") return `https://www.amazon.com.mx/s?k=${t}`;
  if (r.store === "Mercado Libre" && /google\./.test(r.url || "")) return `https://listado.mercadolibre.com.mx/${String(r.title || "").slice(0, 90).trim().replace(/\s+/g, "-").replace(/[^\w\-áéíóúñü]/gi, "")}`;
  return r.url;
}

/* -------------------------------------------------------------- fuentes de precios */
// Cada fuente devuelve [{title, store, price, was, ship, url, img, rating, reviews}]

async function serpapi(q, env) {
  const u = new URL("https://serpapi.com/search.json");
  u.search = new URLSearchParams({ engine: "google_shopping", q, gl: "mx", hl: "es-419", google_domain: "google.com.mx", api_key: env.SERPAPI_KEY }).toString();
  const r = await fetch(u, { cf: { cacheTtl: 0 } });
  if (!r.ok) throw new Error(`SerpApi respondió ${r.status}`);
  const d = await r.json();
  if (d.error) throw new Error(d.error);
  // Google agrupa a veces los resultados en varias secciones; se leen todas
  const groups = [d.shopping_results, d.inline_shopping_results, ...(d.categorized_shopping_results || []).map(c => c.shopping_results), ...(d.featured_shopping_results ? [d.featured_shopping_results] : [])];
  if (env.__debugKeys) env.__debugKeys.push(Object.keys(d).map(k => `${k}:${Array.isArray(d[k]) ? d[k].length : typeof d[k]}`).join(", "));
  if (env.__debugKeys) env.__debugKeys.push("second_hand:" + groups.filter(Array.isArray).flat().filter(x => x && x.second_hand_condition).length);
  return groups.filter(Array.isArray).flat().filter(x => x && !x.second_hand_condition).map(x => ({
    title: x.title, store: storeName(x.source), price: num(x.extracted_price), was: num(x.extracted_old_price),
    ship: 0, shipNote: x.delivery || "",
    url: https(x.link) || https(x.product_link), img: https(x.thumbnail), rating: num(x.rating), reviews: num(x.reviews),
  }));
}

// Respaldo: búsqueda de Amazon México vía SerpApi (solo cuando Google Shopping no encuentra la marca)
async function serpAmazon(q, env) {
  const u = new URL("https://serpapi.com/search.json");
  u.search = new URLSearchParams({ engine: "amazon", amazon_domain: "amazon.com.mx", k: q, language: "es_MX", api_key: env.SERPAPI_KEY }).toString();
  const r = await fetch(u);
  if (!r.ok) throw new Error(`SerpApi Amazon respondió ${r.status}`);
  const d = await r.json();
  if (d.error) throw new Error(d.error);
  const rows = [...(d.organic_results || []), ...(d.product_ads && d.product_ads.products || [])];
  return rows.map(x => {
    const price = num(x.extracted_price ?? (x.price && (x.price.value ?? x.price.raw)) ?? x.price);
    const was = num(x.extracted_old_price ?? (x.old_price && (x.old_price.value ?? x.old_price)) ?? 0);
    const link = https(x.link_clean) || https(x.link) || (x.asin ? `https://www.amazon.com.mx/dp/${x.asin}` : "");
    return { title: x.title, store: "Amazon México", price, was: was > price ? was : 0, ship: 0, shipNote: x.prime || x.is_prime ? "Prime" : "", url: link, img: https(x.thumbnail), rating: num(x.rating), reviews: num(x.reviews) };
  });
}

async function mlToken(env) {
  const cached = env.KV && (await env.KV.get("ml:token", "json"));
  if (cached && cached.exp > Date.now() + 60_000) return cached.token;
  const body = new URLSearchParams({ client_id: env.ML_CLIENT_ID, client_secret: env.ML_CLIENT_SECRET });
  const refresh = (env.KV && (await env.KV.get("ml:refresh"))) || env.ML_REFRESH_TOKEN;
  if (refresh) { body.set("grant_type", "refresh_token"); body.set("refresh_token", refresh); }
  else body.set("grant_type", "client_credentials");
  const r = await fetch("https://api.mercadolibre.com/oauth/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" }, body });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.access_token) throw new Error(`Token de Mercado Libre: ${d.message || r.status}`);
  if (env.KV) {
    await env.KV.put("ml:token", JSON.stringify({ token: d.access_token, exp: Date.now() + (d.expires_in || 21600) * 1000 }), { expirationTtl: Math.max(60, (d.expires_in || 21600) - 60) });
    if (d.refresh_token) await env.KV.put("ml:refresh", d.refresh_token); // el refresh token de ML es de un solo uso
  }
  return d.access_token;
}

async function mercadolibre(q, env) {
  const token = await mlToken(env);
  const r = await fetch(`https://api.mercadolibre.com/sites/MLM/search?q=${encodeURIComponent(q)}&limit=20`, { headers: { authorization: `Bearer ${token}`, accept: "application/json" } });
  if (!r.ok) throw new Error(`Mercado Libre respondió ${r.status}`);
  const d = await r.json();
  return (d.results || []).filter(x => x.condition !== "used").map(x => {
    let url = https(x.permalink);
    if (url && env.ML_AFFILIATE_PARAMS) url += (url.includes("?") ? "&" : "?") + env.ML_AFFILIATE_PARAMS;
    return { title: x.title, store: "Mercado Libre", price: num(x.price), was: num(x.original_price), ship: 0, shipNote: x.shipping && x.shipping.free_shipping ? "Envío gratis" : "", url, img: https((x.thumbnail || "").replace(/^http:/, "https:")) };
  });
}

// Modo demostración: precios inventados y marcados como tales, para probar la app sin llaves.
async function demo(q) {
  let h = 2166136261; for (const c of plain(q)) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  const rnd = () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0) % 1000) / 1000;
  const base = 500 + Math.round(rnd() * 9000);
  const stores = ["Mercado Libre", "Amazon México", "Walmart", "Liverpool", "Coppel", "Elektra", "Costco", "Home Depot", "Soriana", "Sam's Club"];
  return stores.filter(() => rnd() > 0.25).map(s => {
    const price = Math.round(base * (0.78 + rnd() * 0.5));
    const was = rnd() > 0.5 ? Math.round(price * (1.1 + rnd() * 0.35)) : 0;
    const ship = rnd() > 0.6 ? 99 + Math.round(rnd() * 100) : 0;
    return { title: `${q} (demo)`, store: s, price, was, ship, shipNote: ship ? "" : "Envío gratis", url: `https://www.google.com/search?tbm=shop&gl=mx&q=${encodeURIComponent(q + " " + s)}`, img: "", demo: true };
  });
}

function providers(env) {
  const list = [];
  if (env.SERPAPI_KEY) list.push(["Google Shopping", serpapi]);
  if (env.ML_CLIENT_ID && env.ML_CLIENT_SECRET) list.push(["Mercado Libre API", mercadolibre]);
  if (!list.length || env.DEMO === "1") list.push(["Demostración", demo]);
  return list;
}

/* ------------------------------------------------------------- búsqueda unificada */
/* ---- entender la búsqueda ---- */
const STOP = new Set("de del la el los las un una unos unas para con sin y o en por al su sus mi que tipo marca modelo nuevo nueva original barato barata precio oferta".split(" "));
const FIX = { tennis: "tenis", tennys: "tenis", tenys: "tenis", zapatilla: "tenis", zapatillas: "tenis", sneakers: "tenis", celular: "celular", cel: "celular", tele: "television", tv: "television", pantalla: "pantalla", lap: "laptop", compu: "computadora" };
const SOFT = new Set("inalambrico inalambricos bluetooth wireless smart inteligente portatil digital electrico electrica automatico automatica pulgada pulgadas grande chico mini pro max plus nuevo hombre hombres mujer mujeres caballero caballeros dama damas nino nina ninos ninas unisex adulto juvenil infantil color negro negra blanco blanca azul rojo roja gris".split(" "));
// Quita la talla/medida ("talla 27", "27 mx", "#27") porque los listados casi nunca la incluyen
function parseQuery(q) {
  let t = plain(q);
  const size = (t.match(/\b(?:talla|tallas|numero|num|no\.?|size|#)\s*([0-9]{1,2}(?:[.,]5)?)\b/) || [])[1] || "";
  t = t.replace(/\b(?:talla|tallas|numero|num|no\.?|size|#)\s*[0-9]{1,2}(?:[.,]5)?\b/g, " ").replace(/\s+/g, " ").trim();
  const words = t.split(" ").filter(Boolean).map(w => FIX[w] || w);
  const stem = w => (w.length > 4 && w.endsWith("es") ? w.slice(0, -2) : w.length > 3 && w.endsWith("s") ? w.slice(0, -1) : w);
  const key = words.filter(w => w.length > 1 && !STOP.has(w) && !SOFT.has(w) && !/^\d+$/.test(w)).map(stem);
  // Google Shopping responde mucho mejor con marca/modelo primero y sin palabras de relleno:
  // "tennis nike para hombre talla 27" -> "nike tenis hombre"
  const useful = words.filter(w => !STOP.has(w));
  const isGen = w => GENERIC.has(stem(w));
  // Lo que se manda a Google: marca/modelo + tipo de producto. Las palabras como "hombre" o "inalámbrico"
  // confunden a Google Shopping (devuelve otras cosas), así que solo se usan para ordenar aquí.
  const core = useful.filter(w => !isGen(w) && !SOFT.has(w)).concat(useful.filter(isGen));
  const searchQ = (core.length ? core : useful.length ? useful : words).join(" ");
  const soft = useful.filter(w => SOFT.has(w));
  const gender = soft.some(w => /^(hombre|hombres|caballero|caballeros)$/.test(w)) ? "h" : soft.some(w => /^(mujer|mujeres|dama|damas)$/.test(w)) ? "m" : soft.some(w => /^(nino|nina|ninos|ninas|infantil|juvenil)$/.test(w)) ? "k" : "";
  return { searchQ: searchQ || plain(q), key, size, gender };
}
// Palabras de tipo de producto: ayudan, pero la marca o el modelo son los que deciden
const GENERIC = new Set("teni zapato zapatilla calzado bota sandalia playera camisa camiseta pantalon jean short sudadera chamarra gorra mochila ropa pantalla television celular telefono smartphone laptop computadora audifono bocina tablet reloj consola freidora licuadora refrigerador lavadora estufa horno microonda cafetera aspiradora colchon silla mesa perfume crema producto articulo".split(" "));
const BRANDS = new Set("nike adidas puma reebok vans converse skechers jordan fila asics newbalance under charly flexi pirma sony samsung apple iphone ipad macbook airpods lg xiaomi redmi motorola huawei honor oppo realme hp dell lenovo asus acer msi toshiba ninja oster hamilton tfal mabe whirlpool frigidaire hisense tcl jbl bose philips panasonic nintendo playstation xbox huggies kleenbebe pampers absorsec chicco graco dewalt truper makita bosch stanley".split(" "));
const INTL = /ebay|aliexpress|temu|wish|shein|banggood|alibaba/i;

function rank(q, rows) {
  const { key } = parseQuery(q);
  const seen = new Set();
  let all = rows.filter(r => r.price > 0 && r.url).map(r => {
    const t = plain(r.title).split(/[^a-z0-9]+/).map(w => FIX[w] || w).join(" ");
    const hits = key.filter(w => t.includes(w)).length;
    return { ...r, match: key.length ? hits / key.length : 1, total: r.price + (r.ship || 0), intl: INTL.test(r.store || "") };
  });
  all = all.filter(r => { const k = r.store + "|" + r.price + "|" + plain(r.title).slice(0, 40); if (seen.has(k)) return false; seen.add(k); return true; });
  const titles = all.map(r => plain(r.title).split(/[^a-z0-9]+/).map(w => FIX[w] || w).join(" "));
  const freq = w => (titles.length ? titles.filter(t => t.includes(w)).length / titles.length : 0);
  // Obligatorias: marcas conocidas, y palabras que traen al menos 30% de los resultados (la tienda las usa de verdad)
  const cand = key.filter(w => !GENERIC.has(w));
  const imp = cand.filter(w => BRANDS.has(w) || freq(w) >= 0.3), gen = key.filter(w => GENERIC.has(w));
  all.forEach(r => {
    const t = plain(r.title).split(/[^a-z0-9]+/).map(w => FIX[w] || w).join(" ");
    r.impOk = imp.every(w => t.includes(w));
    r.genOk = !gen.length || gen.some(w => t.includes(w));
  });
  let out;
  if (imp.length) {
    // Con marca/modelo: solo productos que la tengan. Exactos primero, luego los que no dicen el tipo de producto
    out = all.filter(r => r.demo || (r.impOk && r.genOk));
    const near = all.filter(r => r.impOk && !r.genOk);
    near.forEach(r => (r.similar = true));
    out = out.concat(near);
    if (!out.length) { out = all.filter(r => r.genOk && r.match > 0).slice(0, 20); out.forEach(r => (r.similar = true)); }
  } else {
    out = all.filter(r => r.match >= 0.6 || r.demo);
    if (out.length < 4) { const extra = all.filter(r => !out.includes(r) && r.match > 0).sort((a, b) => b.match - a.match).slice(0, 20); extra.forEach(r => (r.similar = true)); out = out.concat(extra); }
  }
  if (!out.length) { out = all.slice(0, 15); out.forEach(r => (r.similar = true)); }
  // Si pediste de hombre, lo de mujer o niño queda como "parecido" (y al revés)
  const { gender } = parseQuery(q);
  const G = { h: /\b(mujer|mujeres|dama|damas|nina|ninas|nino|ninos|infantil|juvenil|kids|women|womens)\b/, m: /\b(hombre|hombres|caballero|caballeros|nino|ninos|nina|ninas|men|mens)\b/, k: /\b(hombre|hombres|caballero|mujer|mujeres|dama|men|women)\b/ };
  if (gender) out.forEach(r => { if (G[gender].test(plain(r.title))) r.similar = true; });
  // posibles accesorios: muy por debajo de la mediana
  const sorted = out.map(r => r.total).sort((a, b) => a - b);
  const median = sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0;
  // Accesorio: si el título lo dice (funda, cable, almohadillas…) o si cuesta menos del 15% de lo normal
  const ACC = /\b(funda|fundas|case|estuche|cable|cargador|forro|protector|mica|repuesto|refaccion|almohadilla|almohadillas|soporte|correa|plantilla|agujeta|agujetas|calcetin|calcetines|adaptador|control remoto|filtro)\b/;
  const qHasAcc = ACC.test(plain(q));
  // "para Sony", "compatible con iPhone": productos genéricos de otra marca
  const brandsQ = key.filter(w => BRANDS.has(w));
  const forOther = t => /\bcompatible(s)? con\b/.test(t) || brandsQ.some(b => new RegExp("\\b(para|p/|for)\\s+(el\\s+|la\\s+)?" + b + "\\b").test(t));
  out.forEach(r => { const t = plain(r.title); r.suspect = (!qHasAcc && (ACC.test(t) || forOther(t))) || (median > 0 && r.total < median * 0.15); });
  out.sort((a, b) => a.suspect - b.suspect || (a.similar || false) - (b.similar || false) || a.intl - b.intl || a.total - b.total);
  return out.slice(0, 60).map(({ match, impOk, genOk, ...r }) => r);
}

async function search(q, env, { fresh = false } = {}) {
  const key = "s12:" + normQ(q); // cambia el número si cambia la forma de ordenar
  if (!fresh && env.KV) { const c = await env.KV.get(key, "json"); if (c) return { ...c, cached: true }; }
  const srcs = providers(env);
  const { searchQ, size } = parseQuery(q);
  const settled = await Promise.all(srcs.map(async ([name, fn]) => {
    const t = Date.now();
    try { const rows = await Promise.race([fn(searchQ, env), new Promise((_, rej) => setTimeout(() => rej(new Error("Tardó demasiado")), 9000))]); return { name, ok: true, count: rows.length, ms: Date.now() - t, rows }; }
    catch (e) { return { name, ok: false, count: 0, ms: Date.now() - t, error: String(e.message || e), rows: [] }; }
  }));
  // ¿Google no trajo suficientes productos de la marca pedida? Completa con Amazon México.
  if (env.SERPAPI_KEY && !env.NO_AMAZON_FALLBACK) {
    const firstPass = rank(q, settled.flatMap(s => s.rows)).filter(r => !r.similar && !r.intl && !r.suspect);
    if (firstPass.length < 4) {
      const t = Date.now();
      try { const rows = await Promise.race([serpAmazon(searchQ, env), new Promise((_, rej) => setTimeout(() => rej(new Error("Tardó demasiado")), 9000))]); settled.push({ name: "Amazon México", ok: true, count: rows.length, ms: Date.now() - t, rows }); }
      catch (e) { settled.push({ name: "Amazon México", ok: false, count: 0, ms: Date.now() - t, error: String(e.message || e), rows: [] }); }
    }
  }
  const aff = affConfig(env);
  const results = rank(q, settled.flatMap(s => s.rows.map(r => ({ ...r, provider: s.name })))).map(r => {
    const direct = storeDirect({ ...r, url: directUrl(r) }, aff);
    return { ...r, google: direct !== r.url ? r.url : undefined, url: withAffiliate(direct, r.store, aff), aff: withAffiliate(direct, r.store, aff) !== direct };
  });
  const data = { q, searchQ, size, ts: new Date().toISOString(), demo: settled.some(s => s.name === "Demostración"), providers: settled.map(({ rows, ...s }) => s), results };
  if (env.KV && results.length) await env.KV.put(key, JSON.stringify(data), { expirationTtl: CACHE_TTL });
  return { ...data, cached: false };
}

/* ------------------------------------------------------------- lista de seguimiento */
async function loadWatch(env, code) { return (await env.KV.get("w:" + code, "json")) || { items: [], telegram: "" }; }

async function refreshList(env, code, w, { notify = true } = {}) {
  const alerts = [];
  for (const it of w.items) {
    const r = await search(it.name, env);
    const best = r.results.find(x => !x.suspect);
    if (!best) { it.last = { date: today(), none: true }; continue; }
    const prev = (it.history || []).filter(h => h.date !== today()).slice(-1)[0];
    const entry = { date: today(), best: best.total, store: best.store, url: best.url };
    it.history = (it.history || []).filter(h => h.date !== today()).concat(entry).slice(-HISTORY);
    it.last = { ...entry, title: best.title, demo: !!best.demo, offers: r.results.filter(x => !x.suspect).slice(0, 8) };
    const hit = it.target && best.total <= it.target && !(prev && prev.best <= it.target); // avisa solo la primera vez que llega
    const drop = prev && best.total <= prev.best * 0.9;
    if ((hit || drop) && !best.demo) alerts.push({ name: it.name, ...entry, target: it.target, hit, prev: prev && prev.best });
  }
  w.updated = new Date().toISOString();
  await env.KV.put("w:" + code, JSON.stringify(w));
  if (notify && alerts.length && env.TELEGRAM_BOT_TOKEN && w.telegram) {
    const fmt = n => n.toLocaleString("es-MX", { style: "currency", currency: "MXN" });
    const text = alerts.map(a => `🏷️ ${a.name}\n${a.store}: ${fmt(a.best)}${a.hit ? ` (tu objetivo: ${fmt(a.target)})` : ` (antes ${fmt(a.prev)})`}\n${a.url}`).join("\n\n");
    await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: w.telegram, text, disable_web_page_preview: true }) }).catch(() => {});
  }
  return { w, alerts };
}

/* ---------------------------------------------------------------------- router */
async function handle(req, env) {
  const url = new URL(req.url);
  const p = url.pathname;
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-methods": "GET,PUT,POST,OPTIONS", "access-control-allow-headers": "content-type" } });

  if (p === "/api/health") return json({ ok: true, providers: providers(env).map(x => x[0]), kv: !!env.KV, telegram: !!env.TELEGRAM_BOT_TOKEN, affiliates: affConfig(env) });

  if (p === "/api/search") {
    const q = (url.searchParams.get("q") || "").trim().slice(0, 80);
    if (q.length < 2) return json({ error: "Escribe al menos 2 letras" }, 400);
    if (url.searchParams.get("debug") === "1" && env.DEBUG_KEY && url.searchParams.get("key") === env.DEBUG_KEY) {
      // Diagnóstico: títulos crudos que devuelve cada fuente (sin caché)
      const searchQ = url.searchParams.get("asis") === "1" ? q : parseQuery(q).searchQ;
      const out = {}; env.__debugKeys = [];
      const provs = providers(env).concat(env.SERPAPI_KEY ? [["Amazon México", serpAmazon]] : []);
      for (const [name, fn] of provs) { try { out[name] = (await fn(searchQ, env)).map(r => `${r.store} | ${r.price} | ${r.title}`); } catch (e) { out[name] = String(e.message || e); } }
      const stats = {};
      for (const [name, lines] of Object.entries(out)) {
        if (!Array.isArray(lines)) { stats[name] = lines; continue; }
        const stores = {}; for (const l of lines) { const st = l.split(" | ")[0].replace(/ - .*/, ""); stores[st] = (stores[st] || 0) + 1; }
        const words = {}; for (const w of parseQuery(q).key) words[w] = lines.filter(l => plain(l).includes(w)).length;
        stats[name] = { total: lines.length, stores, words };
      }
      if (url.searchParams.get("stats") === "1") return json({ searchQ, keys: env.__debugKeys, stats });
      return json({ searchQ, keys: env.__debugKeys, stats, raw: out });
    }
    return json(await search(q, env));
  }

  if (p.startsWith("/api/watch")) {
    if (!env.KV) return json({ error: "Falta configurar el almacenamiento (KV)" }, 500);
    if (p === "/api/watch" && req.method === "GET") {
      const code = url.searchParams.get("code");
      if (!validCode(code)) return json({ error: "Código inválido" }, 400);
      return json(await loadWatch(env, code));
    }
    if (p === "/api/watch" && req.method === "PUT") {
      const b = await req.json().catch(() => null);
      if (!b || !validCode(b.code) || !Array.isArray(b.items)) return json({ error: "Datos inválidos" }, 400);
      const w = await loadWatch(env, b.code);
      const old = new Map(w.items.map(i => [i.id, i]));
      w.items = b.items.slice(0, MAX_ITEMS).filter(i => i && typeof i.name === "string" && i.name.trim()).map(i => {
        const id = String(i.id || normQ(i.name)).slice(0, 90), prev = old.get(id) || {};
        return { id, name: i.name.trim().slice(0, 80), target: num(i.target) || null, created: prev.created || today(), history: prev.history || [], last: prev.last || null };
      });
      if (typeof b.telegram === "string") w.telegram = b.telegram.replace(/[^\d-]/g, "").slice(0, 20);
      await env.KV.put("w:" + b.code, JSON.stringify(w));
      return json(w);
    }
    if (p === "/api/watch/refresh" && req.method === "POST") {
      const code = url.searchParams.get("code");
      if (!validCode(code)) return json({ error: "Código inválido" }, 400);
      const lockKey = "lock:" + code;
      if (await env.KV.get(lockKey)) return json({ error: "Espera un minuto antes de volver a actualizar" }, 429);
      await env.KV.put(lockKey, "1", { expirationTtl: 60 });
      const { w, alerts } = await refreshList(env, code, await loadWatch(env, code));
      return json({ ...w, alerts });
    }
  }
  return json({ error: "No encontrado" }, 404);
}

export default {
  async fetch(req, env) {
    try { return await handle(req, env); }
    catch (e) { return json({ error: "Error del servidor", detail: String(e.message || e) }, 500); }
  },
  async scheduled(_event, env) {
    if (!env.KV) return;
    let cursor;
    do {
      const page = await env.KV.list({ prefix: "w:", cursor });
      for (const k of page.keys) {
        const w = await env.KV.get(k.name, "json");
        if (w && w.items && w.items.length) await refreshList(env, k.name.slice(2), w);
      }
      cursor = page.list_complete ? null : page.cursor;
    } while (cursor);
  },
};

export { search, rank, normQ, parseQuery, withAffiliate, affConfig };
