# Iravya shared server — SaaSSupportMi port allocation
#
# All app ports bind 127.0.0.1 only; public traffic enters via nginx :443.
# Sibling apps (supportmi / racca / crmmi / geofence / bidmi / visitmi) must not be moved.

| Environment | Frontend | Backend | Notes |
|-------------|----------|---------|-------|
| **Prod slot A** | **3008** | **8008** | Active by default after first flip |
| **Prod slot B** | **3011** | **8010** | Blue/green standby; 3010 is held by an unidentified host listener outside Docker |
| **Staging** | **3009** | **8009** | `/opt/saassupportmi-staging` |
| Storage | — | — | Docker network only (no host port) |

Reserved elsewhere (do not reuse): 3000–3007, 3080–3082, 8000–8007, 8180–8181, 5001–5004, 5080–5082.

## Data disk

Persistent data lives on **`/mnt/racca-data`** (same as CRMMI / Geofence):

```
/mnt/racca-data/saassupportmi/{database,uploads,backups}
/mnt/racca-data/saassupportmi-staging/{database,uploads,backups}
```

Do **not** use `/mnt/saassupportmi-data` (legacy doc path — wrong disk).

## Paths

| Path | Owner | Purpose |
|------|-------|---------|
| `/opt/saassupportmi` | `deploy:deploy` | compose, scripts, nginx templates, `.env.production` |
| `/opt/saassupportmi-staging` | `deploy:deploy` | staging |
| `/mnt/racca-data/saassupportmi/database` | `70:70` | Postgres |
| `/mnt/racca-data/saassupportmi/uploads` | `1001:1001` | uploads |
| `/mnt/racca-data/saassupportmi/backups` | `root:root` mode 750 | encrypted backups |

## Blue/green

1. Deploy inactive slot via `saassupportmi-deploy-slot.sh`
2. Flip nginx via `saassupportmi-flip-traffic.sh` (limited sudo — `infra/sudoers/saassupportmi-deploy`)
3. Upstream file: `/etc/nginx/conf.d/saassupportmi-upstreams.conf`
