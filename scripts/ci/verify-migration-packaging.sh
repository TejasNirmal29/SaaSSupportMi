#!/usr/bin/env bash
set -euo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
image_tag="supportmi-backend-migration-check:${GITHUB_RUN_ID:-local}"
expected_file="$(mktemp)"
actual_file="$(mktemp)"
trap 'rm -f "$expected_file" "$actual_file"; docker image rm "$image_tag" >/dev/null 2>&1 || true' EXIT

find "$repo_root/backend/prisma/migrations" -mindepth 1 -maxdepth 1 -type d -printf '%f\n' | sort > "$expected_file"
if [[ ! -s "$expected_file" ]]; then
  echo "No repository Prisma migrations found" >&2
  exit 1
fi

docker build --tag "$image_tag" --file "$repo_root/backend/Dockerfile" "$repo_root/backend"
docker run --rm --entrypoint node "$image_tag" -e '
  const fs = require("node:fs");
  const path = "/app/prisma/migrations";
  const names = fs.readdirSync(path, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
  process.stdout.write(names.join("\n") + "\n");
' | sort > "$actual_file"

if ! diff -u "$expected_file" "$actual_file"; then
  echo "Backend image migration tree differs from repository" >&2
  exit 1
fi

echo "Backend image contains all $(wc -l < "$expected_file" | tr -d ' ') repository migrations."
