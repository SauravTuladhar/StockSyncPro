---
name: new-module
description: Scaffold a new backend module (e.g. accounting export, barcode/QR scan endpoints) following this project's existing conventions. Use when adding a new feature area to server/src/modules/ — the two items on the roadmap right now are accounting export (QuickBooks/Xero) and a browser-based barcode/QR scanner.
---

# new-module

Every feature area in `server/src/` is a self-contained module under `server/src/modules/<name>/`, mounted once in `server/src/app.ts`. Follow the existing pattern exactly — don't introduce a new convention for a new module.

## Pattern (see `server/src/modules/expenses/expenses.routes.ts` as the clearest small example)

1. `server/src/modules/<name>/<name>.routes.ts`:
   - `export const <name>Router = Router();`
   - Auth: `<name>Router.use(requireAuth, requireRole(Role.ADMIN, Role.MANAGER));` (or whichever roles are appropriate — check `server/prisma/schema.prisma`'s `Role` enum: ADMIN, MANAGER, CASHIER, WEBSITE_MANAGER). Public/unauthenticated routes go in `server/src/modules/public/public.routes.ts` instead, following that module's pattern.
   - zod schema per endpoint, applied via `validateBody(schema)` from `server/src/utils/validate.ts`.
   - Every handler is `async (req, res, next) => { try { ... } catch (err) { next(err); } }` — errors go through `next(err)`, not a direct response; use `notFound(...)` / `HttpError` from `server/src/utils/errors.ts` for expected failures.
   - Prisma access via the shared `prisma` client from `server/src/lib/prisma.ts`.
2. If the module needs its own service logic beyond a thin route handler (like `orders.service.ts`), add `<name>.service.ts` alongside it — this is the pattern for logic shared across routes or reused elsewhere (see `cancelAndRestock`).
3. Mount it in `server/src/app.ts`: import the router, `app.use("/api/<name>", <name>Router);` — follow existing alphabetical-ish grouping, doesn't need to be exact.
4. Schema changes go in `server/prisma/schema.prisma`, then `npx prisma migrate dev --name <description>` locally. Run the **prisma-schema-reviewer** agent on the result before it's committed, since this project's database is shared Supabase Postgres with real data.
5. Admin UI goes in `web/src/admin/pages/<Name>.tsx`, wired into `web/src/admin/App.tsx`'s routes; storefront-facing UI goes in `web/src/storefront/pages/`. Match the existing pages' use of `web/src/admin/api/client.ts` / `web/src/storefront/api/client.ts` for API calls rather than raw axios per-page.

## Notes for the two known upcoming modules

- **Accounting export**: likely read-only, deriving from existing `Sale`/`Order`/`Expense` data rather than new core tables — check whether it needs a new model at all before adding one.
- **Barcode/QR scanner**: per the README, this is planned as a browser page using the device camera (no native app) feeding into Add Product / POS / Stock Adjust — it's a `web/` feature (camera access + barcode decoding library) calling existing `server/src/modules/products` and `server/src/modules/stock` endpoints, not a new server module by itself, unless a "scan to add" lookup against an external barcode database is added server-side.

After scaffolding, run `npm run build` in `server/` (and `web/` if UI was touched) to type-check before considering it done — both use `tsc`/`tsc -b` with no separate lint step.
