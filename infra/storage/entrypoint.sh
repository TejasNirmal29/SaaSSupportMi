#!/bin/sh
# Inject STORAGE_INTERNAL_SECRET into nginx map and start nginx.
set -eu

SECRET="${STORAGE_INTERNAL_SECRET:-}"
if [ -z "$SECRET" ]; then
  echo "[storage] STORAGE_INTERNAL_SECRET is required" >&2
  exit 1
fi

ESCAPED=$(printf '%s' "$SECRET" | sed 's/[\\&|]/\\&/g')

TEMPLATE=/etc/nginx/conf.d/default.conf
CONF=/tmp/storage-server.conf
cp "$TEMPLATE" "$CONF"
sed -i "s|__STORAGE_SECRET_PLACEHOLDER__|${ESCAPED}|g" "$CONF"

cat > /tmp/nginx.conf <<'NGX'
events { worker_connections 1024; }
http {
    include       /etc/nginx/mime.types;
    default_type  application/octet-stream;
    sendfile      on;
    include /tmp/storage-server.conf;
}
NGX

exec nginx -g 'daemon off;' -c /tmp/nginx.conf
