# Runbook
- API down: `pm2 status`, `pm2 logs elite-api --lines 200`, `pm2 reload elite-api`.
- Payment paid but booking not confirmed: look up the order in the Razorpay dashboard, check `payments.raw_event`, replay the webhook.
- OTP not arriving: check the SMS provider dashboard and DLT template approval; use the test number for store reviewers.
- Restore test: once a quarter, restore the latest backup to a scratch database and run a few queries.

## SMS login codes (MSG91 + DLT)
Every business SMS in India must be registered on DLT (TRAI). Without MSG91 keys the API does not start in production.
1. **DLT** (any operator portal, e.g. Jio, Vi, Airtel): register the business (PAN/GST, letter of authorisation),
   a 6-letter sender ID (e.g. `ELTSPC`) and this content template (type: Service Implicit / OTP):
   `{#var#} is your Elite Spaces sign-in code. It expires in 5 minutes. Do not share it with anyone. - Elite Spaces`
2. **MSG91**: create an account, add the DLT entity ID and sender ID, then create a **Flow** template with the
   same text where the code is `##otp##`, and link it to the DLT template ID. Note the Flow template ID.
3. MSG91 → API keys → create an auth key. In the server's `.env` only:
   `MSG91_AUTH_KEY=…`, `MSG91_OTP_TEMPLATE_ID=<flow template id>`, `MSG91_OTP_VAR=otp`; then `pm2 reload elite-api`.
4. Test: sign in with your own phone. If it fails, the person sees "We could not send the code" and the API log shows
   `[sms] … not sent: MSG91 <status>: <reason>` (never the code). Common reasons: template not approved/linked,
   sender ID mismatch, no balance.
- Development: leave the keys empty and the code is shown on the sign-in screen. Fill them in locally only to test
  real delivery to your own phone. Tests never send real SMS.
- Abuse limits stay: 60 s between codes, a few codes per number per window, 10 requests per 10 minutes per address,
  5 wrong tries per code. Keep a low balance alert in MSG91.

## Android: install the website as an app (emulator) and the Play Store
The website is an installable app (manifest `/manifest.webmanifest`, icons in `apps/web/public/icons/`). The Play
Store version is the same website wrapped as a Trusted Web Activity (TWA); `apps/mobile` is not built yet.

**Try it on an emulator (free):**
1. Install Android Studio → Device Manager → create a Pixel phone (recent Android) → start it.
2. On the PC, with the website running on port 3000: `adb reverse tcp:3000 tcp:3000`
   (`adb` is in `%LOCALAPPDATA%\Android\Sdk\platform-tools`).
3. In the emulator open Chrome → `http://localhost:3000` → menu ⋮ → **Install app**. It appears on the home screen.

**Play Store (once the site is live on its domain with HTTPS):**
1. PWABuilder.com → enter the live address → Android → package name e.g. `in.elitespaces.app` → download the
   signed package (AAB) **and the signing key**. Keep the key and its passwords safe and offline; every update needs it.
2. Google Play Console (one-time fee ~US$25) → create the app → upload the AAB to **Internal testing** first.
   Turn on Play App Signing; copy the **SHA-256 certificate fingerprint** from Setup → App signing.
3. In the website's server `.env`: `ANDROID_PACKAGE_NAME=in.elitespaces.app` and
   `ANDROID_SHA256_FINGERPRINTS=<Play App Signing SHA-256>,<your upload key SHA-256>`, then restart the website.
   Check `https://<domain>/.well-known/assetlinks.json` shows them (without this the app shows a browser bar).
4. New **personal** developer accounts must run a **closed test with at least 12 testers for 14 days** before
   production. Registering as an **organisation** (needs a D-U-N-S number) avoids this.
5. Store listing: screenshots, short and full description, the privacy policy link (`/privacy`), the Data safety
   form (phone number, name, email, photos, documents; data encrypted in transit; users can delete their account).

## Launch phases (BOOKINGS_OPEN / TALENT_OPEN)
Two switches in the API server's `.env` decide what is open. Empty = open in development, **closed in production**.
The website reads them from the API (`GET /api/config`), so they are set in one place only.

| Phase | Who uses it | `.env` |
|---|---|---|
| 1. Now | Space owners, admins, BG team. Visitors can look at live spaces; "Bookings open soon". Talent hidden. | `BOOKINGS_OPEN=false`, `TALENT_OPEN=false` |
| 2. ~15 days later | + customers search, book, pay, cancel and reschedule | `BOOKINGS_OPEN=true`, `TALENT_OPEN=false` |
| 3. Last | + Elite Talent, Get Matched, gigs | `BOOKINGS_OPEN=true`, `TALENT_OPEN=true` |

To open a phase: edit the API's `.env`, then `pm2 reload elite-api`. Before phase 2, make sure Razorpay live keys and the
webhook (including `payment_link.paid`) are set and tested. Closing bookings again stops new bookings only; existing
bookings, refunds, payouts and the Razorpay webhook keep working.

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

## Virus / safety check on uploads (ClamAV)
Every uploaded file (photos, documents, videos) is checked by ClamAV before anything else happens. Infected files are
deleted at once and the user sees "This file failed our safety check". If the scanner is down, uploads are refused
(error `scan_unavailable`), never let through. The API refuses to start in production without `CLAMAV_HOST`.
1. On the Lightsail server (Ubuntu), once:
   `sudo apt install -y clamav clamav-daemon` then `sudo systemctl stop clamav-freshclam && sudo freshclam && sudo systemctl start clamav-freshclam`
   (freshclam keeps the virus list up to date by itself).
