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
# apply any new SQL files from database/migrations in order (keep a record of the last applied file)
pm2 reload infra/pm2/ecosystem.config.js
