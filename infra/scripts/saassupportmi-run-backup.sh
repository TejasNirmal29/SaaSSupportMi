#!/bin/sh

set -eu

BACKUP_DIR="${BACKUP_DIR:-/backups}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-7}"
BACKUP_OFFSITE_REMOTE="${BACKUP_OFFSITE_REMOTE:-}"
RCLONE_CONFIG_B64="${RCLONE_CONFIG_B64:-}"
BACKUP_ENCRYPTION_KEY="${BACKUP_ENCRYPTION_KEY:-}"
BACKUP_PROTECT_MODE="${BACKUP_PROTECT_MODE:-immutable}"

KEY_FILE=""
IMMUTABLE_SUPPORTED="false"

cleanup() {
  [ -n "${KEY_FILE}" ] && [ -f "${KEY_FILE}" ] && rm -f "${KEY_FILE}" || true
}
trap cleanup EXIT INT TERM

check_immutable_support() {
  if [ "${BACKUP_PROTECT_MODE}" != "immutable" ]; then
    return 0
  fi

  if ! command -v chattr >/dev/null 2>&1 || ! command -v lsattr >/dev/null 2>&1; then
    echo "[backup] WARN: chattr/lsattr unavailable, continuing without immutable protection"
    BACKUP_PROTECT_MODE="none"
    return 0
  fi

  PROBE_FILE="${BACKUP_DIR}/.immutable-probe"
  rm -f "${PROBE_FILE}" 2>/dev/null || true
if ! { : > "${PROBE_FILE}"; } 2>/dev/null; then
    echo "[backup] WARN: cannot write probe file in ${BACKUP_DIR}, continuing without immutable protection"
    BACKUP_PROTECT_MODE="none"
    return 0
  fi
  if chattr +i "${PROBE_FILE}" >/dev/null 2>&1; then
    chattr -i "${PROBE_FILE}" >/dev/null 2>&1 || true
    rm -f "${PROBE_FILE}" >/dev/null 2>&1 || true
    IMMUTABLE_SUPPORTED="true"
  else
    rm -f "${PROBE_FILE}" >/dev/null 2>&1 || true
    echo "[backup] WARN: immutable flag not supported on backup storage, continuing without immutable protection"
    BACKUP_PROTECT_MODE="none"
  fi
}

protect_file() {
  file="$1"
  if [ "${BACKUP_PROTECT_MODE}" = "immutable" ] && [ "${IMMUTABLE_SUPPORTED}" = "true" ]; then
    chattr +i "${file}" >/dev/null 2>&1 || true
  fi
}

unprotect_file() {
  file="$1"
  if [ "${BACKUP_PROTECT_MODE}" = "immutable" ] && [ "${IMMUTABLE_SUPPORTED}" = "true" ]; then
    chattr -i "${file}" >/dev/null 2>&1 || true
  fi
}

MISSING=""
for bin in openssl tar gzip pg_dump; do
  if ! command -v "$bin" >/dev/null 2>&1; then
    MISSING="$MISSING $bin"
  fi
done

if [ -n "$MISSING" ]; then
  echo "[backup] ERROR: missing dependencies:$MISSING"
  exit 1
fi

if [ -z "${DB_USER:-}" ] || [ -z "${DB_PASSWORD:-}" ] || [ -z "${DB_NAME:-}" ]; then
  echo "[backup] ERROR: DB_USER, DB_PASSWORD, and DB_NAME are required"
  exit 1
fi

if [ -z "${BACKUP_ENCRYPTION_KEY}" ]; then
  echo "[backup] ERROR: BACKUP_ENCRYPTION_KEY is required"
  exit 1
fi

KEY_FILE="$(mktemp /tmp/bk-key.XXXXXX)"
chmod 600 "${KEY_FILE}"
printf '%s' "${BACKUP_ENCRYPTION_KEY}" > "${KEY_FILE}"

mkdir -p "${BACKUP_DIR}/database" "${BACKUP_DIR}/uploads"
# Parent ${BACKUP_DIR} must be root:root on host (cap_drop ALL) — do not chmod parent here
chmod 750 "${BACKUP_DIR}/database" "${BACKUP_DIR}/uploads" 2>/dev/null || true

check_immutable_support

if [ -n "${RCLONE_CONFIG_B64}" ]; then
  mkdir -p /tmp/rclone
  printf '%s' "${RCLONE_CONFIG_B64}" | base64 -d > /tmp/rclone/rclone.conf
  chmod 600 /tmp/rclone/rclone.conf
fi

