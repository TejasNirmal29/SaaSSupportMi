#!/usr/bin/env bash
# Deploy SaaSSupportMi to the inactive blue/green slot, health-check, then flip traffic.
set -euo pipefail

ROOT="${SAASSUPPORTMI_ROOT:-/opt/saassupportmi}"
SLOT_FILE="${SLOT_FILE:-${ROOT}/active-slot}"
COMPOSE_FILES="-f ${ROOT}/docker-compose.yml -f ${ROOT}/docker-compose.blue-green.yml"
ENV_FILE="${ENV_FILE:-${ROOT}/.env.production}"
FLIP_SCRIPT="${FLIP_SCRIPT:-${ROOT}/scripts/saassupportmi-flip-traffic.sh}"
DRAIN_SEC="${DRAIN_SEC:-20}"

if [[ ! -f "${ENV_FILE}" ]]; then
  echo "❌ Missing ${ENV_FILE}" >&2
  exit 1
fi

CURRENT="a"
if [[ -f "${SLOT_FILE}" ]]; then
  CURRENT="$(tr -d '[:space:]' < "${SLOT_FILE}")"
fi
TARGET=$([[ "${CURRENT}" == "a" ]] && echo "b" || echo "a")

echo "📦 Deploying SaaSSupportMi to inactive slot: ${TARGET} (current active: ${CURRENT})"

docker compose ${COMPOSE_FILES} --env-file "${ENV_FILE}" pull \
  "saassupportmi_backend_${TARGET}" "saassupportmi_frontend_${TARGET}"

docker compose ${COMPOSE_FILES} --env-file "${ENV_FILE}" up -d --no-build \
  "saassupportmi_backend_${TARGET}" "saassupportmi_frontend_${TARGET}"

if [[ "${TARGET}" == "a" ]]; then
  HEALTH_URL="http://127.0.0.1:8008/api/v1/health"
  FE_URL="http://127.0.0.1:3008/health"
else
  HEALTH_URL="http://127.0.0.1:8010/api/v1/health"
  FE_URL="http://127.0.0.1:3011/health"
fi

echo "⏳ Waiting for slot ${TARGET} backend at ${HEALTH_URL} ..."
for i in $(seq 1 36); do
  if wget -q --timeout=3 -O- "${HEALTH_URL}" >/dev/null 2>&1; then
    echo "✅ Slot ${TARGET} backend ready after $((i * 5))s"
    break
  fi
  if [[ "${i}" -eq 36 ]]; then
    echo "❌ Slot ${TARGET} backend failed readiness" >&2
    exit 1
  fi
  sleep 5
done

echo "⏳ Waiting for slot ${TARGET} frontend at ${FE_URL} ..."
for i in $(seq 1 24); do
  if wget -q --timeout=3 -O- "${FE_URL}" >/dev/null 2>&1 || \
     wget -q --spider --timeout=3 "${FE_URL}" >/dev/null 2>&1; then
    echo "✅ Slot ${TARGET} frontend ready after $((i * 5))s"
    break
  fi
  if [[ "${i}" -eq 24 ]]; then
    echo "❌ Slot ${TARGET} frontend failed health" >&2
    exit 1
  fi
  sleep 5
done

if [[ -x "${FLIP_SCRIPT}" ]]; then
  if ! "${FLIP_SCRIPT}" "${TARGET}"; then
    echo "❌ Traffic flip failed — leaving slot ${CURRENT} containers running" >&2
    exit 1
  fi
else
  echo "⚠️  Flip script not found at ${FLIP_SCRIPT} — update nginx manually"
  echo "${TARGET}" > "${SLOT_FILE}"
fi

if [[ "${TARGET}" == "a" ]]; then
  EXPECT_BACKEND="127.0.0.1:8008"
  EXPECT_FRONTEND="127.0.0.1:3008"
else
  EXPECT_BACKEND="127.0.0.1:8010"
  EXPECT_FRONTEND="127.0.0.1:3011"
fi
UPSTREAM_ACTIVE="${UPSTREAM_ACTIVE:-/etc/nginx/conf.d/saassupportmi-upstreams.conf}"
if ! grep -A2 'upstream saassupportmi_backend_active' "${UPSTREAM_ACTIVE}" | grep -Fq "server ${EXPECT_BACKEND};"; then
  echo "❌ Nginx upstream still wrong after flip (expected backend ${EXPECT_BACKEND})" >&2
  exit 1
fi
if ! grep -A2 'upstream saassupportmi_frontend_active' "${UPSTREAM_ACTIVE}" | grep -Fq "server ${EXPECT_FRONTEND};"; then
  echo "❌ Nginx upstream still wrong after flip (expected frontend ${EXPECT_FRONTEND})" >&2
  exit 1
fi

echo "⏳ Draining old slot ${CURRENT} for ${DRAIN_SEC}s before stop ..."
sleep "${DRAIN_SEC}"

docker compose ${COMPOSE_FILES} --env-file "${ENV_FILE}" stop \
  "saassupportmi_backend_${CURRENT}" "saassupportmi_frontend_${CURRENT}" || true

echo "✅ Deploy complete — active slot is now ${TARGET} (old slot ${CURRENT} stopped)"
