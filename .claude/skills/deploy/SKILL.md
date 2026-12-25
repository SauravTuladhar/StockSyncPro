---
name: deploy
description: Deploy StockSync Pro (single merged Vercel project) and apply pending Supabase migrations. Use when asked to "deploy stocksync", "ship to vercel", or "push migrations to production".
---

# deploy

StockSync Pro is a single merged project (root `package.json`, root `vercel.json`) deployed as one Vercel project at `https://stocksyncpro.vercel.app`, serving both the API (same-origin `/api/*`) and the web app, against one shared Supabase Postgres database. This is a production deploy — confirm with the user before pushing if there's any doubt about which environment/branch is intended.

## How deploys actually happen

There's no `.vercel` directory in this repo and no `vercel` CLI installed locally — deploys are **not** done via `vercel deploy`. Instead, Vercel's GitHub integration is connected to this repo (`origin` = `github.com/SauravTuladhar/StockSyncPro`) and auto-deploys on every push to `main`. This was confirmed directly: the commit status for `857b636` shows a `"Vercel"` context with state `"success"` and description `"Deployment has completed"`, targeting the `techbuzz/stocksyncpro` Vercel project. So **a plain `git push` to `main` is the deploy mechanism** — there is no separate manual deploy step for the app code itself. Verify in the Vercel dashboard if you need to confirm a specific deployment finished or see build logs; you can also check `gh api repos/<owner>/<repo>/commits/<sha>/status` for the `Vercel` context on any commit as a quick CLI-only confirmation.

The one thing git push does **not** handle is the database migration — that's a separate, manual step you must do yourself, in order, before the schema-changing code goes live.

## Order matters

1. **Migrate the database first** (from the repo root — the Prisma schema path is `server/prisma/schema.prisma`, resolved via the `"prisma"` key in root `package.json`, so you don't need to `cd` into `server/`), using `DIRECT_URL` (port 5432, not the pooled 6543 one):
   ```
   npx prisma migrate deploy
   ```
   Never run `prisma migrate dev` against production — it can generate a new migration interactively and drift from what's committed. If a `prisma-schema-reviewer` review of the pending migration hasn't happened yet, run that first — this step is irreversible against live data.
2. **Push to `main`**:
   ```
   git push
   ```
   This triggers Vercel's GitHub integration, which builds and deploys the single project to `https://stocksyncpro.vercel.app`. There's nothing further to run locally — no `vercel deploy`, no second project to push.
3. **Required env vars** — all live on the one Vercel project now (previously split across two projects): `DATABASE_URL`, `DIRECT_URL`, `JWT_SECRET`, `PORT`, `SERVER_PUBLIC_URL` (must be the real HTTPS deployment URL — eSewa requires it; in this single combined deploy it's the same domain the site is served from), `STOREFRONT_URL` (same domain, since storefront and API are now one deployment), and the `ESEWA_*`/`BANK_*` vars if going to real payments rather than UAT/placeholders. `VITE_API_URL` should be left **unset** in production — the frontend defaults to same-origin `/api` since everything is one deployment now.

## Post-deploy checks

- `curl -sf https://stocksyncpro.vercel.app/api/health`
- Log in to `/admin` on `https://stocksyncpro.vercel.app`, confirm it reaches the API (same-origin `/api/*`, not localhost).
- If eSewa production credentials were just swapped in, this is also the point to confirm `SERVER_PUBLIC_URL` is HTTPS and matches the actual deployment, since eSewa requires it live (see README "Known gaps").
