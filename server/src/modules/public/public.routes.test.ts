import { beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { CouponType, OrderPaymentMethod } from "@prisma/client";
import { app } from "../../app";
import { signCustomerToken } from "../../middleware/customerAuth";

// public.routes.ts talks to Prisma only through the `prisma` singleton exported by
// ../../lib/prisma, and the checkout handler (POST /orders) runs the stock check/decrement
// and order creation inside a single prisma.$transaction(tx => ...). Mock the singleton so
// importing ../../app never constructs a real PrismaClient - vi.mock() is hoisted above these
// imports by vitest, so its factory can't close over plain top-level consts declared below it;
// vi.hoisted() defines them in that same hoisted scope (same pattern as orders.service.test.ts).
const { tx, prisma } = vi.hoisted(() => {
  const tx = {
    product: { findMany: vi.fn() },
    stock: { updateMany: vi.fn() },
    stockMovement: { create: vi.fn() },
    coupon: { findUnique: vi.fn(), updateMany: vi.fn() },
    order: { create: vi.fn() },
  };
  const prisma = {
    location: { findFirst: vi.fn() },
    coupon: { findUnique: vi.fn() },
    $transaction: vi.fn(async (callback: (tx: unknown) => unknown) => callback(tx)),
  };
  return { tx, prisma };
});

vi.mock("../../lib/prisma", () => ({ prisma }));

// Real (RFC 4122 v4) UUIDs - zod v4's z.string().uuid() checks version/variant bits, so a
// placeholder like "22222222-2222-2222-2222-222222222222" is no longer accepted.
const PRODUCT_ID = "6e400812-b14d-433c-9831-5dfb2107deab";
const LOCATION_ID = "6a820d4b-ca5d-452f-88e4-291f28e88688";

const baseBody = {
  customerName: "Jane Doe",
  email: "jane@example.com",
  shippingAddress: "123 Main St",
  paymentMethod: OrderPaymentMethod.COD,
  items: [{ productId: PRODUCT_ID, quantity: 3 }],
};

describe("POST /api/public/orders", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prisma.$transaction.mockImplementation(async (callback: (tx: unknown) => unknown) => callback(tx));
    prisma.location.findFirst.mockResolvedValue({ id: LOCATION_ID, isOnlineFulfillment: true });
    tx.product.findMany.mockResolvedValue([{ id: PRODUCT_ID, name: "Gadget", price: 15 }]);
  });

  it("computes the correct subtotal/total for a successful order", async () => {
    tx.stock.updateMany.mockResolvedValue({ count: 1 });
    tx.order.create.mockImplementation(({ data }: { data: Record<string, unknown> }) =>
      Promise.resolve({ id: "order-1", ...data })
    );

    const res = await request(app).post("/api/public/orders").send(baseBody);

    expect(res.status).toBe(201);
    // subtotal = 15 * 3 = 45; this route has no discount/tax, so total === subtotal
    expect(tx.order.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ subtotal: 45, total: 45 }),
      })
    );

    // Stock is decremented atomically with the insufficient-stock guard in the same UPDATE.
    expect(tx.stock.updateMany).toHaveBeenCalledWith({
      where: { productId: PRODUCT_ID, locationId: LOCATION_ID, quantity: { gte: 3 } },
      data: { quantity: { decrement: 3 } },
    });
  });

  it("returns 400 when stock is insufficient (atomic updateMany matched zero rows)", async () => {
    tx.stock.updateMany.mockResolvedValue({ count: 0 });

    const res = await request(app).post("/api/public/orders").send(baseBody);

    expect(res.status).toBe(400);
    expect(res.body.error).toBe("Gadget is out of stock");
    expect(tx.order.create).not.toHaveBeenCalled();
  });

  it("links the order to a logged-in customer when a valid customer bearer token is sent", async () => {
    tx.stock.updateMany.mockResolvedValue({ count: 1 });
    tx.order.create.mockImplementation(({ data }: { data: Record<string, unknown> }) =>
      Promise.resolve({ id: "order-1", ...data })
    );
    const token = signCustomerToken({ id: "cust-1", email: "jane@example.com" });

    const res = await request(app).post("/api/public/orders").set("Authorization", `Bearer ${token}`).send(baseBody);

    expect(res.status).toBe(201);
    expect(tx.order.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ customerId: "cust-1" }) })
    );
  });

  it("checks out as a guest (no customerId) with no Authorization header", async () => {
    tx.stock.updateMany.mockResolvedValue({ count: 1 });
    tx.order.create.mockImplementation(({ data }: { data: Record<string, unknown> }) =>
      Promise.resolve({ id: "order-1", ...data })
    );

    const res = await request(app).post("/api/public/orders").send(baseBody);

    expect(res.status).toBe(201);
    expect(tx.order.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ customerId: undefined }) })
    );
  });

  it("checks out as a guest when an invalid/expired bearer token is sent (optional auth never fails the request)", async () => {
    tx.stock.updateMany.mockResolvedValue({ count: 1 });
    tx.order.create.mockImplementation(({ data }: { data: Record<string, unknown> }) =>
      Promise.resolve({ id: "order-1", ...data })
    );

    const res = await request(app).post("/api/public/orders").set("Authorization", "Bearer not-a-real-jwt").send(baseBody);

    expect(res.status).toBe(201);
    expect(tx.order.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ customerId: undefined }) })
    );
  });

  describe("coupon redemption", () => {
    const couponBody = { ...baseBody, couponCode: "save10" };

    it("applies a PERCENT discount and atomically increments usedCount", async () => {
      tx.stock.updateMany.mockResolvedValue({ count: 1 });
      tx.coupon.findUnique.mockResolvedValue({
        id: "coupon-1",
        code: "SAVE10",
        type: CouponType.PERCENT,
        value: 10,
        minOrderTotal: null,
        maxUses: null,
        usedCount: 0,
        isActive: true,
        expiresAt: null,
      });
      tx.coupon.updateMany.mockResolvedValue({ count: 1 });
      tx.order.create.mockImplementation(({ data }: { data: Record<string, unknown> }) =>
        Promise.resolve({ id: "order-1", ...data })
      );

      const res = await request(app).post("/api/public/orders").send(couponBody);

      expect(res.status).toBe(201);
      // subtotal = 45, 10% off = 4.50 discount, total = 40.50
      expect(tx.order.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ couponId: "coupon-1", discountAmount: 4.5, total: 40.5 }),
        })
      );
      expect(tx.coupon.updateMany).toHaveBeenCalledWith({
        where: { id: "coupon-1", isActive: true, OR: [{ maxUses: null }, { usedCount: { lt: undefined } }] },
        data: { usedCount: { increment: 1 } },
      });
    });

    it("clamps a FLAT discount to the subtotal so total never goes negative", async () => {
      tx.stock.updateMany.mockResolvedValue({ count: 1 });
      tx.coupon.findUnique.mockResolvedValue({
        id: "coupon-2",
        code: "SAVE10",
        type: CouponType.FLAT,
        value: 500,
        minOrderTotal: null,
        maxUses: null,
        usedCount: 0,
        isActive: true,
        expiresAt: null,
      });
      tx.coupon.updateMany.mockResolvedValue({ count: 1 });
      tx.order.create.mockImplementation(({ data }: { data: Record<string, unknown> }) =>
        Promise.resolve({ id: "order-1", ...data })
      );

      const res = await request(app).post("/api/public/orders").send(couponBody);

      expect(res.status).toBe(201);
      expect(tx.order.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ discountAmount: 45, total: 0 }) })
      );
    });

    it("rejects an unknown coupon code without creating the order", async () => {
      tx.stock.updateMany.mockResolvedValue({ count: 1 });
      tx.coupon.findUnique.mockResolvedValue(null);

      const res = await request(app).post("/api/public/orders").send(couponBody);

      expect(res.status).toBe(400);
      expect(res.body.error).toBe("Invalid coupon code");
      expect(tx.order.create).not.toHaveBeenCalled();
    });

    it("rejects an expired coupon without creating the order", async () => {
      tx.stock.updateMany.mockResolvedValue({ count: 1 });
      tx.coupon.findUnique.mockResolvedValue({
        id: "coupon-3",
        code: "SAVE10",
        type: CouponType.PERCENT,
        value: 10,
        minOrderTotal: null,
        maxUses: null,
        usedCount: 0,
        isActive: true,
        expiresAt: new Date("2020-01-01"),
      });

      const res = await request(app).post("/api/public/orders").send(couponBody);

      expect(res.status).toBe(400);
      expect(res.body.error).toBe("This coupon has expired");
      expect(tx.order.create).not.toHaveBeenCalled();
    });

    it("rejects a coupon that just got exhausted by a concurrent order (atomic updateMany matched zero rows)", async () => {
      tx.stock.updateMany.mockResolvedValue({ count: 1 });
      tx.coupon.findUnique.mockResolvedValue({
        id: "coupon-4",
        code: "SAVE10",
        type: CouponType.PERCENT,
        value: 10,
        minOrderTotal: null,
        maxUses: 1,
        usedCount: 0, // stale read: another concurrent request already consumed the last use
        isActive: true,
        expiresAt: null,
      });
      tx.coupon.updateMany.mockResolvedValue({ count: 0 });

      const res = await request(app).post("/api/public/orders").send(couponBody);

      expect(res.status).toBe(400);
      expect(res.body.error).toBe("This coupon has reached its usage limit");
      expect(tx.order.create).not.toHaveBeenCalled();
    });

    it("does not touch Coupon at all when no couponCode is sent", async () => {
      tx.stock.updateMany.mockResolvedValue({ count: 1 });
      tx.order.create.mockImplementation(({ data }: { data: Record<string, unknown> }) =>
        Promise.resolve({ id: "order-1", ...data })
      );

      await request(app).post("/api/public/orders").send(baseBody);

      expect(tx.coupon.findUnique).not.toHaveBeenCalled();
      expect(tx.coupon.updateMany).not.toHaveBeenCalled();
    });
  });
});

