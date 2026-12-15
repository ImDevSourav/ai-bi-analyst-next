#!/usr/bin/env bash
# One command to try the app locally: starts Postgres, migrates, and runs the dev server.
# Local only: the defaults below are for a throwaway database on your machine.
set -euo pipefail
cd "$(dirname "$0")/.."

# Use Node 22 (the version the project needs) when nvm is available.
if [ -s "$HOME/.nvm/nvm.sh" ]; then . "$HOME/.nvm/nvm.sh" && nvm use 22 >/dev/null 2>&1 || true; fi

echo "Starting the database..."
docker compose up -d --wait db

echo "Applying migrations..."
DATABASE_ADMIN_URL="postgres://postgres:postgres@localhost:5434/bi_analyst" pnpm db:migrate >/dev/null

echo "Open http://localhost:3100, sign up, and click 'Load sample data'."
DATABASE_URL="postgres://bi_app:bi_app@localhost:5434/bi_analyst" \
BETTER_AUTH_SECRET="${BETTER_AUTH_SECRET:-local-demo-secret-change-me-0123456789abcdef}" \
BETTER_AUTH_URL="http://localhost:3100" \
PORT=3100 exec pnpm dev
