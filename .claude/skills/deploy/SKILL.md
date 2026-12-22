---
name: deploy
description: Deploy StockSync Pro's two Vercel projects (server API, web app) and apply pending Supabase migrations. Use when asked to "deploy stocksync", "ship to vercel", or "push migrations to production".
---

# deploy

StockSync Pro ships as two separate Vercel projects against one shared Supabase Postgres database. This is a production deploy — confirm with the user before pushing if there's any doubt about which environment/branch is intended.

## Order matters

1. **Migrate the database first**, from `server/` with the `DIRECT_URL` (port 5432, not the pooled 6543 one):
   ```
   cd server && npx prisma migrate deploy
   ```
   Never run `prisma migrate dev` against production — it can generate a new migration interactively and drift from what's committed. If a `prisma-schema-reviewer` review of the pending migration hasn't happened yet, run that first — this step is irreversible against live data.
2. **Server** (`server/`, Vercel project root `server/`):
   - Vercel auto-detects `api/index.ts` as the serverless function; `server/vercel.json` rewrites all paths to it.
   - Required env vars on the Vercel project: `DATABASE_URL`, `DIRECT_URL`, `JWT_SECRET`, `SERVER_PUBLIC_URL` (must be the real HTTPS deployment URL — eSewa requires it), `STOREFRONT_URL` (the web app's deployed URL), and the `ESEWA_*`/`BANK_*` vars if going to real payments rather than UAT/placeholders.
3. **Web app** (`web/`, Vercel project root `web/`):
   - `web/vercel.json` rewrites all paths to `index.html` for client-side routing (both `/` and `/admin` are handled by this one SPA).
   - Required env var: `VITE_API_URL` pointing at the deployed server project's URL + `/api`.
   - This is the project that should carry the customer-facing domain.
4. Deploy server before (or together with) web, since the web app's build doesn't depend on the server but its runtime does — deploying web first just means a brief window where it points at a stale/unreachable API if the server deploy is still in progress.

## Post-deploy checks

- `curl -sf https://<server-deployment>/api/health`
- Log in to `/admin` on the deployed web app, confirm it reaches the deployed server (not localhost — check `VITE_API_URL` baked into the build).
- If eSewa production credentials were just swapped in, this is also the point to confirm `SERVER_PUBLIC_URL` is HTTPS and matches the actual deployment, since eSewa requires it live (see README "Known gaps").
