#!/usr/bin/env bash
# Weekly extra backup on top of the managed database's own backups. Needs DB_* and S3_BUCKET in the environment.
set -euo pipefail
FILE="/tmp/elite_spaces_$(date +%F).sql.gz"
mysqldump -h "$DB_HOST" -u "$DB_USER" -p"$DB_PASSWORD" --single-transaction --routines "$DB_NAME" | gzip > "$FILE"
aws s3 cp "$FILE" "s3://$S3_BUCKET/backups/"
rm "$FILE"