2. Edit `/etc/clamav/clamd.conf`: set `TCPSocket 3310`, `TCPAddr 127.0.0.1` (only this server can use it) and
   `StreamMaxLength 160M` (videos are up to 150 MB). Then `sudo systemctl enable --now clamav-daemon`.
   ClamAV needs about 1.5 GB of memory: use a Lightsail plan with at least 2 GB, or add a swap file.
3. In the server's `.env`: `CLAMAV_HOST=127.0.0.1` and `CLAMAV_PORT=3310`, then `pm2 reload elite-api`.
4. Test: upload a normal photo (works); `journalctl -u clamav-daemon` shows the scans.
- Development: leave `CLAMAV_HOST` empty and files are not scanned (a warning is printed once).
- Photos are also made smaller in the browser before upload (longest side 1280 px, JPEG) and space photos are stored at
  1280 px. ID documents and talent portfolio photos are not shrunk in the browser.

## Account deletion
- People delete their account from `/account` → Delete my account. It is hidden and signed out at once; the hourly
  job removes personal data and uploaded files 14 days later. Signing in before then cancels it.
- Set `PHONE_HASH_SECRET` (32+ random characters) in the server `.env` once and never change it: it keys the
  fingerprints that stop blocked talent from re-registering after deleting their account.
- A person asking by email/phone to be deleted: ask them to use the in-app option (it proves they own the number).

## Before launch: legal checks
Have a lawyer review these before going live:
- **Aadhaar card uploads.** Talent may upload a full (unmasked) Aadhaar card photo for ID verification. The Aadhaar Act and UIDAI
  rules limit how private companies may collect and keep Aadhaar copies (usually masked copies only, or strict protection of full
  copies). Today we store only the ID type and last 4 digits as data; the photo is in private storage, visible only to admins with
  `talent.kyc`, every view is logged, and it is deleted with the account. Confirm this is enough, or switch back to masked copies.
- Privacy policy, Talent Agreement and Code of Conduct texts (all still drafts).

## Razorpay (payments and refunds)
Until keys are set, development uses a **fake Razorpay** (no real money) and the booking page shows a
"Simulate payment" button. Production refuses to start without all three keys.

1. Create a Razorpay account. **Test mode** needs no business documents: Dashboard → switch to *Test Mode*.
2. *Account & Settings → API Keys → Generate Key*. Put them in the server's `apps/api/.env` (never in Git):
   `RAZORPAY_KEY_ID=rzp_test_...` and `RAZORPAY_KEY_SECRET=...`
3. *Account & Settings → Webhooks → Add New Webhook*:
   - URL: `https://<your-api-domain>/api/payments/webhook`
   - Secret: a long random value; put the same value in `RAZORPAY_WEBHOOK_SECRET`
   - Events: `payment.captured`, `payment.failed`, `refund.processed`, `refund.failed`
4. *Payment Capture*: leave **automatic capture** on (bookings are confirmed on `payment.captured`).
5. Restart the API (`pm2 restart elite-api`). Test with Razorpay's test UPI id `success@razorpay` or a test card.
6. Going live: complete Razorpay KYC, switch to *Live Mode*, generate live keys and a live webhook, update `.env`.

How it works: a booking is paid only when the signed webhook arrives (repeats are ignored by event id).
Refunds are created in the database and sent by a job every 5 minutes; it checks Razorpay first, so a refund
is never sent twice. Razorpay's fee is never paid by Elite Spaces: it is taken off a customer's own
cancellation refund, or charged to the studio's payout when the refund is not the customer's fault
(studio declined, no answer in 24 hours, time taken after a late payment, admin cancels for the studio).
A refund that fails 10 times shows as *failed* in Admin → Bookings for manual follow-up.

## Owner & property verification (site visit)
Every space is checked before it goes live (Admin → Property verification, permission "Verify owners & properties").
1. Open the space in the queue. Check the ID (name matches the account), Index II / sale deed or rent agreement + owner's NOC
   (name and address match the listing), the electricity bill (last 3 months, same address) and the walkthrough video
   (starts at the signboard and matches the photos). Every document you open is recorded in the audit log; never download or share them.
2. Call the owner through the support chat to fix a time, visit the space, and confirm the signboard, the room and the equipment match.
3. Record the visit date, who visited, notes and (optional) photos, tick every checklist item, then **Verify owner & property**.
   If anything is wrong, use **Ask for different documents** with the reasons.
4. Only then approve the listing itself (Review queue). Spaces that were live before this rule have 14 days; after that they are paused automatically.

## Pincodes for all of India (one-time import)
Pune, Mumbai and Bengaluru pincodes come with the migrations (072, 073). To let the pincode box recognise every Indian
pincode (without it, owners in other cities type the city and area themselves):
1. Download the official CSV: data.gov.in → search "All India Pincode Directory" (Department of Posts) → Download → CSV.
   Keep it outside the repository (it is not committed).
2. Run at the repo root: `npm run import-pincodes -- C:/path/to/pincode-directory.csv`
   It needs the columns officename, pincode, officetype, district, statename; adds or updates about 19,000 pincodes in
   batches and writes one `pincodes_import` audit entry. Safe to run again when India Post publishes a new file.
3. On the server, run the same command once after `npm run db:migrate`.
Owners can list spaces in any city; their area joins Admin → Areas when the space is published. To show a city in the
customer search's city list, add it to `CITIES` in `packages/shared/src/constants.ts`.
