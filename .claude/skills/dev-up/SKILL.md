---
name: dev-up
description: Start StockSync Pro's local dev environment (server + web app) and sanity-check it's wired up correctly. Use when asked to "run the app", "start dev servers", "spin up stocksync", or before any manual/e2e testing session.
---

# dev-up

StockSync Pro is a single merged project (root `package.json`) that runs two processes against one shared Supabase Postgres database:

- Server — Express API (`server/src`), default `http://localhost:4000`
- Web — one Vite SPA (root `web/`, configured via root `vite.config.ts`), storefront at `/`, admin at `/admin`, default `http://localhost:5173`

Both are started together from the repo root with one command; there's no separate `server/` or `web/` package.json anymore.

## Steps

1. **Check the root `.env` exists** — one file at the repo root (not `server/.env` / `web/.env`). If missing, copy from the root `.env.example` and tell the user to fill in `DATABASE_URL`/`DIRECT_URL` (Supabase) and `JWT_SECRET` before continuing. Don't invent values. Other vars in `.env.example`: `PORT` (defaults 4000), `SERVER_PUBLIC_URL`, `STOREFRONT_URL`, seed admin credentials (`SEED_ADMIN_EMAIL`/`SEED_ADMIN_PASSWORD`), eSewa UAT defaults (`ESEWA_*`), bank transfer placeholders (`BANK_*`), and `VITE_API_URL` (only needed in local dev since the web app and API run on different ports — leave unset in production).
2. **Install once, from the repo root**:
   ```
   npm install        # only if node_modules missing or package.json changed — installs both server and web deps, and runs postinstall (prisma generate)
   ```
3. **Start both dev servers together**:
   ```
   npm run dev         # runs `concurrently` for npm:dev:server (ts-node-dev, :4000) and npm:dev:web (vite, :5173)
   ```
   Individual pieces also exist if you need just one: `npm run dev:server` or `npm run dev:web`.
4. Run `npm run dev` as a background task (it's long-running) rather than foreground — use `run_in_background` or the Monitor tool, not a blocking call, so the session stays usable.
5. Confirm the server is up: `curl -sf http://localhost:4000/api/health` should return `{"ok":true}`.
6. If this is a fresh database (no seed data), from the repo root: `npx prisma migrate deploy` (or `npm run prisma:migrate` for a dev migration) then `npx prisma db seed` (or `npm run prisma:seed`). The Prisma schema path is `server/prisma/schema.prisma` (set via the `"prisma"` key in root `package.json`), so these commands work from the repo root without `cd`-ing into `server/`. Seeded logins: `admin@stocksync.local` / `ChangeMe123!`, `cashier@stocksync.local` / `Cashier123!` (or whatever `SEED_ADMIN_EMAIL`/`SEED_ADMIN_PASSWORD` were set to).

## After startup

Tell the user both URLs (`http://localhost:4000` API, `http://localhost:5173` web) and the seeded admin login. If they're about to test checkout, mention eSewa defaults to the UAT sandbox (`EPAYTEST` merchant) unless real credentials are set in the root `.env`.