describe("POST /api/public/coupons/validate", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns the discount preview for a valid coupon", async () => {
    prisma.coupon.findUnique.mockResolvedValue({
      id: "coupon-1",
      code: "SAVE10",
      type: CouponType.PERCENT,
      value: 10,
      minOrderTotal: null,
      maxUses: null,
      usedCount: 0,
      isActive: true,
      expiresAt: null,
    });

    const res = await request(app).post("/api/public/coupons/validate").send({ code: "save10", subtotal: 100 });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ valid: true, code: "SAVE10", discountAmount: 10 });
    // Preview never consumes a use.
    expect(tx.coupon.updateMany).not.toHaveBeenCalled();
  });

  it("returns 400 for an unknown code", async () => {
    prisma.coupon.findUnique.mockResolvedValue(null);

    const res = await request(app).post("/api/public/coupons/validate").send({ code: "NOPE", subtotal: 100 });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe("Invalid coupon code");
  });

  it("returns 400 when the order subtotal is below the coupon's minimum", async () => {
    prisma.coupon.findUnique.mockResolvedValue({
      id: "coupon-1",
      code: "BIG50",
      type: CouponType.FLAT,
      value: 50,
      minOrderTotal: 200,
      maxUses: null,
      usedCount: 0,
      isActive: true,
      expiresAt: null,
    });

    const res = await request(app).post("/api/public/coupons/validate").send({ code: "BIG50", subtotal: 100 });

    expect(res.status).toBe(400);
    expect(res.body.error).toContain("minimum order");
  });
});
