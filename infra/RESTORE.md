# SaaSSupportMi — Disaster Recovery / Restore Runbook

Use this when restoring production (or staging) from an encrypted backup.

## Preconditions

1. Confirm the backup file exists under `${DATA_ROOT}/backups/`  
   - Default prod: `/mnt/racca-data/saassupportmi/backups/`
2. You have `BACKUP_ENCRYPTION_KEY` (same key used at backup time).
3. Schedule a maintenance window — **drain traffic first**.

## Drain traffic (blue/green)

```bash
# On the host as deploy user
cd /opt/saassupportmi

# Option A: point nginx at a maintenance page / standby only after stopping app
# Flip to a known-good slot first if one is healthy, then stop the bad slot.

# Stop active app containers (adjust slot a/b as needed)
docker compose -f docker-compose.yml -f docker-compose.blue-green.yml \
  --env-file .env.production stop saassupportmi_backend_a saassupportmi_frontend_a \
  saassupportmi_backend_b saassupportmi_frontend_b || true
```

Do **not** leave write traffic hitting Postgres during restore.

## Database restore

```bash
export BACKUP_ENCRYPTION_KEY='…'
export DATA_ROOT=/mnt/racca-data/saassupportmi
export DB_CONTAINER=SaaSSupportMi_database
export DB_USER=saassupportmi_user
export DB_NAME=saassupportmi

# Prefer a recent *.sql.gz.enc
bash /opt/saassupportmi/scripts/saassupportmi-restore-backup.sh \
  "$DATA_ROOT/backups/database/saassupportmi-db-YYYYMMDD-HHMMSS.sql.gz.enc"
```

If the restore script loads into a live DB with existing schema conflicts:

1. Stop API containers (already done).
2. Drop and recreate the app database (destructive — only with a known-good backup):

```bash
docker exec -i "$DB_CONTAINER" psql -U "$DB_USER" -d postgres -c \
  "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '$DB_NAME' AND pid <> pg_backend_pid();"
docker exec -i "$DB_CONTAINER" psql -U "$DB_USER" -d postgres -c "DROP DATABASE IF EXISTS $DB_NAME;"
docker exec -i "$DB_CONTAINER" psql -U "$DB_USER" -d postgres -c "CREATE DATABASE $DB_NAME OWNER $DB_USER;"
```

3. Re-run the restore script.
4. Run migrations (never rely on container boot migrate):

```bash
docker compose -f docker-compose.yml -f docker-compose.blue-green.yml \
  --env-file .env.production --profile migrate up saassupportmi_migrate --no-build
```

## Uploads restore

```bash
bash /opt/saassupportmi/scripts/saassupportmi-restore-backup.sh \
  "$DATA_ROOT/backups/uploads/saassupportmi-uploads-YYYYMMDD-HHMMSS.tar.gz.enc"
```

Verify files land under `${DATA_ROOT}/uploads` (including `orgs/<orgId>/…` shards).

## Bring traffic back

1. Start shared services + one backend/frontend slot.
2. Health-check: `curl -sf http://127.0.0.1:8008/api/v1/health`
3. Flip nginx upstreams with `saassupportmi-flip-traffic.sh`.
4. Smoke-test login, tickets list, attachment download.

## Verification checklist

- [ ] `/api/v1/health` returns `{ db: { status: "healthy" } }`
- [ ] Org login works; branch switcher loads
- [ ] Ticket list + detail load for INTERNAL and EXTERNAL
- [ ] Upload download works for a known attachment
- [ ] Latest backup age under 24h after next scheduled run

## Alerts

Set `BACKUP_ALERT_WEBHOOK_URL` on the backup container so failed scheduled backups post to Discord/Slack-compatible webhooks.
