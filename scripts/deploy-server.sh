#!/usr/bin/env bash
# Publica el servidor en Cloudflare: crea el almacenamiento KV si falta, sube las llaves
# y deja la dirección del servidor en CZ_API_URL para que la app se conecte sola.
set -euo pipefail
W="npx --yes wrangler@4"

# 1) Almacenamiento KV llamado "cazaofertas-datos" (se crea una sola vez)
ID=$($W kv namespace list 2>/dev/null | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const a=JSON.parse(s.slice(s.indexOf("[")));const n=a.find(x=>x.title==="cazaofertas-datos");process.stdout.write(n?n.id:"")}catch{}})')
if [ -z "$ID" ]; then
  OUT=$($W kv namespace create cazaofertas-datos 2>&1 || true); echo "$OUT"
  ID=$(echo "$OUT" | grep -oE '[0-9a-f]{32}' | head -1)
fi
[ -n "$ID" ] || { echo "No se pudo crear el almacenamiento KV. Revisa que el token tenga permiso de Workers KV."; exit 1; }
sed -i "s/^id = \".*\"/id = \"$ID\"/" wrangler.toml

# 2) Publicar
OUT=$($W deploy 2>&1) || { echo "$OUT"; echo "Si dice que falta un subdominio workers.dev, entra una vez a Workers & Pages en Cloudflare y elige uno."; exit 1; }
echo "$OUT"
URL=$(echo "$OUT" | grep -oE 'https://[a-zA-Z0-9.-]+\.workers\.dev' | head -1)

# 3) Llaves de las fuentes de precios (solo las que existan)
for k in SERPAPI_KEY ML_CLIENT_ID ML_CLIENT_SECRET ML_REFRESH_TOKEN TELEGRAM_BOT_TOKEN AFFILIATES AMAZON_TAG; do
  v="${!k:-}"; [ -n "$v" ] && printf '%s' "$v" | $W secret put "$k" >/dev/null && echo "Llave $k cargada"
done

if [ -n "$URL" ]; then
  echo "Servidor en línea: $URL"
  [ -n "${GITHUB_ENV:-}" ] && echo "CZ_API_URL=$URL" >> "$GITHUB_ENV"
  curl -s "$URL/api/health" || true
fi
