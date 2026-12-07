# Web app (Next.js)

    npm run dev:web        # http://localhost:3000 (start the API first: npm run dev:api)

Copy `.env.example` to `.env.local` and set `API_URL`.

- Login tokens live only in httpOnly cookies set by this app's server; browser code never sees them.
- `proxy.ts` refreshes an expired access token using the refresh cookie.
- All API calls go through `lib/api.ts` on the server (Server Components and Server Actions).

Route groups
- `app/(public)/` search, space pages, sign-in, booking flow
- `app/(owner)/` owner dashboard (phase W2)
- `app/(admin)/` admin console (phase W3)
