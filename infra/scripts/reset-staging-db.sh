#!/bin/sh
# Reset SaaSSupportMi staging DB and re-seed. Run on server as deploy:
#   bash /opt/saassupportmi-staging/scripts/reset-staging-db.sh
set -euo pipefail

ROOT="${SAASSUPPORTMI_STAGING_ROOT:-/opt/saassupportmi-staging}"
cd "$ROOT"

ENV_FILE=".env.staging"
COMPOSE="docker compose -f docker-compose.staging.yml --env-file ${ENV_FILE}"

normalize_env_value() {
  key="$1"
  if ! grep -q "^${key}=" "$ENV_FILE" 2>/dev/null; then
    return 0
  fi
  val=$(grep "^${key}=" "$ENV_FILE" | sed "s/^${key}=//" | tr -d '\r' | sed 's/^"//; s/"$//; s/^'"'"'//; s/'"'"'$//')
  grep -v "^${key}=" "$ENV_FILE" > "${ENV_FILE}.tmp" || true
  mv "${ENV_FILE}.tmp" "$ENV_FILE"
  printf '%s=%s\n' "$key" "$val" >> "$ENV_FILE"
}

echo "=== normalise env (strip surrounding quotes) ==="
for k in DB_USER DB_NAME DB_PASSWORD SA_L1_EMAIL SA_L2_EMAIL SA_L1_PHONE SA_L2_PHONE SA_L1_PASSWORD SA_L2_PASSWORD; do
  normalize_env_value "$k"
done
chmod 600 "$ENV_FILE"

echo "=== stop staging app containers ==="
$COMPOSE stop saassupportmi_staging_frontend saassupportmi_staging_backend saassupportmi_staging_storage 2>/dev/null || true

echo "=== start database ==="
$COMPOSE up -d saassupportmi_staging_database
DB_USER=$(grep ^DB_USER= "$ENV_FILE" | cut -d= -f2)
DB_NAME=$(grep ^DB_NAME= "$ENV_FILE" | cut -d= -f2)
for i in $(seq 1 30); do
  if $COMPOSE exec -T saassupportmi_staging_database pg_isready -U "$DB_USER" -d "$DB_NAME" >/dev/null 2>&1; then
    echo "database ready"
    break
  fi
  sleep 2
done

echo "=== prisma migrate reset (drop all + reapply) ==="
$COMPOSE run --rm --no-deps -e NODE_ENV=staging saassupportmi_staging_backend \
  npx prisma migrate reset --force || true

echo "=== seed (always run after reset) ==="
$COMPOSE run --rm --no-deps -e NODE_ENV=staging saassupportmi_staging_backend node dist/seed.mjs

echo "=== restart full stack ==="
$COMPOSE up -d --no-build

echo "=== done ==="
sleep 6
wget -qO- http://127.0.0.1:8009/api/v1/health || true
echo
grep -E '^SA_L[12]_(EMAIL|PASSWORD)=' "$ENV_FILE"
