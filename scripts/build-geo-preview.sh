#!/usr/bin/env bash
# Gera a prévia estática do HUD geoespacial (sem Next/servidor) em $1.
set -euo pipefail
OUT=${1:-dist/geo-preview}; mkdir -p "$OUT"
npx esbuild src/features/geo/preview-entry.tsx --bundle --minify --format=esm --jsx=automatic --target=es2020 \
  --define:process.env.NEXT_PUBLIC_BASEMAP_URL=undefined --define:process.env.NODE_ENV='"production"' \
  --loader:.css=css --outfile="$OUT/app.js" --log-level=warning
npx @tailwindcss/cli -i src/features/geo/geo.css -o "$OUT/hud.css" --minify 2>/dev/null
cat > "$OUT/index.html" <<'HTML'
<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>NEXO · Mapa de talhões (prévia)</title>
<link rel="icon" href="data:,">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;600&display=swap">
<link rel="stylesheet" href="app.css">
<link rel="stylesheet" href="hud.css">
</head>
<body>
<div id="root"></div>
<script type="module" src="app.js"></script>
</body>
</html>
HTML
echo "prévia em $OUT"
