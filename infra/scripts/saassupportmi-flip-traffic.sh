#!/usr/bin/env bash
# Switch SaaSSupportMi nginx upstreams between blue/green slots (a | b).
set -euo pipefail

ROOT="${SAASSUPPORTMI_ROOT:-/opt/saassupportmi}"
SLOT_FILE="${SLOT_FILE:-${ROOT}/active-slot}"
UPSTREAM_TEMPLATE="${UPSTREAM_TEMPLATE:-${ROOT}/nginx/upstreams.conf}"
UPSTREAM_STAGING="${UPSTREAM_STAGING:-${ROOT}/nginx/saassupportmi-upstreams.generated.conf}"
UPSTREAM_ACTIVE="${UPSTREAM_ACTIVE:-/etc/nginx/conf.d/saassupportmi-upstreams.conf}"
NGINX_BIN="${NGINX_BIN:-/usr/sbin/nginx}"
INSTALL_BIN="${INSTALL_BIN:-/usr/bin/install}"
SUDO="${SUDO:-sudo}"

usage() {
  echo "Usage: $0 [a|b]" >&2
  echo "  Flip traffic to slot a (8008/3008) or b (8010/3010)." >&2
  exit 1
}

verify_generated_upstream() {
  grep -A2 'upstream saassupportmi_backend_active' "${UPSTREAM_STAGING}" | grep -Fq "server ${ACTIVE_BACKEND};" \
    || { echo "❌ Generated upstream missing active backend ${ACTIVE_BACKEND}" >&2; return 1; }
  grep -A2 'upstream saassupportmi_frontend_active' "${UPSTREAM_STAGING}" | grep -Fq "server ${ACTIVE_FRONTEND};" \
    || { echo "❌ Generated upstream missing active frontend ${ACTIVE_FRONTEND}" >&2; return 1; }
}

verify_installed_upstream() {
  grep -A2 'upstream saassupportmi_backend_active' "${UPSTREAM_ACTIVE}" | grep -Fq "server ${ACTIVE_BACKEND};" \
    || { echo "❌ Installed nginx upstream missing active backend ${ACTIVE_BACKEND}" >&2; return 1; }
  grep -A2 'upstream saassupportmi_frontend_active' "${UPSTREAM_ACTIVE}" | grep -Fq "server ${ACTIVE_FRONTEND};" \
    || { echo "❌ Installed nginx upstream missing active frontend ${ACTIVE_FRONTEND}" >&2; return 1; }
}

TARGET="${1:-}"
if [[ -z "${TARGET}" ]]; then
  if [[ -f "${SLOT_FILE}" ]]; then
    CURRENT="$(tr -d '[:space:]' < "${SLOT_FILE}")"
    TARGET=$([[ "${CURRENT}" == "a" ]] && echo "b" || echo "a")
  else
    TARGET="a"
  fi
fi

[[ "${TARGET}" == "a" || "${TARGET}" == "b" ]] || usage

if [[ "${TARGET}" == "a" ]]; then
  ACTIVE_BACKEND="127.0.0.1:8008"
  STANDBY_BACKEND="127.0.0.1:8010"
  ACTIVE_FRONTEND="127.0.0.1:3008"
  STANDBY_FRONTEND="127.0.0.1:3010"
else
  ACTIVE_BACKEND="127.0.0.1:8010"
  STANDBY_BACKEND="127.0.0.1:8008"
  ACTIVE_FRONTEND="127.0.0.1:3010"
  STANDBY_FRONTEND="127.0.0.1:3008"
fi

mkdir -p "$(dirname "${SLOT_FILE}")" "${ROOT}/nginx"

if [[ -f "${UPSTREAM_TEMPLATE}" ]]; then
  sed \
    -e "/upstream saassupportmi_backend_active/,/^}/ s|server 127\\.0\\.0\\.1:[0-9]*;|server ${ACTIVE_BACKEND};|" \
    -e "/upstream saassupportmi_backend_standby/,/^}/ s|server 127\\.0\\.0\\.1:[0-9]*;|server ${STANDBY_BACKEND};|" \
    -e "/upstream saassupportmi_frontend_active/,/^}/ s|server 127\\.0\\.0\\.1:[0-9]*;|server ${ACTIVE_FRONTEND};|" \
    -e "/upstream saassupportmi_frontend_standby/,/^}/ s|server 127\\.0\\.0\\.1:[0-9]*;|server ${STANDBY_FRONTEND};|" \
    "${UPSTREAM_TEMPLATE}" > "${UPSTREAM_STAGING}"
else
  cat > "${UPSTREAM_STAGING}" <<EOF
upstream saassupportmi_backend_active {
    server ${ACTIVE_BACKEND};
    keepalive 32;
}
upstream saassupportmi_backend_standby {
    server ${STANDBY_BACKEND};
    keepalive 16;
}
upstream saassupportmi_frontend_active {
    server ${ACTIVE_FRONTEND};
    keepalive 16;
}
upstream saassupportmi_frontend_standby {
    server ${STANDBY_FRONTEND};
    keepalive 8;
}
EOF
fi

verify_generated_upstream

${SUDO} "${INSTALL_BIN}" -m 644 "${UPSTREAM_STAGING}" "${UPSTREAM_ACTIVE}"

if [[ -x "${NGINX_BIN}" ]] || command -v "${NGINX_BIN}" >/dev/null 2>&1; then
  ${SUDO} "${NGINX_BIN}" -t
  ${SUDO} "${NGINX_BIN}" -s reload
  verify_installed_upstream
  echo "${TARGET}" > "${SLOT_FILE}"
  echo "✅ SaaSSupportMi traffic flipped to slot ${TARGET} (backend=${ACTIVE_BACKEND}, frontend=${ACTIVE_FRONTEND})"
else
  echo "✅ Upstream config installed for slot ${TARGET} (nginx not found — reload manually)"
  echo "${TARGET}" > "${SLOT_FILE}"
fi
