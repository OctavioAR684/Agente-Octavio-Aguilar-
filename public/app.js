{
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const https = u => (typeof u === "string" && /^https:\/\//.test(u) ? u : "");
const mxn = n => Number(n || 0).toLocaleString("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: n % 1 ? 2 : 0 });
const fdate = s => { const m = String(s || "").match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? new Date(+m[1], m[2] - 1, +m[3]).toLocaleDateString("es-MX", { day: "numeric", month: "short" }) : ""; };
const plain = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
const toast = m => { const t = $("toast"); t.textContent = m; t.classList.add("on"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("on"), 2600); };
const LS = { get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };

const E = encodeURIComponent, D = q => E(q.trim().replace(/\s+/g, "-"));
// Tiendas oficiales para buscar directo. Etiquetas: g=general, m=moda/calzado/deporte, e=electrónica, h=hogar, s=súper, f=farmacia
const DIRECT = [
  ["Mercado Libre", "gmeh", q => `https://listado.mercadolibre.com.mx/${D(q)}`],
  ["Amazon México", "gmeh", q => `https://www.amazon.com.mx/s?k=${E(q)}`],
  ["Walmart", "gs", q => `https://www.walmart.com.mx/search?q=${E(q)}`],
  ["Liverpool", "gmeh", q => `https://www.liverpool.com.mx/tienda?s=${E(q)}`],
  ["Coppel", "gmeh", q => `https://www.coppel.com/SearchDisplay?searchTerm=${E(q)}`],
  ["Nike", "m", q => `https://www.nike.com/mx/w?q=${E(q)}`],
  ["Adidas", "m", q => `https://www.adidas.mx/search?q=${E(q)}`],
  ["Puma", "m", q => `https://mx.puma.com/mx/es/search?q=${E(q)}`],
  ["Innovasport", "m", q => `https://www.innovasport.com/search?text=${E(q)}`],
  ["Martí", "m", q => `https://www.marti.mx/search?text=${E(q)}`],
  ["Price Shoes", "m", q => `https://www.priceshoes.com/search?q=${E(q)}`],
  ["Flexi", "m", q => `https://www.flexi.com.mx/search?q=${E(q)}`],
  ["Palacio de Hierro", "m", q => `https://www.elpalaciodehierro.com/buscar?q=${E(q)}`],
  ["Sears", "gmeh", q => `https://www.sears.com.mx/resultados/q=${E(q)}`],
  ["Sanborns", "ge", q => `https://www.sanborns.com.mx/resultados/q=${E(q)}`],
  ["Shein", "m", q => `https://www.shein.com.mx/pdsearch/${E(q)}/`],
  ["Elektra", "ge", q => `https://www.elektra.mx/${E(q)}?_q=${E(q)}&map=ft`],
  ["Cyberpuerta", "e", q => `https://www.cyberpuerta.mx/index.php?cl=search&searchparam=${E(q)}`],
  ["Steren", "e", q => `https://www.steren.com.mx/catalogsearch/result/?q=${E(q)}`],
  ["Office Depot", "eh", q => `https://www.officedepot.com.mx/officedepot/en/search/?text=${E(q)}`],
  ["Home Depot", "h", q => `https://www.homedepot.com.mx/s/${E(q)}`],
  ["Costco", "ghs", q => `https://www.costco.com.mx/search?text=${E(q)}`],
  ["Sam's Club", "ghs", q => `https://www.sams.com.mx/search?q=${E(q)}`],
  ["Bodega Aurrera", "s", q => `https://www.bodegaaurrera.com.mx/search?q=${E(q)}`],
  ["Soriana", "s", q => `https://www.soriana.com/buscar?q=${E(q)}`],
  ["Chedraui", "s", q => `https://www.chedraui.com.mx/${E(q)}?_q=${E(q)}&map=ft`],
  ["Farmacias del Ahorro", "f", q => `https://www.fahorro.com/catalogsearch/result/?q=${E(q)}`],
  ["Farmacias Guadalajara", "f", q => `https://www.farmaciasguadalajara.com/SearchDisplay?searchTerm=${E(q)}`],
  ["Promodescuentos", "g", q => `https://www.promodescuentos.com/search?q=${E(q)}`],
  ["Google Shopping", "g", q => `https://www.google.com/search?tbm=shop&gl=mx&hl=es-419&q=${E(q)}`],
];
const KIND = [
  ["m", /tenis|tennis|zapat|bota|sandalia|tacon|playera|camisa|pantalon|jean|vestido|sudadera|chamarra|ropa|calzado|deport|nike|adidas|puma|reebok|vans|converse|new balance|skechers|jordan|under armour|mochila|gorra|short|leggin|talla/],
  ["e", /celular|iphone|samsung|xiaomi|motorola|laptop|computadora|pantalla|television|tv|audifono|bocina|tablet|ipad|consola|playstation|xbox|nintendo|monitor|impresora|camara|smartwatch|reloj|cargador|disco|memoria|router/],
  ["h", /refrigerador|lavadora|secadora|estufa|horno|microondas|licuadora|freidora|cafetera|aspiradora|colchon|sala|comedor|silla|mesa|herramienta|taladro|pintura|ventilador|clima|minisplit|boiler/],
  ["f", /medicamento|pastilla|vitamina|paracetamol|ibuprofeno|jarabe|crema|shampoo|panal|toallita|farmacia/],
  ["s", /leche|cafe|aceite|arroz|frijol|azucar|huevo|cerveza|refresco|agua|detergente|jabon|papel|despensa|cereal/],
];
function storesFor(q) {
  const t = plain(q), k = (KIND.find(([, re]) => re.test(t)) || ["g"])[0];
  return DIRECT.filter(s => s[1].includes(k)).concat(DIRECT.filter(s => !s[1].includes(k) && s[1].includes("g"))).filter((s, i, a) => a.indexOf(s) === i);
}


/* ---------- estado ---------- */
let code = LS.get("cz-code", "");
if (!/^[a-z0-9]{8,32}$/.test(code)) { const a = new Uint8Array(12); crypto.getRandomValues(a); code = [...a].map(x => "abcdefghjkmnpqrstuvwxyz23456789"[x % 31]).join(""); LS.set("cz-code", code); }
let watch = LS.get("cz-watch", { items: [], telegram: "" });
let data = null, q = "", storeF = "all", sort = "total", showSus = false, loading = false;

const BASE = String(window.CZ_API || "").replace(/\/$/, "");
const NATIVE = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
const PLUG = (window.Capacitor && window.Capacitor.Plugins) || {};
const NOSERVER = NATIVE && !BASE;
async function api(path, opt = {}) {
  if (NOSERVER) throw new Error("La app aún no está conectada a su servidor de precios");
  const r = await fetch(BASE + path, { headers: { "content-type": "application/json" }, ...opt });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || `Error ${r.status}`);
  return d;
}

/* ---------- búsqueda ---------- */
async function search(v) {
  q = v.trim(); $("q").value = q; if (q.length < 2) return;
  tab("buscar"); storeF = "all"; loading = true; data = null; render();
  history.replaceState(null, "", "?q=" + E(q));
  try { data = await api("/api/search?q=" + E(q)); }
  catch (e) { data = { error: e.message, results: [], providers: [] }; }
  loading = false; render();
}

function view() {
  let rows = (data && data.results) || [];
  if (!showSus) rows = rows.filter(r => !r.suspect);
  if (storeF !== "all") rows = rows.filter(r => r.store === storeF);
  rows = rows.slice();
  if (sort === "off") rows.sort((a, b) => (b.was ? 1 - b.price / b.was : 0) - (a.was ? 1 - a.price / a.was : 0));
  else rows.sort((a, b) => (a.intl || false) - (b.intl || false) || (a.similar || false) - (b.similar || false) || a.total - b.total);
  return rows;
}

function render() {
  const el = $("res");
  const shops = q ? storesFor(q) : [];
  const directLinks = q ? `<h3 style="font-size:18px;margin:26px 0 4px">Búscalo también directo en la tienda</h3><div class="links">${shops.map(([n, , f]) => `<a href="${esc(f(q))}" target="_blank" rel="noopener">${esc(n)} ↗</a>`).join("")}</div>` : "";
  const shopGrid = q ? `<div class="sgrid">${shops.slice(0, 12).map(([n, , f]) => `<a class="btn y" href="${esc(f(q))}" target="_blank" rel="noopener">${esc(n)} ↗</a>`).join("")}</div>` : "";
  if (loading) { el.innerHTML = `<p class="mut">Buscando "${esc(q)}" en todas las fuentes…</p><div class="list"><div class="skel"></div><div class="skel"></div><div class="skel"></div></div>`; return; }
  if (!data) {
    const rec = LS.get("cz-recent", []);
    el.innerHTML = `<div class="empty">Escribe un producto arriba para comparar precios al instante.${rec.length ? `<div class="links" style="justify-content:center;margin-top:14px">${rec.map(r => `<a href="#" data-s="${esc(r)}">${esc(r)}</a>`).join("")}</div>` : ""}</div>`; return;
  }
  if (data.error) { el.innerHTML = `<div class="demo"><b>No se pudo consultar precios en vivo</b> (${esc(data.error)}). Búscalo directo en las tiendas oficiales, ya con tu búsqueda escrita:</div>${shopGrid}${directLinks}`; return; }
  const all = data.results.filter(r => showSus || !r.suspect), rows = view();
  const stores = [...new Set(all.map(r => r.store))];
  const pool = all.filter(r => !r.intl && !r.similar), best = (pool.length ? pool : all.filter(r => !r.intl).length ? all.filter(r => !r.intl) : all).slice().sort((a, b) => a.total - b.total)[0];
  const max = all.reduce((m, r) => Math.max(m, r.total), 0);
  const following = watch.items.some(i => plain(i.name) === plain(q));
  const prov = data.providers.map(p => `${p.name}: ${p.ok ? p.count + " resultados" : "sin respuesta"}`).join(" · ");
  el.innerHTML = `
    ${data.demo ? `<div class="demo"><b>Precios de demostración.</b> El servidor aún no tiene llaves de Google Shopping o Mercado Libre, así que estos precios son de ejemplo para probar la app. Sigue la guía para activar los reales.</div>` : ""}
    ${data.size ? `<div class="demo" style="border-color:var(--line)">Buscamos <b>${esc(data.searchQ || q)}</b>. Las tiendas casi nunca ponen la talla en el listado: <b>confirma la talla ${esc(data.size)}</b> al abrir la oferta.</div>` : ""}
    ${data.results.length && data.results.every(r => r.similar) ? `<div class="demo" style="border-color:var(--line)">No hubo coincidencias exactas; te mostramos los productos <b>más parecidos</b>. Prueba agregando el modelo (por ejemplo, "Air Max" o "Court Vision").</div>` : ""}
    ${best ? `<div class="hero"><div><span class="mut">Mejor precio para "${esc(q)}"</span><div class="big">${mxn(best.total)}</div>
      <div style="margin-top:6px"><span class="st">${esc(best.store)}</span> · <span class="mut">${esc(best.title)}</span></div>
      ${max > best.total ? `<span class="save" style="margin-top:8px">Hasta ${mxn(max - best.total)} menos que la opción más cara</span>` : ""}</div>
      <div class="acts"><a class="btn" href="${esc(https(best.url))}" target="_blank" rel="noopener">Ir a la tienda ↗</a>
      <button class="btn alt" data-follow ${following ? "disabled" : ""}>${following ? "Ya lo sigues" : "Seguir precio"}</button>${canShare() ? `<button class="btn alt" data-share>Compartir</button>` : ""}</div></div>` : `<div class="demo"><b>No encontramos precios en línea para "${esc(q)}".</b> Búscalo directo en las tiendas oficiales, ya con tu búsqueda escrita:</div>${shopGrid}`}
    ${all.length ? `<div class="chips" role="group" aria-label="Filtrar por tienda"><button data-f="all" aria-pressed="${storeF === "all"}">Todas (${all.length})</button>${stores.map(s => `<button data-f="${esc(s)}" aria-pressed="${storeF === s}">${esc(s)} (${all.filter(r => r.store === s).length})</button>`).join("")}</div>
    <div class="bar"><select id="sort" aria-label="Ordenar"><option value="total"${sort === "total" ? " selected" : ""}>Más barato primero</option><option value="off"${sort === "off" ? " selected" : ""}>Mayor descuento</option></select>
      <label class="chk"><input type="checkbox" id="sus"${showSus ? " checked" : ""}> Mostrar posibles accesorios</label></div>
    <div class="list">${rows.map(r => {
      const off = r.was > r.price ? Math.round((1 - r.price / r.was) * 100) : 0, img = https(r.img);
      return `<article class="of${r === best ? " best" : ""}">${img ? `<img src="${esc(img)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<div class="ph">${esc(r.store.slice(0, 1))}</div>`}
        <div><div class="st">${esc(r.store)}${r.suspect ? ' <span class="mut">· posible accesorio</span>' : ""}${r.intl ? ' <span class="mut">· envío internacional</span>' : ""}${r.similar && !data.results.every(x => x.similar) ? ' <span class="mut">· parecido</span>' : ""}</div><h3>${esc(r.title)}</h3>
        <span class="mut">${r.ship ? "Envío " + mxn(r.ship) : esc(r.shipNote || "Envío según tienda")} · vía ${esc(r.provider)}</span></div>
        <div class="pr"><div>${off ? `<span class="was">${mxn(r.was)}</span> <span class="save g">-${off}%</span>` : ""}</div><b>${mxn(r.total)}</b>
        <a class="btn y sm" href="${esc(https(r.url))}" target="_blank" rel="noopener">Ver oferta ↗</a></div></article>`;
    }).join("")}</div>` : ""}
    <p class="mut" style="margin-top:14px">${esc(prov)}${data.cached ? " · resultado guardado de hace unos minutos" : ""}. Confirma el precio en la tienda antes de pagar.</p>
    ${directLinks}`;
}

/* ---------- seguimiento ---------- */
async function saveWatch() {
  LS.set("cz-watch", watch);
  try { watch = await api("/api/watch", { method: "PUT", body: JSON.stringify({ code, items: watch.items.map(i => ({ id: i.id, name: i.name, target: i.target })), telegram: watch.telegram || "" }) }); LS.set("cz-watch", watch); }
  catch (e) { toast("Guardado en este dispositivo; no se pudo sincronizar"); }
  renderWL();
}
async function loadWatch() {
  try { watch = await api("/api/watch?code=" + code); LS.set("cz-watch", watch); } catch {}
  renderWL(); if (data) render();
}
function spark(h) {
  const v = (h || []).map(x => x.best).filter(x => x > 0);
  if (v.length < 2) return "";
  const mn = Math.min(...v), mx = Math.max(...v), r = mx - mn || 1;
  const pts = v.map((x, i) => `${(i / (v.length - 1) * 100).toFixed(1)},${(26 - (x - mn) / r * 22).toFixed(1)}`).join(" ");
  return `<svg class="spark" viewBox="0 0 100 30" preserveAspectRatio="none" role="img" aria-label="Historial de ${mxn(v[0])} a ${mxn(v[v.length - 1])}"><polyline points="${pts}" fill="none" stroke="var(--r)" stroke-width="2" vector-effect="non-scaling-stroke"/></svg><span class="mut" style="font-size:13px">Mínimo ${mxn(mn)} · máximo ${mxn(mx)} · ${v.length} días</span>`;
}
function renderWL() {
  if (!watch.items.length) { $("wl").innerHTML = `<div class="empty">Aún no sigues productos. Busca algo y toca "Seguir precio".</div>`; return; }
  $("wl").innerHTML = watch.items.map((it, i) => {
    const l = it.last && !it.last.none ? it.last : null, hit = it.target && l && l.best <= it.target;
    return `<article class="wi${hit ? " hit" : ""}"><h3>${esc(it.name)}</h3>
      ${l ? `<div class="big" style="font-size:34px">${mxn(l.best)}</div><span class="mut">${esc(l.store)} · ${fdate(l.date)}${l.demo ? " · demostración" : ""}</span>` : `<span class="mut">${it.last ? "Sin precios confiables en la última revisión" : "Esperando la primera revisión"}</span>`}
      ${it.target ? `<span class="${hit ? "save g" : "mut"}" style="align-self:start">${hit ? "¡Llegó a tu objetivo de " + mxn(it.target) + "!" : "Objetivo: " + mxn(it.target)}</span>` : ""}
      ${spark(it.history)}
      <form data-t="${i}" style="display:flex;gap:6px"><input class="inp" style="flex:1" type="number" min="0" inputmode="decimal" placeholder="Precio objetivo" value="${it.target || ""}" aria-label="Precio objetivo"><button class="btn sm">Guardar</button></form>
      <div style="display:flex;gap:8px;flex-wrap:wrap">${l && https(l.url) ? `<a class="btn y sm" href="${esc(l.url)}" target="_blank" rel="noopener">Ir a la oferta ↗</a>` : ""}<button class="btn alt sm" data-o="${i}">Comparar</button><button class="btn alt sm" data-d="${i}">Quitar</button></div></article>`;
  }).join("");
}


/* ---------- funciones del teléfono ---------- */
function canShare() { return !!(PLUG.Share || navigator.share); }
async function share() {
  const best = data && data.results && data.results.find(r => !r.suspect);
  if (!best) return;
  const text = `${q}: ${mxn(best.total)} en ${best.store} (encontrado con Cazaofertas MX)`;
  try { if (PLUG.Share) await PLUG.Share.share({ title: "Cazaofertas MX", text, url: https(best.url) || undefined }); else await navigator.share({ title: "Cazaofertas MX", text, url: https(best.url) || undefined }); } catch {}
}
async function scan() {
  const S = PLUG.BarcodeScanner;
  try {
    if (S.isGoogleBarcodeScannerModuleAvailable) {
      const { available } = await S.isGoogleBarcodeScannerModuleAvailable().catch(() => ({ available: true }));
      if (!available) { await S.installGoogleBarcodeScannerModule(); return toast("Preparando el escáner, intenta de nuevo en unos segundos"); }
    }
    const { barcodes } = await S.scan();
    const v = barcodes && barcodes[0] && (barcodes[0].rawValue || barcodes[0].displayValue);
    if (v) search(String(v)); else toast("No se leyó ningún código");
  } catch (e) { toast("No se pudo usar la cámara"); }
}

/* ---------- navegación y eventos ---------- */
function tab(t) {
  for (const b of document.querySelectorAll("#tabs button")) b.setAttribute("aria-selected", b.dataset.t === t);
  for (const s of document.querySelectorAll(".sec")) s.classList.toggle("on", s.id === "s-" + t);
}
$("tabs").addEventListener("click", e => { const b = e.target.closest("[data-t]"); if (b) tab(b.dataset.t); });
$("sb").addEventListener("submit", e => {
  e.preventDefault(); const v = $("q").value.trim(); if (v.length < 2) return toast("Escribe al menos 2 letras");
  LS.set("cz-recent", [v].concat(LS.get("cz-recent", []).filter(x => plain(x) !== plain(v))).slice(0, 6)); search(v);
});
$("res").addEventListener("click", async e => {
  const s = e.target.closest("[data-s]"); if (s) { e.preventDefault(); return search(s.dataset.s); }
  const f = e.target.closest("[data-f]"); if (f) { storeF = f.dataset.f; return render(); }
  if (e.target.closest("[data-share]")) return share();
  if (e.target.closest("[data-follow]")) {
    watch.items.push({ id: plain(q).slice(0, 90), name: q, target: null, history: [], last: null });
    render(); toast("Siguiendo. Ponle un precio objetivo en Mis productos"); await saveWatch();
    try { watch = await api("/api/watch/refresh?code=" + code, { method: "POST" }); LS.set("cz-watch", watch); renderWL(); } catch {}
  }
});
$("res").addEventListener("change", e => { if (e.target.id === "sort") { sort = e.target.value; render(); } if (e.target.id === "sus") { showSus = e.target.checked; render(); } });
$("wl").addEventListener("click", async e => {
  const o = e.target.closest("[data-o]"), d = e.target.closest("[data-d]");
  if (o) search(watch.items[+o.dataset.o].name);
  if (d) { watch.items.splice(+d.dataset.d, 1); toast("Producto quitado"); await saveWatch(); }
});
$("wl").addEventListener("submit", async e => { e.preventDefault(); const f = e.target, it = watch.items[+f.dataset.t], v = parseFloat(f.querySelector("input").value); it.target = v > 0 ? v : null; toast(it.target ? "Objetivo guardado: " + mxn(it.target) : "Objetivo quitado"); await saveWatch(); });
$("refresh").addEventListener("click", async e => {
  const b = e.target; b.disabled = true; b.textContent = "Actualizando…";
  try { const r = await api("/api/watch/refresh?code=" + code, { method: "POST" }); watch = r; LS.set("cz-watch", watch); renderWL(); toast(r.alerts && r.alerts.length ? `¡${r.alerts.length} producto(s) bajaron de precio!` : "Precios actualizados"); }
  catch (err) { toast(err.message); }
  b.disabled = false; b.textContent = "Actualizar precios ahora";
});
$("copy").addEventListener("click", async () => { try { await navigator.clipboard.writeText(code); toast("Código copiado"); } catch { toast("Copia el código a mano: " + code); } });
$("link").addEventListener("submit", async e => {
  e.preventDefault(); const v = $("nc").value.trim().toLowerCase();
  if (!/^[a-z0-9]{8,32}$/.test(v)) return toast("Ese código no es válido");
  code = v; LS.set("cz-code", code); $("code").textContent = code; $("nc").value = ""; await loadWatch(); toast("Dispositivo vinculado"); tab("productos");
});
$("tgf").addEventListener("submit", async e => { e.preventDefault(); watch.telegram = $("tg").value.replace(/[^\d-]/g, ""); await saveWatch(); toast(watch.telegram ? "Avisos por Telegram activados" : "Avisos por Telegram desactivados"); });

/* ---------- inicio ---------- */
$("code").textContent = code; $("tg").value = watch.telegram || "";
render(); renderWL();
api("/api/health").then(h => {
  const real = h.providers.filter(p => p !== "Demostración");
  $("meta").textContent = real.length ? `Precios en vivo de: ${real.join(", ")}` : "Modo demostración: faltan las llaves de las fuentes de precios";
  $("health").textContent = `Fuentes activas: ${h.providers.join(", ")}. Almacenamiento: ${h.kv ? "listo" : "falta configurar"}. Avisos por Telegram: ${h.telegram ? "disponibles" : "no configurados"}.`;
}).catch(() => { $("meta").textContent = "Sin conexión con el servidor"; $("health").textContent = "No se pudo contactar al servidor."; });
loadWatch();
const p = new URLSearchParams(location.search).get("q"); if (p) search(p);
if (!NATIVE && "serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
if (PLUG.BarcodeScanner) { $("scan").hidden = false; $("scan").addEventListener("click", scan); }
}
