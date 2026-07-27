#!/bin/sh
# Staging health + login smoke test (run on server as deploy)
#   bash /opt/saassupportmi-staging/scripts/smoke-staging-login.sh
set -eu

ROOT="${SAASSUPPORTMI_STAGING_ROOT:-/opt/saassupportmi-staging}"
cd "$ROOT"
ENV_FILE=".env.staging"
COMPOSE="docker compose -f docker-compose.staging.yml --env-file ${ENV_FILE}"

get_env() {
  grep "^${1}=" "$ENV_FILE" | cut -d= -f2- | tr -d '\r' | sed 's/^"//;s/"$//;s/^'"'"'//;s/'"'"'$//'
}

normalize() {
  key="$1"
  grep -q "^${key}=" "$ENV_FILE" 2>/dev/null || return 0
  val=$(get_env "$key")
  grep -v "^${key}=" "$ENV_FILE" > "${ENV_FILE}.tmp" || true
  mv "${ENV_FILE}.tmp" "$ENV_FILE"
  printf '%s=%s\n' "$key" "$val" >> "$ENV_FILE"
}

echo "=== normalize env quotes ==="
for k in DB_USER DB_NAME DB_PASSWORD SA_L1_EMAIL SA_L2_EMAIL SA_L1_PHONE SA_L2_PHONE SA_L1_PASSWORD SA_L2_PASSWORD; do
  normalize "$k"
done
chmod 600 "$ENV_FILE"

echo "=== users in DB ==="
DB_USER=$(get_env DB_USER)
DB_NAME=$(get_env DB_NAME)
$COMPOSE exec -T saassupportmi_staging_database \
  psql -U "$DB_USER" -d "$DB_NAME" \
  -c 'SELECT email, role, "isActive", ("organizationId" IS NULL) AS org_null FROM users ORDER BY email;'

echo "=== seed ==="
$COMPOSE run --rm --no-deps -e NODE_ENV=staging saassupportmi_staging_backend node dist/seed.mjs

L1_EMAIL=$(get_env SA_L1_EMAIL)
L1_PASS=$(get_env SA_L1_PASSWORD)
L2_EMAIL=$(get_env SA_L2_EMAIL)
L2_PASS=$(get_env SA_L2_PASSWORD)

echo "=== login smoke (no secrets printed) ==="
echo "platform email: $L1_EMAIL"
echo "org email: $L2_EMAIL / slug=demo"

python3 - "$L1_EMAIL" "$L1_PASS" "$L2_EMAIL" "$L2_PASS" <<'PY'
import json, sys, urllib.request
l1e, l1p, l2e, l2p = sys.argv[1:5]

def post(url, payload, label):
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode(),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            d = json.loads(r.read().decode())
            u = (d.get("data") or {}).get("user") or {}
            print(label, "OK", "token=", bool((d.get("data") or {}).get("token")), "role=", u.get("role"))
    except Exception as e:
        body = ""
        if hasattr(e, "read"):
            body = e.read().decode()[:200]
        print(label, "FAIL", getattr(e, "code", e), body)

post("http://127.0.0.1:8009/api/v1/auth/platform/login", {"email": l1e, "password": l1p}, "platform")
post("http://127.0.0.1:8009/api/v1/auth/org/login", {"email": l2e, "password": l2p, "orgSlug": "demo"}, "org")
PY

echo "=== done ==="
