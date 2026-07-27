#!/bin/sh
# ═══════════════════════════════════════════════════════════════════════════════
#  SaaSSupportMi — Restore from Encrypted Backup
#
#  Usage:
#    BACKUP_ENCRYPTION_KEY="mypassword" bash restore-backup.sh <backup-file>
#
#  Examples:
#    # Database restore
#    BACKUP_ENCRYPTION_KEY="..." restore-backup.sh backups/database/saassupportmi-db-20260410-150000.sql.gz.enc
#
#    # Uploads restore
#    BACKUP_ENCRYPTION_KEY="..." restore-backup.sh backups/uploads/saassupportmi-uploads-20260410-150000.tar.gz.enc
#
#  Environment Variables:
#    - BACKUP_ENCRYPTION_KEY: Decryption key (required for .enc files)
#    - DB_USER:               Database user      (default: saassupportmi_user)
#    - DB_NAME:               Database name      (default: saassupportmi)
#    - DB_CONTAINER:          Docker container   (default: SaaSSupportMi_database)
#    - DATA_ROOT:             Host data root     (default: /mnt/racca-data/saassupportmi)
#    - UPLOADS_PATH:          Host uploads path  (default: ${DATA_ROOT}/uploads)
# ═══════════════════════════════════════════════════════════════════════════════

set -eu

BACKUP_FILE="${1:-}"
BACKUP_ENCRYPTION_KEY="${BACKUP_ENCRYPTION_KEY:-}"
DB_USER="${DB_USER:-saassupportmi_user}"                        # ← saassupportmi_user
DB_NAME="${DB_NAME:-saassupportmi}"                  # ← saassupportmi
DB_CONTAINER="${DB_CONTAINER:-SaaSSupportMi_database}"          # ← saassupportmi_database
DATA_ROOT="${DATA_ROOT:-/mnt/racca-data/saassupportmi}"
UPLOADS_PATH="${UPLOADS_PATH:-${DATA_ROOT}/uploads}"

# Temp files — tracked globally so trap can clean them up
KEY_FILE=""
TEMP_DEC=""
TEMP_SQL=""

cleanup() {
  [ -n "${KEY_FILE}"  ] && [ -f "${KEY_FILE}"  ] && rm -f "${KEY_FILE}"  || true
  [ -n "${TEMP_DEC}"  ] && [ -f "${TEMP_DEC}"  ] && rm -f "${TEMP_DEC}"  || true
  [ -n "${TEMP_SQL}"  ] && [ -f "${TEMP_SQL}"  ] && rm -f "${TEMP_SQL}"  || true
}
trap cleanup EXIT INT TERM

# ───────────────────────────────────────────────────────────────────────────────
#  Validation
# ───────────────────────────────────────────────────────────────────────────────
if [ -z "${BACKUP_FILE}" ]; then
  echo "❌ Usage: BACKUP_ENCRYPTION_KEY='...' $0 <backup-file>"
  echo ""
  echo "   Examples:"
  echo "     BACKUP_ENCRYPTION_KEY='pw' $0 backups/database/saassupportmi-db-20260410-150000.sql.gz.enc"
  echo "     BACKUP_ENCRYPTION_KEY='pw' $0 backups/uploads/saassupportmi-uploads-20260410-150000.tar.gz.enc"
  exit 1
fi

if [ ! -f "${BACKUP_FILE}" ]; then
  echo "❌ Backup file not found: ${BACKUP_FILE}"
  exit 1
fi

# Detect backup type from filename — SaaSSupportMi- prefixed filenames
case "${BACKUP_FILE}" in
  *saassupportmi-db-*)      BACKUP_TYPE="database" ;;   # ← saassupportmi-db-
  *saassupportmi-uploads-*) BACKUP_TYPE="uploads"  ;;   # ← saassupportmi-uploads-
  *)                BACKUP_TYPE="unknown"  ;;
esac

echo ""
echo "📦 SaaSSupportMi Restore from backup: ${BACKUP_FILE}"
echo "   Type:      ${BACKUP_TYPE}"
echo "   Container: ${DB_CONTAINER}"
echo "   DB:        ${DB_NAME}"
echo "   Uploads:   ${UPLOADS_PATH}"
echo ""

# ───────────────────────────────────────────────────────────────────────────────
#  Decryption (if .enc)
# ───────────────────────────────────────────────────────────────────────────────
RESTORE_FILE="${BACKUP_FILE}"

