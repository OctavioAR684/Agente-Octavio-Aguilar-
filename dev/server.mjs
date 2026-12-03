// Servidor local para probar sin Cloudflare:  node dev/server.mjs  →  http://localhost:8787
// Usa un almacenamiento en memoria y, sin llaves, el modo demostración.
import http from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import worker from "../src/worker.js";

const store = new Map();
const KV = {
  async get(k, t) { const v = store.get(k); if (!v || (v.exp && v.exp < Date.now())) return null; return t === "json" ? JSON.parse(v.val) : v.val; },
  async put(k, val, o = {}) { store.set(k, { val, exp: o.expirationTtl ? Date.now() + o.expirationTtl * 1000 : 0 }); },
  async list({ prefix = "" } = {}) { return { keys: [...store.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name })), list_complete: true }; },
};
const env = { KV, DEMO: process.env.DEMO || "0", SERPAPI_KEY: process.env.SERPAPI_KEY, ML_CLIENT_ID: process.env.ML_CLIENT_ID, ML_CLIENT_SECRET: process.env.ML_CLIENT_SECRET, TELEGRAM_BOT_TOKEN: process.env.TELEGRAM_BOT_TOKEN };
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml", ".png": "image/png" };
const root = new URL("../public/", import.meta.url).pathname;

http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost:8787");
  if (url.pathname.startsWith("/api/")) {
    const body = ["GET", "HEAD", "OPTIONS"].includes(req.method) ? undefined : await new Promise(r => { let b = ""; req.on("data", c => (b += c)); req.on("end", () => r(b)); });
    const r = await worker.fetch(new Request(url, { method: req.method, headers: req.headers, body }), env);
    res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(Buffer.from(await r.arrayBuffer())); return;
  }
  let path = normalize(join(root, url.pathname === "/" ? "index.html" : url.pathname));
  if (!path.startsWith(root)) { res.writeHead(403); res.end(); return; }
  try { const f = await readFile(path); res.writeHead(200, { "content-type": types[extname(path)] || "application/octet-stream" }); res.end(f); }
  catch { res.writeHead(404); res.end("No encontrado"); }
}).listen(8787, () => console.log("Cazaofertas local en http://localhost:8787"));

if (process.argv.includes("--cron")) setTimeout(() => worker.scheduled({}, env).then(() => console.log("cron ok")), 500);
