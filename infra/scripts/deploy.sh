#!/usr/bin/env bash
set -euo pipefail
cd /srv/elite-spaces
git pull --ff-only
npm ci
npm run build -w @elite/shared
npm run build -w @elite/api
npm run build -w @elite/web
# apply any new SQL files from database/migrations in order (keep a record of the last applied file)
pm2 reload infra/pm2/ecosystem.config.js
