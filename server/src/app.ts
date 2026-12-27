import express, { ErrorRequestHandler } from "express";
import cors from "cors";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import { authRouter } from "./modules/auth/auth.routes";
import { usersRouter } from "./modules/users/users.routes";
import { categoriesRouter } from "./modules/categories/categories.routes";
import { suppliersRouter } from "./modules/suppliers/suppliers.routes";
import { locationsRouter } from "./modules/locations/locations.routes";
import { productsRouter } from "./modules/products/products.routes";
import { stockRouter } from "./modules/stock/stock.routes";
import { batchesRouter } from "./modules/batches/batches.routes";
import { salesRouter } from "./modules/sales/sales.routes";
import { expensesRouter } from "./modules/expenses/expenses.routes";
import { dashboardRouter } from "./modules/dashboard/dashboard.routes";
import { reportsRouter } from "./modules/reports/reports.routes";
import { publicRouter } from "./modules/public/public.routes";
import { ordersRouter } from "./modules/orders/orders.routes";
import { customersRouter } from "./modules/customers/customers.routes";
import { couponsRouter } from "./modules/coupons/coupons.routes";
import { reviewsRouter } from "./modules/reviews/reviews.routes";
import { HttpError } from "./utils/errors";

export const app = express();

// Security headers. CSP is explicitly disabled for now: StockSyncPro serves a Vite-built
// React SPA and eSewa payment form-POST redirects from this same origin, and a default/strict
// CSP would risk breaking inline scripts Vite may emit or the eSewa redirect flow. Revisit with
// a properly scoped policy in a dedicated CSP rollout rather than as part of this hardening pass.
app.use(
  helmet({
    contentSecurityPolicy: false,
  })
);

app.use(cors());
app.use(express.json());

app.get("/api/health", (_req, res) => res.json({ ok: true }));

// Defense-in-depth: a light global ceiling on all API traffic per IP.
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: true,
  legacyHeaders: false,
});
app.use("/api", apiLimiter);

app.use("/api/auth", authRouter);
app.use("/api/users", usersRouter);
app.use("/api/categories", categoriesRouter);
app.use("/api/suppliers", suppliersRouter);
app.use("/api/locations", locationsRouter);
app.use("/api/products", productsRouter);
app.use("/api/stock", stockRouter);
app.use("/api/batches", batchesRouter);
app.use("/api/sales", salesRouter);
app.use("/api/expenses", expensesRouter);
app.use("/api/dashboard", dashboardRouter);
app.use("/api/reports", reportsRouter);
app.use("/api/public", publicRouter);
app.use("/api/orders", ordersRouter);
app.use("/api/customers", customersRouter);
app.use("/api/coupons", couponsRouter);
app.use("/api/reviews", reviewsRouter);

const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message });
  }
  console.error(err);
  res.status(500).json({ error: "Internal server error" });
};
app.use(errorHandler);