STAMP="$(date +%Y%m%d-%H%M%S)"
DB_FILE="${BACKUP_DIR}/database/saassupportmi-db-${STAMP}.sql.gz.enc"
UPLOADS_PLAIN="${BACKUP_DIR}/uploads/saassupportmi-uploads-${STAMP}.tar.gz"
UPLOADS_FILE="${UPLOADS_PLAIN}.enc"

encrypt_stream() {
  output_file="$1"
  openssl enc -aes-256-cbc -salt \
    -out "${output_file}" \
    -pass "file:${KEY_FILE}" \
    -md sha256 -pbkdf2 -iter 1000000
  chmod 644 "${output_file}" || true
}

encrypt_inplace() {
  input_file="$1"
  output_file="${input_file}.enc"
  if openssl enc -aes-256-cbc -salt \
    -in "${input_file}" \
    -out "${output_file}" \
    -pass "file:${KEY_FILE}" \
    -md sha256 -pbkdf2 -iter 1000000; then
    fsize=$(wc -c < "${input_file}" 2>/dev/null || echo 4096)
    dd if=/dev/urandom of="${input_file}" bs=1k count=$(( (fsize / 1024) + 1 )) 2>/dev/null || true
    rm -f "${input_file}"
    chmod 644 "${output_file}" || true
    return 0
  fi
  rm -f "${output_file}"
  return 1
}

echo "[backup] SaaSSupportMi Backup Run Started: ${STAMP}"

if PGPASSWORD="${DB_PASSWORD}" pg_dump \
  --host="${DB_HOST:-saassupportmi_database}" \
  --port="5432" \
  --username="${DB_USER}" \
  --dbname="${DB_NAME}" \
  --format=plain \
  --no-owner \
  --no-privileges \
  --no-password \
  | gzip -9 \
  | encrypt_stream "${DB_FILE}"; then
  [ -s "${DB_FILE}" ] || { rm -f "${DB_FILE}"; echo "[backup] ERROR: empty DB backup"; exit 1; }
else
  rm -f "${DB_FILE}"
  echo "[backup] ERROR: database backup failed"
  exit 1
fi
protect_file "${DB_FILE}"

if [ ! -d "/uploads" ]; then
  echo "[backup] ERROR: /uploads mount missing"
  exit 1
fi

UPLOADS_TMP="/tmp/saassupportmi-uploads-${STAMP}.tar.gz"
UPLOADS_OWNER_UID="${UPLOADS_OWNER_UID:-1001}"
UPLOADS_OWNER_GID="${UPLOADS_OWNER_GID:-1001}"

run_tar_as_uploads_owner() {
  output="$1"
  if command -v setpriv >/dev/null 2>&1; then
    setpriv --reuid="${UPLOADS_OWNER_UID}" --regid="${UPLOADS_OWNER_GID}" --clear-groups \
      tar -C /uploads -czf "${output}" .
  else
    echo "[backup] WARN: setpriv unavailable; tar may fail on mode-750 uploads"
    tar -C /uploads -czf "${output}" .
  fi
}

if run_tar_as_uploads_owner "${UPLOADS_TMP}"; then
  if ! mv "${UPLOADS_TMP}" "${UPLOADS_PLAIN}"; then
    rm -f "${UPLOADS_TMP}"
    echo "[backup] ERROR: could not move uploads archive into backup dir"
    exit 1
  fi
  if ! encrypt_inplace "${UPLOADS_PLAIN}"; then
    echo "[backup] ERROR: uploads encryption failed"
    exit 1
  fi
  [ -s "${UPLOADS_FILE}" ] || { rm -f "${UPLOADS_FILE}"; echo "[backup] ERROR: empty uploads backup"; exit 1; }
else
  rm -f "${UPLOADS_TMP}" "${UPLOADS_PLAIN}"
  echo "[backup] ERROR: uploads archive failed"
  exit 1
fi
protect_file "${UPLOADS_FILE}"

for old_file in $(find "${BACKUP_DIR}/database" -type f -mtime +"${RETENTION_DAYS}" 2>/dev/null); do
  unprotect_file "${old_file}"
  rm -f "${old_file}" || true
done
for old_file in $(find "${BACKUP_DIR}/uploads" -type f -mtime +"${RETENTION_DAYS}" 2>/dev/null); do
  unprotect_file "${old_file}"
  rm -f "${old_file}" || true
done

if [ -n "${BACKUP_OFFSITE_REMOTE}" ] && [ -f /tmp/rclone/rclone.conf ]; then
  rclone sync "${BACKUP_DIR}" "${BACKUP_OFFSITE_REMOTE}" --config /tmp/rclone/rclone.conf --transfers 4 --checkers 8 --fast-list --log-level INFO >/dev/null 2>&1 || true
fi

echo "[backup] SaaSSupportMi Backup Run Completed"
