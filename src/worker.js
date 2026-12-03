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

/* -------------------------------------------------------------- fuentes de precios */
// Cada fuente devuelve [{title, store, price, was, ship, url, img, rating, reviews}]

async function serpapi(q, env) {
  const u = new URL("https://serpapi.com/search.json");
  u.search = new URLSearchParams({ engine: "google_shopping", q, gl: "mx", hl: "es-419", google_domain: "google.com.mx", api_key: env.SERPAPI_KEY }).toString();
  const r = await fetch(u, { cf: { cacheTtl: 0 } });
  if (!r.ok) throw new Error(`SerpApi respondió ${r.status}`);
  const d = await r.json();
  if (d.error) throw new Error(d.error);
  return (d.shopping_results || []).filter(x => !x.second_hand_condition).map(x => ({
    title: x.title, store: storeName(x.source), price: num(x.extracted_price), was: num(x.extracted_old_price),
    ship: 0, shipNote: x.delivery || "",
    url: https(x.link) || https(x.product_link), img: https(x.thumbnail), rating: num(x.rating), reviews: num(x.reviews),
  }));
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
function rank(q, rows) {
  const words = plain(q).split(/\s+/).filter(w => w.length > 2);
  const seen = new Set();
  let out = rows.filter(r => r.price > 0 && r.url).map(r => {
    const t = plain(r.title);
    const hits = words.filter(w => t.includes(w)).length;
    return { ...r, match: words.length ? hits / words.length : 1, total: r.price + (r.ship || 0) };
  }).filter(r => r.match >= 0.5 || r.demo);
  out = out.filter(r => { const k = r.store + "|" + r.price + "|" + plain(r.title).slice(0, 40); if (seen.has(k)) return false; seen.add(k); return true; });
  // posibles accesorios: muy por debajo de la mediana
  const sorted = out.map(r => r.total).sort((a, b) => a - b);
  const median = sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0;
  out.forEach(r => (r.suspect = median > 0 && r.total < median * 0.3));
  out.sort((a, b) => a.suspect - b.suspect || a.total - b.total);
  return out.slice(0, 60).map(({ match, ...r }) => r);
}

async function search(q, env, { fresh = false } = {}) {
  const key = "s:" + normQ(q);
  if (!fresh && env.KV) { const c = await env.KV.get(key, "json"); if (c) return { ...c, cached: true }; }
  const srcs = providers(env);
  const settled = await Promise.all(srcs.map(async ([name, fn]) => {
    const t = Date.now();
    try { const rows = await Promise.race([fn(q, env), new Promise((_, rej) => setTimeout(() => rej(new Error("Tardó demasiado")), 9000))]); return { name, ok: true, count: rows.length, ms: Date.now() - t, rows }; }
    catch (e) { return { name, ok: false, count: 0, ms: Date.now() - t, error: String(e.message || e), rows: [] }; }
  }));
  const results = rank(q, settled.flatMap(s => s.rows.map(r => ({ ...r, provider: s.name }))));
  const data = { q, ts: new Date().toISOString(), demo: settled.some(s => s.name === "Demostración"), providers: settled.map(({ rows, ...s }) => s), results };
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

  if (p === "/api/health") return json({ ok: true, providers: providers(env).map(x => x[0]), kv: !!env.KV, telegram: !!env.TELEGRAM_BOT_TOKEN });

  if (p === "/api/search") {
    const q = (url.searchParams.get("q") || "").trim().slice(0, 80);
    if (q.length < 2) return json({ error: "Escribe al menos 2 letras" }, 400);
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

export { search, rank, normQ };
