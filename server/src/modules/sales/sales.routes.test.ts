import { beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { PaymentMethod, Role } from "@prisma/client";
import { app } from "../../app";

// sales.routes.ts (like orders.service.ts) talks to Prisma only through the `prisma`
// singleton exported by ../../lib/prisma, and the checkout handler runs everything inside
// a single prisma.$transaction(tx => ...). Mock both the singleton and the auth middleware
// so importing ../../app never constructs a real PrismaClient or needs a real JWT_SECRET to
// verify a bearer token - vi.mock() is hoisted above these imports by vitest, so its factory
// can't close over plain top-level consts declared below it; vi.hoisted() defines them in
// that same hoisted scope (same pattern as orders.service.test.ts).
const { tx, prisma } = vi.hoisted(() => {
  const tx = {
    product: { findMany: vi.fn() },
    stock: { updateMany: vi.fn() },
    stockMovement: { create: vi.fn() },
    sale: { create: vi.fn() },
  };
  const prisma = {
    sale: { findMany: vi.fn(), findUnique: vi.fn() },
    $transaction: vi.fn(async (callback: (tx: unknown) => unknown) => callback(tx)),
  };
  return { tx, prisma };
});

vi.mock("../../lib/prisma", () => ({ prisma }));

// Bypass real JWT verification/role checks: stub a cashier identity directly so the route's
// own business logic (stock + discount validation) is what's under test here.
vi.mock("../../middleware/auth", () => ({
  requireAuth: (req: { user?: unknown }, _res: unknown, next: () => void) => {
    req.user = { id: "cashier-1", role: Role.CASHIER, email: "cashier@test.com" };
    next();
  },
  requireRole:
    () =>
    (_req: unknown, _res: unknown, next: () => void) =>
      next(),
}));

// Real (RFC 4122 v4) UUIDs - zod v4's z.string().uuid() checks version/variant bits, so a
// placeholder like "22222222-2222-2222-2222-222222222222" is no longer accepted.
const PRODUCT_ID = "cb3afe2a-8659-4524-a9f2-c8dae71a868a";
const LOCATION_ID = "21753574-ae32-41dc-9da7-e1311353df02";

const baseBody = {
  locationId: LOCATION_ID,
  paymentMethod: PaymentMethod.CASH,
  items: [{ productId: PRODUCT_ID, quantity: 2 }],
};

describe("POST /api/sales", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prisma.$transaction.mockImplementation(async (callback: (tx: unknown) => unknown) => callback(tx));
    tx.product.findMany.mockResolvedValue([{ id: PRODUCT_ID, name: "Widget", price: 10, variants: [] }]);
  });

  it("computes the correct total for a successful sale", async () => {
    tx.stock.updateMany.mockResolvedValue({ count: 1 });
    tx.sale.create.mockImplementation(({ data }: { data: Record<string, unknown> }) =>
      Promise.resolve({ id: "sale-1", ...data })
    );

    const res = await request(app)
      .post("/api/sales")
      .set("Authorization", "Bearer faketoken")
      .send({ ...baseBody, discount: 5, tax: 2 });

    expect(res.status).toBe(201);
    // subtotal = 10 * 2 = 20; total = 20 - 5 (discount) + 2 (tax) = 17
    expect(tx.sale.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ subtotal: 20, discount: 5, tax: 2, total: 17 }),
      })
    );

    // Stock is decremented atomically with the insufficient-stock guard in the same UPDATE.
    expect(tx.stock.updateMany).toHaveBeenCalledWith({
      where: { productId: PRODUCT_ID, variantId: null, locationId: LOCATION_ID, quantity: { gte: 2 } },
      data: { quantity: { decrement: 2 } },
    });
  });

  it("returns 400 when stock is insufficient (atomic updateMany matched zero rows)", async () => {
    tx.stock.updateMany.mockResolvedValue({ count: 0 });

    const res = await request(app).post("/api/sales").set("Authorization", "Bearer faketoken").send(baseBody);

    expect(res.status).toBe(400);
    expect(res.body.error).toBe("Insufficient stock for Widget at this location");
    expect(tx.sale.create).not.toHaveBeenCalled();
  });

  it("returns 400 for an oversized discount and never attempts the sale write", async () => {
    tx.stock.updateMany.mockResolvedValue({ count: 1 });

    const res = await request(app)
      .post("/api/sales")
      .set("Authorization", "Bearer faketoken")
      .send({ ...baseBody, discount: 100, tax: 0 });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe("Discount cannot exceed subtotal plus tax");
    expect(tx.sale.create).not.toHaveBeenCalled();
  });

  describe("variant-aware checkout", () => {
    const VARIANT_ID = "ad5140c3-e818-47ae-a513-371e0e76e5ec";

    it("rejects an item missing a variantId for a product that tracks variants", async () => {
      tx.product.findMany.mockResolvedValue([
        { id: PRODUCT_ID, name: "Widget", price: 10, variants: [{ id: VARIANT_ID, priceOverride: null, isActive: true }] },
      ]);

      const res = await request(app).post("/api/sales").set("Authorization", "Bearer faketoken").send(baseBody);

      expect(res.status).toBe(400);
      expect(res.body.error).toContain("requires a variant");
      expect(tx.sale.create).not.toHaveBeenCalled();
    });

    it("decrements the matching variant's stock row and prices using its override", async () => {
      tx.product.findMany.mockResolvedValue([
        { id: PRODUCT_ID, name: "Widget", price: 10, variants: [{ id: VARIANT_ID, priceOverride: 12, isActive: true }] },
      ]);
      tx.stock.updateMany.mockResolvedValue({ count: 1 });
      tx.sale.create.mockImplementation(({ data }: { data: Record<string, unknown> }) =>
        Promise.resolve({ id: "sale-1", ...data })
      );

      const res = await request(app)
        .post("/api/sales")
        .set("Authorization", "Bearer faketoken")
        .send({ ...baseBody, items: [{ productId: PRODUCT_ID, variantId: VARIANT_ID, quantity: 2 }] });

      expect(res.status).toBe(201);
      // 12 (variant override) * 2 = 24, not 10 (base price) * 2 = 20.
      expect(tx.sale.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ subtotal: 24 }) }));
      expect(tx.stock.updateMany).toHaveBeenCalledWith({
        where: { productId: PRODUCT_ID, variantId: VARIANT_ID, locationId: LOCATION_ID, quantity: { gte: 2 } },
        data: { quantity: { decrement: 2 } },
      });
    });
  });
});
