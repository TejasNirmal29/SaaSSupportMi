# SaaSSupportMi — first deploy bootstrap (blue/green)

CI never uses passwordless broad sudo. The `deploy` user writes under `/opt/saassupportmi`
and runs Docker + a **scoped** nginx flip (see `infra/sudoers/saassupportmi-deploy`).

Data disk is **`/mnt/racca-data`** (shared with CRMMI / Geofence). See `infra/PORTS.md`.

## Public hostnames (DNS)

Point both A records to **`43.242.226.33`**:

| Host | Role |
|------|------|
| `supportmi.raccainfotech.com` | Production (blue/green → 3008/8008 or 3010/8010) |
| `staging.supportmi.raccainfotech.com` | Staging (→ 3009/8009) |

Legacy SupportMi stays on **`igi.iravya.ai`** — do not move that site onto this hostname.

## One-time production (as admin with sudo)

```bash
sudo make bootstrap-prod
# or: sudo bash infra/scripts/bootstrap-host.sh production infra/sudoers/saassupportmi-deploy
```

## One-time staging (as admin)

```bash
sudo make bootstrap-staging
```

## Deploy via Make + GitHub Actions

```bash
make deploy-staging      # push/workflow on branch `staging` only
make deploy-prod-first   # first production deploy (branch `production` only)
make deploy-prod         # subsequent prod deploys (branch `production` only)
```

Deploy workflows **never** run from `main` or any other branch — only:

| Branch | Workflow | URL |
|--------|----------|-----|
| `staging` | `deploy-staging.yml` | https://staging.supportmi.raccainfotech.com |
| `production` | `deploy.yml` | https://supportmi.raccainfotech.com |

## Nginx

If `saassupportmi.conf` is enabled **without** a cert, `nginx -t` fails — disable first:

```bash
sudo rm -f /etc/nginx/sites-enabled/saassupportmi.conf
sudo nginx -t && sudo systemctl reload nginx
```

### Production

```bash
sudo cp /opt/saassupportmi/nginx/upstreams.conf /etc/nginx/conf.d/saassupportmi-upstreams.conf
# or: SAASSUPPORTMI_ROOT=/opt/saassupportmi ./scripts/saassupportmi-flip-traffic.sh a

sudo cp infra/nginx/sites-available/saassupportmi.conf /etc/nginx/sites-available/saassupportmi.conf
# HTTP-only first (or use certbot --nginx after DNS is live):
sudo certbot certonly --nginx -d supportmi.raccainfotech.com
sudo ln -sfn /etc/nginx/sites-available/saassupportmi.conf /etc/nginx/sites-enabled/saassupportmi.conf
sudo nginx -t && sudo systemctl reload nginx
```

### Staging

```bash
sudo cp infra/nginx/sites-available/saassupportmi-staging.conf /etc/nginx/sites-available/
sudo certbot certonly --nginx -d staging.supportmi.raccainfotech.com
sudo ln -sfn /etc/nginx/sites-available/saassupportmi-staging.conf /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
```

## GitHub secrets

Repository → Settings → Secrets and variables → Actions.

### Shared

| Secret | Value |
|--------|--------|
| `SSH_HOST` | `43.242.226.33` |
| `SSH_USER` | `deploy` |
| `SSH_PRIVATE_KEY` | `deploy_key` private key |
| `GHCR_USERNAME` | package owner |
| `GHCR_PAT` | `read:packages` for server pull |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_SECURE` | |
| `STORAGE_INTERNAL_SECRET` | `openssl rand -hex 32` |

### Staging

| Secret | Example |
|--------|---------|
| `STAGING_DB_NAME` | `saassupportmi_staging` |
| `STAGING_DB_USER` | `saassupportmi_staging` |
| `STAGING_DB_PASSWORD` | strong password |
| `STAGING_JWT_SECRET` | `openssl rand -hex 32` |
| `STAGING_PASSWORD_RESET_SECRET` | different from JWT |
| `STAGING_SMTP_USER` / `STAGING_SMTP_PASS` | |

Public URLs are **hardcoded** in `deploy-staging.yml` (`https://staging.supportmi.raccainfotech.com`).

### Production

| Secret | Example |
|--------|---------|
| `DB_NAME` / `DB_USER` / `DB_PASSWORD` | |
| `JWT_SECRET` / `PASSWORD_RESET_SECRET` | distinct |
| `SMTP_USER` / `SMTP_PASS` / `HELPDESK_EMAIL` | |
| `BACKUP_ENCRYPTION_KEY` | required |
| `BACKUP_*` / `ALERT_WEBHOOK_URL` / `SA_L*` | optional / seed |

Public URLs are **hardcoded** in `deploy.yml` (`https://supportmi.raccainfotech.com`).

Data roots (CI): `/mnt/racca-data/saassupportmi` · staging `.../saassupportmi-staging`.

## Ports

| Slot | Frontend | Backend |
|------|----------|---------|
| Prod A | 3008 | 8008 |
| Prod B | 3010 | 8010 |
| Staging | 3009 | 8009 |

## Isolation

Never touch `/opt/supportmi`, `/opt/racca`, `/opt/crmmi`, or their containers from this workflow.
