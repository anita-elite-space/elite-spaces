# Elite Spaces

Booking marketplace for creative spaces (dance, music, podcast, photo, fitness, workshops), starting in Pune only (Mumbai and Bengaluru later). Tagline: "Find your space. Unleash your talent." First space: Elite Motion Studio (EMS). The builder is one full-stack developer working solo.

## Stack
- Mobile: React Native with Expo, TypeScript, Expo Router (`apps/mobile`)
- Web, owner dashboard and admin: React with Next.js, TypeScript (`apps/web`)
- API: Node.js, Express, TypeScript, MySQL 8 via `mysql2` (`apps/api`)
- Shared types and constants: `packages/shared` (`@elite/shared`)
- Database scripts: `database/schema.sql`, `database/migrations/`, `database/seeds/`
- Payments: Razorpay (UPI and cards). Push: Firebase. OTP SMS: provider with DLT registration.
- Hosting: AWS Lightsail in Mumbai (Node server plus managed MySQL), Nginx, PM2, GitHub Actions. Mobile builds through Expo EAS.

## Commands (run at the repo root)
- `docker compose up -d` starts MySQL 8 and Adminer (http://localhost:8080)
- `npm install`
- `npm run dev:api` then open http://localhost:4000/health
- `npm run dev:mobile`, `npm run dev:web`
- `npm run typecheck`, `npm test`

## Release 1 scope (Spaces and Bookings only)
Included: phone OTP sign-in, search by locality, activity, date, time and price, map and list, space pages, live availability with a 10-minute slot hold, instant book or owner approval, Razorpay payment, cancellation and refund rules, owner calendar and booking requests, admin verification of listings, reviews after completed bookings, push and SMS reminders.
Elite Talent (managed talent marketplace): full rules in `docs/product/elite-talent-business-rules.md`. Built so far: talent self-onboarding (`/talent/join`, `/me/talent`, Talent Agreement draft at `/talent-agreement`), admin review flow with reasons and badges, public search and profile pages, "I'm interested" enquiries handled in Admin → Enquiries, a contact-detail filter (`apps/api/src/utils/contactFilter.ts`) on talent profile text. Verification (Phase 3b): ID + live selfie upload (only ID type and last 4 stored), 60-second audition video, social-media ownership code, admin review with reasons, badge prerequisites; private files via `apps/api/src/integrations/storage.ts` (local folder in dev, Lightsail Object Storage in production). Portfolio (Phase 3a): up to 10 photos and 3 videos per talent, watermark burned in (`apps/api/src/utils/watermark.ts`; photos immediately, videos in a background queue), EXIF/GPS removed, each item admin-approved before it is public, files streamed with Range support; public pages no longer use photo links. Not built yet: bank details (3c), quotes and talent booking payments, in-platform chat with contact-detail filtering, watermarked uploads, payouts, reviews and disputes.
Get Matched is built (`/talent/match`, `/me/matches`, Admin → Match requests; module `apps/api/src/modules/matches`; shortlist of up to 3 public talents due 6 working hours later, concierge hours every day 9 am to 9 pm IST in `CONCIERGE_HOURS`; a pick becomes a normal talent enquiry). Open gigs board is built (Admin → Gigs, talent `/me/gigs`, module `apps/api/src/modules/gigs`): only verified ID Verified+ talent of a matching category and city see open gigs, never the customer or the budget; they apply with a price; admin selects up to 3, which fill the linked Get Matched shortlist. Showcase feed is built (`/showcase`, `/me/saved`, module `apps/api/src/modules/showcase`): approved watermarked portfolio videos up to 60 s of public talent, likes and saves for signed-in users, admin "keep out of Showcase" switch. Hidden from the website for now: `SHOWCASE_ENABLED = false` in `@elite/shared` removes the links and makes `/showcase` and `/me/saved` "not found" (the API stays); set it to true to bring it back. Other planned Elite Talent features (packages, video auditions, talent levels, team profiles, gigs board, standby backup, event-day check-in and SOS, corporate accounts, add-ons, referrals and partners, peak pricing, workshops) are listed in section 20 of `docs/product/elite-talent-business-rules.md`; none are built yet, so plan each one first.
Owner dashboard is built (`/owner`: overview, bookings with Requests/Upcoming/Past/Cancelled tabs, week calendar with blocked times, My studios with add/edit and "Send for review", earnings placeholder). Anyone signed in can "List your studio" (`/api/owner/onboard`); studios go live only after admin review. Booking requests (`awaiting_owner`) are approved or declined by the owner (`/api/owner/bookings/:id/approve|decline`, audited); unanswered requests are declined automatically every 5 minutes after `owner_respond_by` (24 hours, at most 2 hours before the start). Declines free the slots and set `refund_due`, which the payments step must pay back. Owners see no customer contact details and no money: see the studio rules below. Studio photos are uploaded (owner and admin studio pages; module `apps/api/src/modules/owner/photos.ts`): up to 10, JPG/PNG/WebP, re-encoded with EXIF/GPS removed, no watermark, stored privately and served at `/spaces/photos/<id>` (public only for live studios; drafts only to the owner and admins); first photo is the cover; changes show at once; pasted photo links are no longer accepted (old link photos still display).
Payments are built (module `apps/api/src/modules/payments`, gateway `apps/api/src/integrations/razorpay.ts`): Razorpay order → Checkout → signed webhook (`payment_events` ignores repeats) → `confirmed` (instant) or `awaiting_owner`; paid after the hold ended keeps the booking if the time is still free, else a full refund. Cancellation rules in `apps/api/src/utils/refundPolicy.ts` (customer sees the refund before cancelling). Razorpay's fee is never paid by Elite Spaces: taken off the customer's own-cancellation refund, or charged to the studio (`refunds.fee_charged_to = 'owner'`) when not the customer's fault. Refund job every 5 minutes, one refund per payment. Admin → Bookings (permission `payments.manage`). Without keys a fake Razorpay and a development-only "Simulate payment" button are used; setup steps in docs/runbook.md.
Reviews and payouts are built. A job every 15 minutes marks ended, confirmed bookings `completed` (`apps/api/src/jobs/completeBookings.ts`). Reviews (module `apps/api/src/modules/reviews`): 1-5 stars + optional comment, one per completed booking within 30 days, contact filter on comments, first name only in public, admin hide (audited, leaves `spaces.rating_avg`), comment removed on account deletion. Weekly owner payouts (module `apps/api/src/modules/payouts`, Monday 8 am IST for the previous Monday-Sunday): net = gross - commission - Razorpay fees charged to the studio; paid weeks never change; Admin → Payouts (calculate, mark paid with UTR, CSV); owners see only net payout and booking count (owner bank details are kept offline during the pilot).
Customer care chat is built (Help & support: `/me/support`, "Chat with us" button on every page, Admin → Support chats; module `apps/api/src/modules/support`; permission `support.manage`): human team only, no AI. Signed-in users only; team replies show as "Elite Spaces support"; OTPs, PINs, card numbers and full Aadhaar are refused (`apps/api/src/utils/sensitiveInfo.ts`); new messages arrive by polling every `SUPPORT_POLL_SECONDS` seconds (no websockets); chats are deleted with the account.
Not built yet (show only a "Notify me" or waitlist button): classes and workshops, industry requests, in-app chat between customers and talent, memberships. No AI features: the owner does not want any AI model in the app.

## Rules that must not be broken
1. **Money** is stored as integer paise. Never use floats for money.
2. **Time** is stored in UTC. Convert to Asia/Kolkata only for display.
3. **No double bookings:** every booking owns 30-minute rows in `booking_slots`, whose primary key is `(space_id, slot_start)`. Create the hold inside one transaction and treat a duplicate-key error as "slot taken" (HTTP 409). MySQL has no range exclusion constraint, so do not rely on app-level checks alone.
4. **A booking counts as paid only when the Razorpay webhook confirms it.** Verify the signature against the raw body, and ignore repeated events using the unique `razorpay_payment_id`. Never trust the app's claim that payment succeeded.
5. **Roles are checked in the API on every request** (`renter`, `owner`, `admin`). A renter sees only their own bookings; an owner sees only bookings for their own spaces.
6. **Secrets** live in `.env` files and the server environment, never in Git or in the mobile app. Use `.env.example` files for the variable names.
7. **Privacy (India's DPDP Act):** collect only what is needed, keep accounts 18+, support in-app account deletion (Apple requires it), and keep a privacy policy link in the app. Built: `/account` (profile) and `DELETE /api/users/me` (type DELETE): the account is hidden and signed out at once, signing in within 14 days cancels, then the hourly job `purgeDueAccounts` removes personal data and every uploaded file; booking/payment/audit rows stay without name or phone. Any new table with personal data must be added to that purge.

## Studio owner rules that must not be broken
1. **All money goes through Elite Spaces.** Customers pay us (Razorpay); we pay owners weekly. Owners never take payment from customers.
2. **Owners do not see or set prices.** Elite Spaces sets the price customers pay (admin only; a studio cannot go live without it). Owner API responses never include `pricePerHourPaise` or booking amounts.
3. **Owners get no customer personal details:** only the customer's first name and the booking code (`ES-XXXXXX`, shown to the customer at the studio). No phone, email or surname; contact goes through our team. `GET /api/bookings/:id` is for the customer and admins only.
4. **Owners cannot book their own studio** (`own_space`).

## Elite Talent rules that must not be broken
Full rules: `docs/product/elite-talent-business-rules.md`. These apply to every talent feature:
1. **No direct contact.** Customers never see a talent's phone, email, surname, address, social handles or any other contact route. Talent never get the customer's phone or email before a booking is confirmed (after that, only our coordinator's contact and the venue address). Public endpoints must not return these fields; add a test for every new public talent endpoint.
2. **Public name = stage name and first name only.** Never the full legal name.
3. **Only verified talent are public:** admin-approved, with at least the ✅ ID Verified badge. Profile status: draft → submitted → under_review → verified / rejected / changes_requested; verified can become suspended or blocked.
4. **All chat stays on the platform.** Messages with a phone number, email, social handle, link or words like "WhatsApp", "call me", "DM me", "Insta", "number" are hidden and flagged for admin review.
5. **All money goes through us** (Razorpay, webhook-confirmed). Advance 40% to confirm, balance 48 hours before the event. Commission 20% of the talent fee (15% on repeat bookings from the same customer; 0% launch offer for talent joining in the first 3 months), platform fee ₹199–₹999, GST on our commission and fees. Store all amounts in paise.
6. **Media is shown with our watermark** and must be the talent's own work. Do not embed or link to the talent's own social accounts publicly.
7. **ID and bank details** are visible only to authorised admins; show only masked ID data (last 4 digits).
8. **Audit everything:** every approval, rejection, badge change, refund, penalty and status change goes to `audit_log` with the admin and the reason.

## Safety rules that must not be broken (section 21)
Full detail: section 21 of `docs/product/elite-talent-business-rules.md`. When in doubt, pause or cancel: people's safety comes before revenue.
1. **Talent may decline any enquiry or booking for a safety reason, with no penalty**, at any time before the event.
2. **Higher-risk bookings need manual safety approval** before confirmation (private residence/farmhouse, ending after 11 PM, outside the talent's home city, solo female talent at a private or all-male gathering, customers with no history or low trust).
3. **Customer ID verification** (ID + selfie) is required for bookings above ₹25,000, private residences, events ending after 11 PM, out-of-city events, or any booking with a solo female talent.
4. **Live location only between check-in and check-out** of an active booking, deleted after 30 days unless an incident is open. Never track at other times.
5. **Reports are confidential:** never show the reporter's identity to the reported person. Safety reports are reviewed within 1 hour; during an investigation the accused account is suspended and payouts held, and account deletion waits.
6. **Zero tolerance** (harassment, violence, recording without consent, intoxication, forcing scope changes, fake identity): immediate permanent ban, payout hold, police complaint where needed. Users accept the Code of Conduct before their first booking.
7. **Children:** talent at events with minors need a police verification badge; talent under 18 only with a guardian's consent and presence, never late-night.
8. **Every talent has at least one emergency contact** before getting bookings; SOS is available in every active booking.

Built so far (safety): Code of Conduct (`/code-of-conduct`, `CONDUCT_VERSION`; `assertConductAccepted` guards enquiries, Get Matched requests, gig applications and talent submissions) and Report a problem (`/report`, `/me/reports`, Admin → Safety; module `apps/api/src/modules/safety`; permission `safety.manage`; investigating suspends the accused, account deletion waits for open investigations). New features that let people interact must add a report link and respect `users.suspended_at`.
Also built: emergency contacts (`talent_emergency_contacts`, 1-3, private to the talent and `safety.manage`/`talent.kyc` admins; required for gig applications, shortlists and gig selection: `assertHaveEmergencyContacts`), police verification (`police_verified_until`, admin-marked after an offline check; `assertPoliceVerified` guards everything flagged `involves_minors` on enquiries, match requests and gigs), and decline for safety (gig `declined_safety`, enquiry `talent_declined`; no penalty; opens a safety incident via `openSafetyIncident`).

## Booking states
held, awaiting_owner, confirmed, completed, cancelled, refunded, no_show. Hold length is 10 minutes. Slot size is 30 minutes. Details are in `docs/product/booking-states.md`.

## Folder map
- `apps/api/src/modules/<name>/` routes, service (SQL and business logic go here, not in routes) and schema (zod) per area: auth, users, spaces, bookings, payments, reviews, uploads, owner, admin
- `apps/api/src/jobs/` hold expiry (every minute), reminders (every 15 minutes), weekly payout report
- `apps/api/src/integrations/` razorpay, sms, push, storage, email
- `apps/mobile/app/` screens: `(auth)`, `(tabs)` Home, Explore, Bookings, Profile, `space/[id]`, `checkout`, `owner/`
- `apps/mobile/src/i18n/` English, Hindi and Marathi strings. Add every new user-facing string to all three files.
- `apps/web/app/` route groups `(public)` for search-engine pages and booking, `(owner)` dashboard, `(admin)` console
- `infra/` Nginx, PM2, deploy and backup scripts. `.github/workflows/` CI, staging deploy, mobile release.
- `docs/` product notes and runbook. `design/` Figma links and store assets. `marketing/reels/` reel scripts in English, Hindi and Marathi.

## Code conventions
- TypeScript strict mode. Validate every request body with zod. Share types through `@elite/shared`.
- Use parameterized queries only; never build SQL from user input.
- Keep route files thin. Put logic in `service.ts`. Add tests for booking, payment and refund logic first.
- Mobile: use EAS development builds for anything involving the Razorpay SDK (it uses native code and does not run in Expo Go).
- Keep the UI clean and white with dark ink text, as in the app mockup: Home, Explore, Bookings, Profile tabs.

## Business assumptions (confirm before launch)
- Cities: Pune only for now, for studios and Elite Talent; Mumbai and Bengaluru come later (fixed lists `CITIES` and `TALENT_CITIES` in `@elite/shared`; forms hide the city dropdown and "Also travel to" while there is one city). Areas are added per city in Admin → Areas; a studio must use an active area of its own city. Pilot size: 5 to 10 studios.
- Commission: about 15 percent of each studio booking (assumption used for the plan). Talent bookings: 20 percent, see the talent rules.
- Studios are paid weekly by bank transfer during the pilot (the payout report must subtract Razorpay fees charged to the studio); automatic splits (Razorpay Route) come after the pilot.
- Sample prices in the mockup: Elite Motion Studio 600 rupees an hour, Podcast and Creator Studio 800 rupees an hour.
