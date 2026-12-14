#!/usr/bin/env bash
# ساخت خودکار KV و D1 برای Worker دیوار شهر و افزودن بایندها به wrangler.toml
# به CLOUDFLARE_API_TOKEN و CLOUDFLARE_ACCOUNT_ID نیاز دارد (در GitHub Secrets هستند).
set -euo pipefail

API="https://api.cloudflare.com/client/v4"
AUTH=(-H "Authorization: Bearer ${CLOUDFLARE_API_TOKEN}")
ACCOUNT="${CLOUDFLARE_ACCOUNT_ID}"
KV_NAME="divar-kv"
D1_NAME="divar-db"
TOML="wrangler.toml"
MARK="# --- divar bindings ---"

if [ -z "${CLOUDFLARE_API_TOKEN:-}" ] || [ -z "${ACCOUNT:-}" ]; then
  echo "CLOUDFLARE_API_TOKEN یا CLOUDFLARE_ACCOUNT_ID تنظیم نشده؛ بایندها اضافه نشدند."
  exit 1
fi

# --- KV: پیدا یا ساختن namespace ---
KV_ID=$(curl -sf "${AUTH[@]}" "$API/accounts/$ACCOUNT/storage/kv/namespaces?per_page=100" \
  | python3 -c "import sys,json;ns=json.load(sys.stdin)['result'];print(next((n['id'] for n in ns if n['title']=='$KV_NAME'),''))" || true)
if [ -z "$KV_ID" ]; then
  echo "ساخت KV namespace: $KV_NAME"
  KV_ID=$(curl -sf -X POST "${AUTH[@]}" "$API/accounts/$ACCOUNT/storage/kv/namespaces" \
    -H 'Content-Type: application/json' -d "{\"title\":\"$KV_NAME\"}" \
    | python3 -c "import sys,json;print(json.load(sys.stdin)['result']['id'])")
fi
echo "KV: $KV_ID"

# --- D1: پیدا یا ساختن database ---
D1_ID=$(curl -sf "${AUTH[@]}" "$API/accounts/$ACCOUNT/d1/database?per_page=100" \
  | python3 -c "import sys,json;db=json.load(sys.stdin)['result'];print(next((d['uuid'] for d in db if d['name']=='$D1_NAME'),''))" || true)
if [ -z "$D1_ID" ]; then
  echo "ساخت D1 database: $D1_NAME"
  D1_ID=$(curl -sf -X POST "${AUTH[@]}" "$API/accounts/$ACCOUNT/d1/database" \
    -H 'Content-Type: application/json' -d "{\"name\":\"$D1_NAME\"}" \
    | python3 -c "import sys,json;print(json.load(sys.stdin)['result']['uuid'])")
fi
echo "D1: $D1_ID"

# --- نوشتن بایندها در wrangler.toml (بدون تکرار) ---
python3 - "$TOML" "$MARK" "$KV_NAME" "$KV_ID" "$D1_NAME" "$D1_ID" <<'PY'
import re, sys
path, mark, kv_name, kv_id, d1_name, d1_id = sys.argv[1:]
text = open(path).read()
block = (
    f"{mark}\n"
    f"[[kv_namespaces]]\n"
    f'binding = "KV"\n'
    f'id = "{kv_id}"\n\n'
    f"[[d1_databases]]\n"
    f'binding = "DB"\n'
    f'database_name = "{d1_name}"\n'
    f'database_id = "{d1_id}"\n'
)
pattern = re.compile(re.escape(mark) + r"[\s\S]*?(?=\n\[|\Z)")
text = pattern.sub(mark, text)
text = re.sub(re.escape(mark) + r"\n?", "", text).rstrip() + "\n\n" + block
open(path, "w").write(text)
print("wrangler.toml به‌روز شد.")
PY

echo "بایندها آماده‌اند: KV=$KV_ID ، D1=$D1_ID"
