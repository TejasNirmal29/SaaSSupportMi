#!/bin/sh
# Inject STORAGE_INTERNAL_SECRET into nginx map and start nginx.
set -eu

SECRET="${STORAGE_INTERNAL_SECRET:-}"
if [ -z "$SECRET" ]; then
  echo "[storage] STORAGE_INTERNAL_SECRET is required" >&2
  exit 1
fi

ESCAPED=$(printf '%s' "$SECRET" | sed 's/[\\&|]/\\&/g')

CONF=/etc/nginx/conf.d/default.conf
sed -i "s|__STORAGE_SECRET_PLACEHOLDER__|${ESCAPED}|g" "$CONF"

exec nginx -g 'daemon off;'
