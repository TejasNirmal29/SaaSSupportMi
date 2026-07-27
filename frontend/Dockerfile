# ─────────────────────────────────────────────────────────
# Posmi Frontend — Multi-stage Dockerfile
# React / Vite → Nginx static serving
# ─────────────────────────────────────────────────────────

# ── Stage 1: Build ───────────────────────────────────
FROM node:20-alpine AS builder

WORKDIR /app

COPY package*.json ./
RUN npm ci --no-audit --no-fund

COPY . .

# VITE_BASE_URL is the only build-time env var the frontend needs.
# It is injected by GitHub Actions as a --build-arg.
ARG VITE_BASE_URL
ENV VITE_BASE_URL=$VITE_BASE_URL

RUN npm run build
# Vite output goes to /app/dist

# ── Stage 2: Production (Nginx) ──────────────────────
FROM nginx:1.25-alpine AS production

ARG VITE_BASE_URL=
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/dist /usr/share/nginx/html

# Pin CSP connect-src to 'self' + API origin (no open http:/https: wildcards)
RUN set -eux; \
  CONNECT="'self'"; \
  if [ -n "$VITE_BASE_URL" ]; then \
    ORIGIN=$(printf '%s' "$VITE_BASE_URL" | sed -E 's#^(https?://[^/]+).*#\1#'); \
    case "$ORIGIN" in \
      http://*|https://*) CONNECT="'self' ${ORIGIN}" ;; \
    esac; \
  fi; \
  sed -i "s|__CSP_CONNECT_SRC__|${CONNECT}|g" /etc/nginx/conf.d/default.conf

# Non-root nginx
RUN addgroup -S appgroup && adduser -S appuser -G appgroup \
  && chown -R appuser:appgroup /usr/share/nginx/html \
  && chown -R appuser:appgroup /var/cache/nginx \
  && chown -R appuser:appgroup /var/log/nginx \
  && touch /var/run/nginx.pid \
  && chown -R appuser:appgroup /var/run/nginx.pid

USER appuser

EXPOSE 80

HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -q --spider http://localhost/health || exit 1

CMD ["nginx", "-g", "daemon off;"]
