# Web app (Next.js)

    cd apps\web
    npx create-next-app@latest . --typescript --app --eslint --src-dir=false --import-alias "@/*"

Route groups
- `app/(public)/` search-engine pages (studio rental by locality and activity), space pages, booking flow
- `app/(owner)/` owner dashboard: calendar, bookings, utilization report
- `app/(admin)/` admin console: verify spaces, refunds, payments (admin role only)

Set the package name `@elite/web` in package.json so the root scripts work.
