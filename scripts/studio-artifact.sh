#!/usr/bin/env bash
# Prepares dist/apps/web/browser for hosting as a Claude artifact (studio mode):
# relative base href, no Cloudflare headers, and every .glb model also as
# base64 text, since the artifact host does not serve .glb files.
set -euo pipefail
OUT="${1:-dist/apps/web/browser}"
sed -i 's|<base href="/"/>|<base href="./"/>|' "$OUT/index.html"
sed -i "s|<title>Hivefloor</title>|<title>Deb's Agent Studio</title>|" "$OUT/index.html"
rm -f "$OUT/_headers"
for model in "$OUT"/models/*.glb; do
  base64 -w0 "$model" > "$model.b64.txt"
  rm "$model"
done
echo "Ready: $OUT"
