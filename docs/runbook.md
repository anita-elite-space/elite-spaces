# Runbook
- API down: `pm2 status`, `pm2 logs elite-api --lines 200`, `pm2 reload elite-api`.
- Payment paid but booking not confirmed: look up the order in the Razorpay dashboard, check `payments.raw_event`, replay the webhook.
- OTP not arriving: check the SMS provider dashboard and DLT template approval; use the test number for store reviewers.
- Restore test: once a quarter, restore the latest backup to a scratch database and run a few queries.

## File storage (talent ID documents, selfies, auditions, portfolio)
- Development and tests: files are saved in `apps/api/storage/` and `apps/api/storage-test/` (git-ignored). Never commit them.
- Production: a **private** Lightsail Object Storage bucket in Mumbai (`ap-south-1`). Never enable public access on the bucket.
  1. Lightsail console → Storage → Create bucket (Mumbai). Keep "All objects are private".
  2. Bucket → Permissions → Access keys → Create access key. Put the values only in the server's `.env`:
     `STORAGE_DRIVER=s3`, `S3_BUCKET=<name>`, `S3_REGION=ap-south-1`, `S3_ACCESS_KEY_ID=…`, `S3_SECRET_ACCESS_KEY=…` (leave `S3_ENDPOINT` empty).
  3. `pm2 reload elite-api`. The API refuses to start in production without these settings.
- Files are never public links: the API streams them after a permission check. Admins need "View talent documents"
  (`talent.kyc`) to open IDs and selfies, and every view is written to `audit_log` (`talent_media_view`).
- `npm ci` downloads the ffmpeg binary (package `ffmpeg-static`) used to measure and process videos. If the download is
  blocked, run `node node_modules/ffmpeg-static/install.js` again.
- Watermarks are drawn as text, so the server needs a font: on Ubuntu run `sudo apt install -y fonts-dejavu-core`
  once. Portfolio videos are watermarked in a background queue inside the API; if the API restarts, unfinished
  videos are picked up again on start. A video that cannot be processed is marked "failed" and the talent can retry.
