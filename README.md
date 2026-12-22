# StockSync Pro

Built from `Req.txt`, which describes a full enterprise system (e-commerce
site, mobile scanning, payment/accounting integrations, multi-platform apps).
This is built in deliberately scoped phases rather than all at once:

- **Phase 1 (done)**: core inventory/POS backend + admin web UI.
- **Phase 2 (done)**: public e-commerce storefront, built on top of phase 1's
  API.
- **Phase 3 (done)**: payments — eSewa (Nepal's digital wallet) and manual
  bank transfer, added to the storefront checkout alongside Cash on Delivery.
- **Phase 4 (done)**: merged the admin dashboard and the public storefront
  into one frontend app (`web/`) — the site is public at `/`, and `/admin`
  is the admin login + console, instead of two separately deployed apps.
- **Phase 5 (done)**: merged the server and the web app into one project at
  the repo root — one `package.json`, one `node_modules`, one Vercel deploy.
  The Express API now ships as a root-level `api/` serverless function.
- **Next**: accounting export, then a web-based barcode/QR scanner (camera
  via the browser — no native app, per the user's direction).

## Stack

- **One project, repo root**: Node.js, Express, TypeScript, Prisma ORM, JWT
  auth, zod validation (API) + React, Vite, React Router, axios (frontend).
  Source stays split — `server/src` (API), `server/prisma` (schema/migrations/seed),
  `web/src` (frontend) — but there's a single `package.json`/`node_modules`
  and a single `npm run dev`/`npm run build` for both.
- **Frontend** (`web/`), one app, two sections:
  - Public storefront at `/` — no login, e-commerce site.
  - Admin console at `/admin` — login required, manages inventory, purchases
    (suppliers/stock), sales (POS), and expenses.
- **API**: served at `/api/*` — same origin as the frontend in production
  (`api/index.ts` at the repo root, a Vercel serverless function wrapping the
  Express app in `server/src/app.ts`).
- **Database**: Supabase (hosted Postgres) via Prisma.
- **Deployment target**: Vercel, one project (see below).

## What's implemented

### Core (phase 1)
- Products (SKU, barcode, price, cost, category, supplier, reorder point/min stock)
- Hierarchical categories, suppliers, multi-location (`Location`: warehouse/store)
- Stock per product+location, audited via `StockMovement` (receive/sale/adjustment/return)
- Batch/lot tracking with expiry dates
- POS checkout: deducts stock transactionally, records payment method, line items; returns
- Expenses with categories
- Dashboard: today's sales total, payment-method breakdown, top products, low-stock + reorder alerts, expiring-soon batches, pending online orders
- Reports: Profit & Loss (revenue, COGS, gross/net profit, expenses by category), stock valuation (cost vs retail)
- Roles: ADMIN, MANAGER, CASHIER, WEBSITE_MANAGER

### E-commerce site (phase 2)
- Public, unauthenticated API under `/api/public`: category tree, product
  browsing/search with a computed stock-status badge ("In Stock"/"Low
  Stock"/"Out of Stock"), product detail with images + reviews, guest
  checkout, guest order lookup by id+email.
- Product images (`ProductImage`, admin pastes a URL — no upload pipeline
  yet) and customer reviews/ratings (`Review`, no moderation queue yet).
- Checkout creates an `Order` (separate from in-person `Sale`s) against
  whichever `Location` is flagged `isOnlineFulfillment` (seed flags "Main
  Store"), deducting stock the same way POS does — so web and in-store stock
  stay in sync in real time, per the original spec.
- Admin: Orders page (`/admin/orders`) to view orders and mark
  Fulfilled/Cancelled (cancelling restocks).

### Payments (phase 3)
- Checkout supports three payment methods: **Cash on Delivery**, **eSewa**,
  and **Bank Transfer**.
- **eSewa**: full ePay v2 flow — signed redirect to eSewa's hosted payment
  page, server-side signature verification of the callback
  (`src/modules/payments/esewa.ts`), and a mandatory server-to-server status
  check before ever marking an order paid (never trusts the callback alone).
  Defaults to eSewa's own published UAT test merchant (`EPAYTEST`) via env
  vars — swap in real production credentials later, no code change needed.
  Signature math was verified independently with `openssl dgst -hmac` against
  the server's output, not just by reading the code.
  Stock is deducted at order creation same as COD; if the eSewa payment then
  fails or can't be confirmed, the order is auto-cancelled and restocked
  (`src/modules/orders/orders.service.ts`'s `cancelAndRestock`, shared with
  the admin Cancel button).
  **Real eSewa production credentials, and a live browser to click through
  their hosted checkout, are both outside what can be set up or tested
  here** — that step is on you once deployed.
- **Bank Transfer**: no gateway — checkout shows configured bank details +
  the order's reference; admin manually confirms via a new "Mark Payment
  Received" button on the Orders page (`PUT /api/orders/:id/payment-status`).
- POS (`Sale`) payment methods are untouched by this phase — it's scoped to
  storefront checkout only.

## Local setup

### 1. Database (Supabase)

1. Create a project at [supabase.com](https://supabase.com) (free tier is fine).
2. Project Settings → Database → Connection string: copy the **pooled** connection
   (port 6543, `?pgbouncer=true`) and the **direct** connection (port 5432).
3. At the repo root: `cp .env.example .env` and fill in `DATABASE_URL` (pooled)
   and `DIRECT_URL` (direct), plus a random `JWT_SECRET`.

### 2. Install + run (one command for both server and web)

```bash
npm install                 # once, at the repo root — installs everything
npx prisma migrate deploy   # applies the committed migrations to your Supabase DB
npx prisma db seed          # creates admin/cashier users + sample data (incl. images/reviews)
npm run dev                 # starts both: API on :4000, web on :5173
```

Seeded logins: `admin@stocksync.local` / `ChangeMe123!` (or whatever you set
`SEED_ADMIN_EMAIL`/`SEED_ADMIN_PASSWORD` to), and `cashier@stocksync.local` / `Cashier123!`.

Local dev runs the frontend (`:5173`) and API (`:4000`) on different ports,
so `.env`'s `VITE_API_URL=http://localhost:4000/api` is needed there; in the
deployed app they're the same origin and this var isn't set at all (the
frontend defaults to same-origin `/api`).

- Public storefront (`http://localhost:5173/`): browse a category → open a
  product → add to cart → checkout as a guest (Cash on Delivery) → confirm
  the stock dropped in the admin Stock page and the order shows up in the
  admin Orders page.
- Admin console (`http://localhost:5173/admin`, redirects to `/admin/login`
  if not logged in): log in → add a product (+ an image URL via the
  "Images" toggle on its row) → check it under Stock → run a sale in POS →
  confirm stock decremented and it shows on the Dashboard → add an expense →
  check Reports.

## Deploying to Vercel

One Vercel project for the whole repo:

- Import the repo with root directory `.` (the repo root).
- Build command: `npm run build` (runs `vite build`, output to `dist/`).
  Output directory: `dist`.
- Vercel auto-detects the root-level `api/index.ts` as a serverless
  function; `vercel.json` rewrites `/api/*` to it and everything else to
  `index.html` for client-side routing (covers both the public storefront
  and `/admin`).
- Set env vars `DATABASE_URL`, `DIRECT_URL`, `JWT_SECRET`,
  `SEED_ADMIN_EMAIL`/`SEED_ADMIN_PASSWORD`, `SERVER_PUBLIC_URL`,
  `STOREFRONT_URL` (both should be your deployed domain), eSewa and bank
  vars in the Vercel project's Environment Variables — not `VITE_API_URL`,
  since same-origin `/api` is used automatically.
- Run `npx prisma migrate deploy` against Supabase before (or as part of)
  your deploy — Vercel's serverless functions should not run `migrate dev`.

## Known gaps / next steps

- No accounting export (QuickBooks/Xero) integration yet.
- eSewa is wired to their UAT sandbox by default; going live needs your real
  `ESEWA_MERCHANT_CODE`/`ESEWA_SECRET_KEY` (from the eSewa Merchant
  Dashboard) and production form/status URLs (`ESEWA_FORM_URL`/
  `ESEWA_STATUS_URL`, see `.env.example`), plus HTTPS `SERVER_PUBLIC_URL`
  since eSewa requires it in production.
- Bank details shown at checkout are placeholders (`BANK_NAME`/
  `BANK_ACCOUNT_NAME`/`BANK_ACCOUNT_NUMBER` env vars) — swap in your real
  account details.
- No barcode/QR scanning yet — planned as a web page that opens the device
  camera (no native/React Native app), feeding into Add Product / POS /
  Stock Adjust.
- Product images are plain URLs (admin-pasted), not an upload pipeline to
  Supabase Storage.
- No review moderation queue — reviews post live; admin can only delete them
  outright (no "hide pending approval" state).
- Guest checkout only, no customer accounts — matches current scope but
  there's no order history for a returning customer beyond the order-link
  they're given at checkout.
- Auth is custom JWT, not Supabase Auth — fine for now, but if you later want
  Supabase's built-in auth/RLS you'd migrate the `User` model to it.
- `npm audit` in `web/` flags a moderate, dev-server-only esbuild advisory
  (only exploitable while running `vite dev` and visiting a malicious site
  at the same time) — the fix requires Vite 8, a breaking upgrade not taken
  here. Production builds (`vite build`) are unaffected.
