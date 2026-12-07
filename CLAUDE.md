# Elite Spaces

Booking marketplace for creative spaces (dance, music, podcast, photo, fitness, workshops) in Pune. Tagline: "Find your space. Unleash your talent." First space: Elite Motion Studio (EMS). The builder is one full-stack developer working solo.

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
Not built yet (show only a "Notify me" or waitlist button): classes and workshops, talent network and industry requests, AI features, in-app chat, memberships.

## Rules that must not be broken
1. **Money** is stored as integer paise. Never use floats for money.
2. **Time** is stored in UTC. Convert to Asia/Kolkata only for display.
3. **No double bookings:** every booking owns 30-minute rows in `booking_slots`, whose primary key is `(space_id, slot_start)`. Create the hold inside one transaction and treat a duplicate-key error as "slot taken" (HTTP 409). MySQL has no range exclusion constraint, so do not rely on app-level checks alone.
4. **A booking counts as paid only when the Razorpay webhook confirms it.** Verify the signature against the raw body, and ignore repeated events using the unique `razorpay_payment_id`. Never trust the app's claim that payment succeeded.
5. **Roles are checked in the API on every request** (`renter`, `owner`, `admin`). A renter sees only their own bookings; an owner sees only bookings for their own spaces.
6. **Secrets** live in `.env` files and the server environment, never in Git or in the mobile app. Use `.env.example` files for the variable names.
7. **Privacy (India's DPDP Act):** collect only what is needed, keep accounts 18+, support in-app account deletion (Apple requires it), and keep a privacy policy link in the app.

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
- Launch city: Pune only, 3 to 4 localities, 5 to 10 pilot studios.
- Commission: about 15 percent of each booking (assumption used for the plan).
- Studios are paid weekly by bank transfer during the pilot; automatic splits (Razorpay Route) come after the pilot.
- Sample prices in the mockup: Elite Motion Studio 600 rupees an hour, Podcast and Creator Studio 800 rupees an hour.
