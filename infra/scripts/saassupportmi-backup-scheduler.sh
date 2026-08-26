#!/bin/sh
# ═══════════════════════════════════════════════════════════════════════════════
#  SaaSSupportMi — Backup Scheduler
#  Supports BACKUP_SCHEDULE in simple cron format: "M H * * DOW"
#
#  Examples:
#    Daily at 03:00:        BACKUP_SCHEDULE="0 3 * * *"
#    Weekly Sunday 03:00:   BACKUP_SCHEDULE="0 3 * * 0"
#
#  Notes:
#    - Only minute (field 1), hour (field 2), and day-of-week (field 5)
#      are evaluated. Day-of-month and month fields are accepted but ignored.
#    - The scheduler wakes every 60 seconds and fires at most once per
#      daily window (daily mode) or weekly window (DOW mode).
#    - TARGET_DOW uses 0-6 (Sunday=0), matching `date +%w` output.
# ═══════════════════════════════════════════════════════════════════════════════

set -e

BACKUP_SCHEDULE="${BACKUP_SCHEDULE:-0 3 * * *}"
BACKUP_STATUS_DIR="${BACKUP_STATUS_DIR:-/backups}"
BACKUP_STATUS_FILE="${BACKUP_STATUS_FILE:-${BACKUP_STATUS_DIR}/scheduler-status.txt}"

# Disable glob expansion before word-splitting the schedule string
set -f
# shellcheck disable=SC2086
set -- ${BACKUP_SCHEDULE}
set +f

if [ "$#" -ne 5 ]; then
  echo "[scheduler] ⚠️  Invalid BACKUP_SCHEDULE: '${BACKUP_SCHEDULE}' (need 5 fields)"
  echo "[scheduler] ℹ️  Falling back to: 0 3 * * *"
  set -- 0 3 '*' '*' '*'
fi

TARGET_MIN="$1"
TARGET_HOUR="$2"
# $3 = day-of-month (ignored)
# $4 = month (ignored)
TARGET_DOW="$5"

# Validate that minute and hour look numeric
case "${TARGET_MIN}" in
  *[!0-9]*) echo "[scheduler] ⚠️  Non-numeric minute '${TARGET_MIN}', defaulting to 0"; TARGET_MIN=0 ;;
esac
case "${TARGET_HOUR}" in
  *[!0-9]*) echo "[scheduler] ⚠️  Non-numeric hour '${TARGET_HOUR}', defaulting to 3"; TARGET_HOUR=3 ;;
esac

TARGET_MIN_NUM=$((10#${TARGET_MIN}))
TARGET_HOUR_NUM=$((10#${TARGET_HOUR}))

# Safe default — only overwritten when TARGET_DOW is a real number
TARGET_DOW_NUM=0
if [ "${TARGET_DOW}" != "*" ]; then
  case "${TARGET_DOW}" in
    *[!0-9]*) echo "[scheduler] ⚠️  Non-numeric DOW '${TARGET_DOW}', treating as '*'"; TARGET_DOW="*" ;;
    *)        TARGET_DOW_NUM=$((10#${TARGET_DOW})) ;;
  esac
fi

echo "[scheduler] Starting SaaSSupportMi backup scheduler..."
echo "[scheduler] BACKUP_SCHEDULE=${BACKUP_SCHEDULE}"
echo "[scheduler] Current timezone: $(date '+%Z (%z)')"
if [ "${TARGET_DOW}" = "*" ]; then
  echo "[scheduler] Mode: daily at $(printf '%02d:%02d' "${TARGET_HOUR_NUM}" "${TARGET_MIN_NUM}")"
else
  echo "[scheduler] Mode: weekly on weekday ${TARGET_DOW} at $(printf '%02d:%02d' "${TARGET_HOUR_NUM}" "${TARGET_MIN_NUM}")"
fi
echo ""

mkdir -p "${BACKUP_STATUS_DIR}" 2>/dev/null || true
{
  echo "scheduler_started_at=$(date '+%Y-%m-%d %H:%M:%S %Z %z')"
  echo "backup_schedule=${BACKUP_SCHEDULE}"
} > "${BACKUP_STATUS_FILE}" 2>/dev/null || true

# ───────────────────────────────────────────────────────────────────────────────
#  Main Loop — wakes every 60 seconds
# ───────────────────────────────────────────────────────────────────────────────
while true; do
  CURRENT_HOUR=$(date '+%H')
  CURRENT_MIN=$(date '+%M')
  CURRENT_DOW=$(date '+%w')
  NOW_STR=$(date '+%Y-%m-%d %H:%M:%S %Z %z')

  CURRENT_HOUR_NUM=$((10#${CURRENT_HOUR}))
  CURRENT_MIN_NUM=$((10#${CURRENT_MIN}))
  CURRENT_DOW_NUM=$((10#${CURRENT_DOW}))

  SHOULD_RUN="false"
  if [ "${CURRENT_HOUR_NUM}" -eq "${TARGET_HOUR_NUM}" ] && \
     [ "${CURRENT_MIN_NUM}"  -eq "${TARGET_MIN_NUM}"  ]; then
    if [ "${TARGET_DOW}" = "*" ] || [ "${CURRENT_DOW_NUM}" -eq "${TARGET_DOW_NUM}" ]; then
      SHOULD_RUN="true"
    fi
  fi

  if [ "${SHOULD_RUN}" = "true" ]; then
    # Lock file scoped to daily or weekly window prevents double-firing
    # within the same 60-second tick if the process sleeps slightly over
    if [ "${TARGET_DOW}" = "*" ]; then
      BACKUP_LOCK="/tmp/SaaSSupportMi-backup-ran-$(date '+%Y-%m-%d')"       # ← SaaSSupportMi prefix
    else
      BACKUP_LOCK="/tmp/SaaSSupportMi-backup-ran-week-$(date '+%G-%V')"     # ← SaaSSupportMi prefix
    fi

    if [ ! -f "${BACKUP_LOCK}" ]; then
      echo "[scheduler] ⏰ Scheduled time reached — running SaaSSupportMi backup..."
      echo ""

      if tr -d '\015' < /run-backup.sh | sh; then
        echo "[scheduler] ✅ Backup completed successfully"
        touch "${BACKUP_LOCK}"
        {
          echo "last_run_result=success"
          echo "last_run_at=${NOW_STR}"
          echo "lock_file=${BACKUP_LOCK}"
        } >> "${BACKUP_STATUS_FILE}" 2>/dev/null || true
      else
        echo "[scheduler] ❌ Backup FAILED — will retry next scheduled window"
        {
          echo "last_run_result=failed"
          echo "last_run_at=${NOW_STR}"
          echo "lock_file=${BACKUP_LOCK}"
        } >> "${BACKUP_STATUS_FILE}" 2>/dev/null || true
        if [ -n "${BACKUP_ALERT_WEBHOOK_URL:-}" ]; then
          payload="{\"content\":\"SaaSSupportMi backup FAILED at ${NOW_STR}\"}"
          wget -qO- --header='Content-Type: application/json' \
            --post-data="${payload}" \
            "${BACKUP_ALERT_WEBHOOK_URL}" >/dev/null 2>&1 || \
          curl -fsS -H 'Content-Type: application/json' \
            -d "${payload}" \
            "${BACKUP_ALERT_WEBHOOK_URL}" >/dev/null 2>&1 || \
          echo "[scheduler] ⚠️  Failed to post BACKUP_ALERT_WEBHOOK_URL"
        fi
      fi
    else
      echo "[scheduler] ℹ️  Backup already ran for current schedule window (${BACKUP_LOCK})"
    fi
  fi

  sleep 60
done
