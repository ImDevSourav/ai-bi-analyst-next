#!/usr/bin/env bash
# One command to check everything: lint, types, unit/integration tests and evals, build, browser tests.
set -euo pipefail
cd "$(dirname "$0")/.."
if [ -s "$HOME/.nvm/nvm.sh" ]; then . "$HOME/.nvm/nvm.sh" && nvm use 22 >/dev/null 2>&1 || true; fi

export DATABASE_URL="postgres://bi_app:bi_app@localhost:5434/bi_analyst"
export BETTER_AUTH_SECRET="${BETTER_AUTH_SECRET:-local-demo-secret-change-me-0123456789abcdef}"

docker compose up -d --wait db
DATABASE_ADMIN_URL="postgres://postgres:postgres@localhost:5434/bi_analyst" pnpm db:migrate >/dev/null

pnpm lint
pnpm typecheck
pnpm test
env -u DATABASE_URL pnpm build
# Uses your installed Google Chrome. In CI, Chromium is installed instead.
E2E_BROWSER_CHANNEL="${E2E_BROWSER_CHANNEL:-chrome}" pnpm e2e
echo "All checks passed."
