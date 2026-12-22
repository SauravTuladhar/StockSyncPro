---
name: dev-up
description: Start StockSync Pro's local dev environment (server + web app) and sanity-check it's wired up correctly. Use when asked to "run the app", "start dev servers", "spin up stocksync", or before any manual/e2e testing session.
---

# dev-up

StockSync Pro is two apps sharing one Supabase Postgres database:

- `server/` — Express API, default `http://localhost:4000`
- `web/` — one Vite SPA, storefront at `/`, admin at `/admin`, default `http://localhost:5174`

## Steps

1. **Check env files exist** — `server/.env` and `web/.env`. If missing, copy from `.env.example` in each and tell the user to fill in `DATABASE_URL`/`DIRECT_URL` (Supabase) and `JWT_SECRET` in `server/.env` before continuing. Don't invent values for these.
2. **Server**:
   ```
   cd server && npm install   # only if node_modules missing or package.json changed
   npx prisma generate        # only if schema.prisma changed since last generate
   npm run dev                # ts-node-dev, http://localhost:4000
   ```
   Confirm it's up: `curl -sf http://localhost:4000/api/health` should return `{"ok":true}`.
3. **Web app**:
   ```
   cd web && npm install      # only if needed
   npm run dev                # vite, http://localhost:5174
   ```
4. Run both as background tasks (they're long-running) rather than foreground — use `run_in_background` or the Monitor tool, not a blocking call, so the session stays usable.
5. If this is a fresh database (no seed data), run from `server/`: `npx prisma migrate deploy` then `npx prisma db seed`. Seeded logins: `admin@stocksync.local` / `ChangeMe123!`, `cashier@stocksync.local` / `Cashier123!` (or whatever `SEED_ADMIN_EMAIL`/`SEED_ADMIN_PASSWORD` were set to).

## After startup

Tell the user both URLs and the seeded admin login. If they're about to test checkout, mention eSewa defaults to the UAT sandbox (`EPAYTEST` merchant) unless real credentials are set in `server/.env`.
