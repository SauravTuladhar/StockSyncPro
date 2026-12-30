# StockSync Pro — Claude Code Guidance

Fullstack TS app: Express API (`server/`, Prisma + Postgres) and a Vite/React SPA (`web/`) with a public storefront (`/`) and admin console (`/admin`). Deployed to Vercel.

Commands: `npm run dev` (both), `npm run typecheck:server` / `typecheck:web`, `npm test` (vitest), `npm run prisma:migrate`.

## Project-specific agents (`.claude/agents/`)

These already exist and are scoped to this codebase — prefer them over the generic ones below when they apply:

- **e2e-flow-runner** — browser-driven golden-path verification (POS, checkout, stock, orders). Use after any change touching those flows.
- **payment-flow-auditor** — adversarial review of checkout/order/payment code (`server/src/modules/orders/`, `server/src/modules/payments/esewa.ts`, storefront Checkout/Confirmation). Use after any change there, before deploying payment changes.
- **prisma-schema-reviewer** — reviews `server/prisma/schema.prisma` diffs and generated migration SQL for data-loss risk before `prisma migrate dev/deploy` against the shared Supabase Postgres DB.

## General-purpose agents and skills to use proactively

The `ecc` plugin is installed and its agents/skills are available in every session without further setup. Reach for these by category:

**UI (`web/`, React/Vite)**
- Agents: `ecc:react-reviewer` (any `.tsx`/React logic change), `ecc:a11y-architect` (new components, design-system work), `ecc:react-build-resolver` (Vite/React build failures)
- Skills: `frontend-patterns`, `react-patterns`, `react-performance`, `frontend-a11y`, `accessibility`

**Backend (`server/`, Express + Prisma)**
- Agents: `ecc:typescript-reviewer` (all `.ts` changes — MUST BE USED per its own description), `ecc:database-reviewer` (SQL/query/schema work)
- Skills: `backend-patterns`, `api-design`, `prisma-patterns`, `postgres-patterns`, `typescript-patterns`

**Testing (vitest + Playwright)**
- Agents: `ecc:tdd-guide` (new features/bugfixes — write tests first), `ecc:e2e-runner` / project's own `e2e-flow-runner` (browser flows), `ecc:pr-test-analyzer` (coverage review before merging)
- Skills: `react-testing`, `e2e-testing`, `tdd-workflow`

**Security**
- Agents: `ecc:security-reviewer` (MUST BE USED after code touching user input, auth, API endpoints, or sensitive data — relevant here: `server/src/modules/auth`, customer accounts/coupons, payments)
- Skills: `security-review`, `security-scan`, `web-perimeter-owasp-2025-audit`

**Database & migrations**
- Agent: project's own `prisma-schema-reviewer` (MUST BE USED before `prisma migrate dev`/`deploy` — shared Supabase Postgres DB, no do-overs on a bad migration)
- Skill: `database-migrations` for general migration-safety guidance beyond the schema diff itself

**Deployment (Vercel)**
- Agent: `vercel:deployment-expert` (CI/CD, rollbacks, env-var/domain issues)
- Skill: `deployment-patterns`; project's own `deploy` skill for the actual StockSync Pro deploy steps

**Reliability / error handling**
- Agent: `ecc:silent-failure-hunter` (MUST USE after any change with try/catch, fallback logic, or anywhere an error could be swallowed — especially stock-deduction and payment-status code)
- Skill: `error-handling`

**Domain-specific: inventory/POS**
- Skill: `inventory-demand-planning` for stock-level, reorder-point, and demand logic — generic backend skills won't cover this

**Documentation**
- Agent: `ecc:doc-updater` (keep `docs/` and codemaps in sync as features land, e.g. accounting export, barcode scanner)
- Skills: `update-docs`, `update-codemaps`

**Git workflow / commits**
- Agent: `ecc:commit-reviewer` (draft commit messages matching this repo's existing style before committing)
- Skill: `conventional-commit-review`

## Workflow

For non-trivial changes: `ecc:typescript-reviewer` / `ecc:react-reviewer` after writing code → `ecc:silent-failure-hunter` if it adds error handling/fallbacks → `ecc:security-reviewer` if it touches auth/payments/user input → project's `payment-flow-auditor` if it touches orders/checkout → project's `prisma-schema-reviewer` if `schema.prisma` changed → `e2e-flow-runner` before calling it done → `ecc:commit-reviewer` when committing.
