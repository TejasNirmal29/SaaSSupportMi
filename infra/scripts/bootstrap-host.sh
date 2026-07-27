#!/usr/bin/env bash
# One-time host bootstrap for SaaSSupportMi (run as admin with sudo).
# Usage:
#   sudo bash bootstrap-host.sh production [path/to/saassupportmi-deploy]
#   sudo bash bootstrap-host.sh staging
#
# Does NOT grant deploy NOPASSWD: ALL — production only installs scoped nginx-flip sudoers.
set -euo pipefail

ENV_NAME="${1:-production}"
REPO_SUDOERS="${2:-}"

case "${ENV_NAME}" in
  production|prod)
    ROOT=/opt/saassupportmi
    DATA=/mnt/racca-data/saassupportmi
    WANT_SUDOERS=1
    ;;
  staging|stage)
    ROOT=/opt/saassupportmi-staging
    DATA=/mnt/racca-data/saassupportmi-staging
    WANT_SUDOERS=0
    ;;
  *)
    echo "Usage: sudo $0 production|staging [path/to/infra/sudoers/saassupportmi-deploy]" >&2
    exit 1
    ;;
esac

if [[ "$(id -u)" -ne 0 ]]; then
  echo "Run as root: sudo $0 ${ENV_NAME} [sudoers-file]" >&2
  exit 1
fi

mkdir -p "${ROOT}"/{storage,scripts,backups,nginx,sudoers}
chown -R deploy:deploy "${ROOT}"

mkdir -p "${DATA}"/{database,uploads/tickets/proofs,backups/database,backups/uploads}
chown -R 70:70 "${DATA}/database"
chown -R 1001:1001 "${DATA}/uploads"
chown root:root "${DATA}/backups" "${DATA}/backups/database" "${DATA}/backups/uploads"
chmod 700 "${DATA}/database"
# backups: o+x so deploy CI can verify subdirs exist; subdirs 711 = traverse-only for preflight
chmod 751 "${DATA}/backups"
chmod 711 "${DATA}/backups/database" "${DATA}/backups/uploads"

if [[ "${WANT_SUDOERS}" -eq 1 ]]; then
  if [[ -n "${REPO_SUDOERS}" && -f "${REPO_SUDOERS}" ]]; then
    install -m 440 "${REPO_SUDOERS}" /etc/sudoers.d/saassupportmi-deploy
    visudo -cf /etc/sudoers.d/saassupportmi-deploy
    echo "Installed /etc/sudoers.d/saassupportmi-deploy"
  else
    echo "Skip sudoers (pass path to infra/sudoers/saassupportmi-deploy as \$2 for production)"
  fi
else
  echo "Staging: no nginx-flip sudoers required"
fi

echo "Bootstrap OK (${ENV_NAME}):"
echo "  ${ROOT} → deploy:deploy"
echo "  ${DATA}/database → 70:70"
echo "  ${DATA}/uploads → 1001:1001"
echo "Next: CI deploy or make deploy-${ENV_NAME} (see Makefile / infra/FIRST_DEPLOY.md)"
