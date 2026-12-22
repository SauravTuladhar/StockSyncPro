---
name: e2e-checkout
description: Run StockSync Pro's full end-to-end verification across POS, storefront checkout (all payment methods), and the admin order lifecycle, in a real browser. Use when asked to "run e2e verification", "verify the checkout flow", or after changes to orders/payments/stock before considering that work done.
---

# e2e-checkout

This project's recurring verification step (see README "Known gaps" and the project's phase history) is confirming that stock, orders, and payments stay consistent across the storefront and admin console — not just that the code type-checks.

## Steps

1. Make sure both apps are running (see the `dev-up` skill) and the Supabase database is reachable.
2. Delegate the actual browser walkthrough to the **e2e-flow-runner** agent (`.claude/agents/e2e-flow-runner.md`) — it has the specific golden-path steps (admin POS sale, storefront checkout per payment method, order cancel/restock, stock-status badge consistency). Give it any specific area to focus on if this run is about a particular change (e.g. "focus on Bank Transfer and the Mark Payment Received flow").
3. If the run touched payment/checkout code specifically, also run the **payment-flow-auditor** agent on the diff — e2e passing doesn't rule out a logic bug that only shows up under concurrent orders or a retried callback, which a static review catches better than a single browser pass.
4. Summarize: which flows passed, which failed with the exact step and evidence, and whether this is a regression or a known gap (eSewa requires a real sandbox click-through that may not be completable headlessly — note that rather than reporting it as a failure).
