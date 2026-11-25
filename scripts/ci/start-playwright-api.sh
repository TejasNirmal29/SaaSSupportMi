#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/../../backend"
mkdir -p ../artifacts
nohup node dist/index.mjs > ../artifacts/playwright-backend.log 2>&1 &
api_pid=$!
echo "$api_pid" > ../artifacts/playwright-backend.pid

for attempt in $(seq 1 60); do
  if response=$(curl --silent --show-error --max-time 3 http://127.0.0.1:5000/api/v1/health 2>/dev/null); then
    if node -e 'const r=JSON.parse(process.argv[1]); if(r.success!==true || r.data?.db?.status!=="healthy") process.exit(1)' "$response"; then
      echo "API and database are healthy (PID $api_pid)."
      exit 0
    fi
  fi
  if ! kill -0 "$api_pid" 2>/dev/null; then
    echo "Backend exited before becoming healthy." >&2
    tail -100 ../artifacts/playwright-backend.log >&2 || true
    exit 1
  fi
  sleep 2
done

echo "Backend did not become healthy within 120 seconds." >&2
tail -100 ../artifacts/playwright-backend.log >&2 || true
exit 1
