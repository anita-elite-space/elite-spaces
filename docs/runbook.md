# Runbook
- API down: `pm2 status`, `pm2 logs elite-api --lines 200`, `pm2 reload elite-api`.
- Payment paid but booking not confirmed: look up the order in the Razorpay dashboard, check `payments.raw_event`, replay the webhook.
- OTP not arriving: check the SMS provider dashboard and DLT template approval; use the test number for store reviewers.
- Restore test: once a quarter, restore the latest backup to a scratch database and run a few queries.