case "${BACKUP_FILE}" in
  *.enc)
    if [ -z "${BACKUP_ENCRYPTION_KEY}" ]; then
      echo "❌ Backup is encrypted (.enc) but BACKUP_ENCRYPTION_KEY is not set"
      exit 1
    fi

    echo "🔓 Decrypting backup..."

    KEY_FILE="$(mktemp /tmp/restore-key.XXXXXX)"
    chmod 600 "${KEY_FILE}"
    printf '%s' "${BACKUP_ENCRYPTION_KEY}" > "${KEY_FILE}"

    TEMP_DEC="$(mktemp /tmp/restore-dec.XXXXXX)"
    chmod 600 "${TEMP_DEC}"

    if ! openssl enc -d -aes-256-cbc \
        -in "${BACKUP_FILE}" \
        -out "${TEMP_DEC}" \
        -pass "file:${KEY_FILE}" \
        -md sha256 -pbkdf2 -iter 1000000; then
      echo "❌ Decryption failed — wrong key, or file is not a PBKDF2-encrypted backup"
      exit 1
    fi

    RESTORE_FILE="${TEMP_DEC}"
    echo "✅ Decrypted successfully"
    echo ""
    ;;
esac

# ───────────────────────────────────────────────────────────────────────────────
#  Decompression (DB only — uploads stay as tar.gz)
# ───────────────────────────────────────────────────────────────────────────────
if [ "${BACKUP_TYPE}" != "uploads" ] && gzip -t "${RESTORE_FILE}" >/dev/null 2>&1; then
  echo "📂 Decompressing..."
  TEMP_SQL="$(mktemp /tmp/restore-sql.XXXXXX)"
  chmod 600 "${TEMP_SQL}"
  gunzip -c "${RESTORE_FILE}" > "${TEMP_SQL}"
  RESTORE_FILE="${TEMP_SQL}"
  echo "✅ Decompressed"
  echo ""
fi

# ───────────────────────────────────────────────────────────────────────────────
#  Restore
# ───────────────────────────────────────────────────────────────────────────────
case "${BACKUP_TYPE}" in
  database)
    echo "🗂️  Restoring database ${DB_NAME} into container ${DB_CONTAINER}..."
    echo "⚠️  This will OVERWRITE all existing data. Press Ctrl+C within 5s to abort."
    sleep 5

    if ! docker exec -i "${DB_CONTAINER}" \
        psql -v ON_ERROR_STOP=1 -U "${DB_USER}" "${DB_NAME}" < "${RESTORE_FILE}"; then
      echo "❌ Database restore failed"
      exit 1
    fi

    echo ""
    echo "✅ Database restore complete!"
    echo "   Database:  ${DB_NAME}"
    echo "   User:      ${DB_USER}"
    echo "   Container: ${DB_CONTAINER}"
    ;;

  uploads)
    RESTORE_DIR="$(dirname "${RESTORE_FILE}")"
    RESTORE_NAME="$(basename "${RESTORE_FILE}")"
    echo "📁 Restoring uploads archive into host path ${UPLOADS_PATH}..."
    echo "⚠️  This will OVERWRITE files in uploads path ${UPLOADS_PATH}. Press Ctrl+C within 5s to abort."
    sleep 5

    if gzip -t "${RESTORE_FILE}" >/dev/null 2>&1; then
      TAR_FLAG="-xzf"
    else
      TAR_FLAG="-xf"
    fi

    if ! docker run --rm \
      -v "${UPLOADS_PATH}:/uploads" \
      -v "${RESTORE_DIR}:/restore:ro" \
      alpine:3.20 \
      sh -c "tar ${TAR_FLAG} /restore/${RESTORE_NAME} -C /uploads"; then
      echo "❌ Uploads restore failed (path=${UPLOADS_PATH})"
      exit 1
    fi

    echo ""
    echo "✅ Uploads restore complete!"
    echo "   Path: ${UPLOADS_PATH}"
    ;;

  *)
    echo "⚠️  Unknown backup type — attempting generic SQL restore into ${DB_NAME}..."
    echo "⚠️  Press Ctrl+C within 5s to abort."
    sleep 5

    if ! docker exec -i "${DB_CONTAINER}" \
        psql -v ON_ERROR_STOP=1 -U "${DB_USER}" "${DB_NAME}" < "${RESTORE_FILE}"; then
      echo "❌ Restore failed"
      exit 1
    fi

    echo "✅ Restore complete (generic)"
    ;;
esac

echo ""
echo "   Next: Run 'docker compose up -d' to restart SaaSSupportMi services if needed"
echo ""
