# Elite Spaces

Find your space. Unleash your talent. Booking marketplace for creative spaces in Pune, starting with Elite Motion Studio.

## Stack
- Mobile: React Native (Expo, TypeScript, Expo Router) in `apps/mobile`
- Web + owner dashboard + admin: React (Next.js, TypeScript) in `apps/web`
- API: Node.js, Express, TypeScript, MySQL 8 in `apps/api`
- Shared types and validators: `packages/shared`
- Database scripts: `database/` (schema, migrations, seeds)
- Deployment: AWS Lightsail (Mumbai), Nginx, PM2, GitHub Actions in `infra/` and `.github/`

## First-time setup (Windows, from D:\EliteSpaces)
1. Install Node.js LTS, Git and Docker Desktop.
2. `copy .env.example .env` and `copy apps\api\.env.example apps\api\.env`
3. `docker compose up -d` starts MySQL 8 (port 3306) and Adminer (http://localhost:8080).
4. `npm install` at the repo root.
5. Load the schema: `docker exec -i elite-mysql mysql -uroot -proot elite_spaces < database/schema.sql`
6. Optional sample data: `docker exec -i elite-mysql mysql -uroot -proot elite_spaces < database/seeds/seed.sql`
7. `npm run dev:api` then open http://localhost:4000/health
8. Create the apps (see `apps/mobile/README.md` and `apps/web/README.md`), then `npm run dev:mobile` and `npm run dev:web`.

## Folders
- `docs/` product notes, API contract, decisions, runbook
- `design/` Figma links, brand, store listing assets
- `marketing/` reel scripts (English, Hindi, Marathi), ad copy, launch checklist
- `infra/` Nginx, PM2, deploy and backup scripts
