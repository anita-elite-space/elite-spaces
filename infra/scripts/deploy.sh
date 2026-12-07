#!/usr/bin/env bash
# Usage: deploy.sh [commit-sha]
# Called by the GitHub deploy workflows with the exact commit that passed CI.
set -euo pipefail
cd /srv/elite-spaces

REF="${1:-origin/main}"
git fetch --prune origin
git checkout --detach "$REF"

npm ci
npm run build -w @elite/shared
npm run build -w @elite/api
if [ -f apps/web/package.json ]; then npm run build -w @elite/web; fi
# Apply new files from database/migrations (each runs once; recorded in schema_migrations).
# Reads DB_* from apps/api/.env on the server. Never run db:load on a server: it drops databases.
npm run db:migrate
pm2 reload infra/pm2/ecosystem.config.js
