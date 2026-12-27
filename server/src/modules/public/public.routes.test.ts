import { beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { CouponType, OrderPaymentMethod, ReviewStatus } from "@prisma/client";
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
    product: { findUnique: vi.fn() },
    review: { create: vi.fn() },
    stock: { findMany: vi.fn() },
    $transaction: vi.fn(async (callback: (tx: unknown) => unknown) => callback(tx)),
  };
  return { tx, prisma };
});

vi.mock("../../lib/prisma", () => ({ prisma }));

const { sendOrderConfirmationEmail } = vi.hoisted(() => ({ sendOrderConfirmationEmail: vi.fn().mockResolvedValue(undefined) }));
vi.mock("../email/email.service", () => ({ sendOrderConfirmationEmail }));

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
    tx.product.findMany.mockResolvedValue([{ id: PRODUCT_ID, name: "Gadget", price: 15, variants: [] }]);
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
      where: { productId: PRODUCT_ID, variantId: null, locationId: LOCATION_ID, quantity: { gte: 3 } },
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

  it("still returns 201 when sending the order confirmation email fails", async () => {
    tx.stock.updateMany.mockResolvedValue({ count: 1 });
    tx.order.create.mockImplementation(({ data }: { data: Record<string, unknown> }) =>
      Promise.resolve({ id: "order-1", ...data })
    );
    sendOrderConfirmationEmail.mockRejectedValueOnce(new Error("provider down"));

    const res = await request(app).post("/api/public/orders").send(baseBody);

    expect(res.status).toBe(201);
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

  describe("variant-aware checkout", () => {
    const VARIANT_ID = "9a1db5b8-5987-4c03-9b80-4eba6ab248e0";

    it("rejects an item missing a variantId for a product that tracks variants", async () => {
      tx.product.findMany.mockResolvedValue([
        { id: PRODUCT_ID, name: "Gadget", price: 15, variants: [{ id: VARIANT_ID, priceOverride: null, isActive: true }] },
      ]);

      const res = await request(app).post("/api/public/orders").send(baseBody);

      expect(res.status).toBe(400);
      expect(res.body.error).toContain("requires a variant");
      expect(tx.order.create).not.toHaveBeenCalled();
    });

    it("rejects a variantId for a product that has no variants", async () => {
      // tx.product.findMany's default beforeEach mock already returns variants: []
      const res = await request(app)
        .post("/api/public/orders")
        .send({ ...baseBody, items: [{ productId: PRODUCT_ID, variantId: VARIANT_ID, quantity: 3 }] });

      expect(res.status).toBe(400);
      expect(res.body.error).toContain("does not have variants");
      expect(tx.order.create).not.toHaveBeenCalled();
    });

    it("decrements the matching variant's stock row and prices using its override", async () => {
      tx.product.findMany.mockResolvedValue([
        { id: PRODUCT_ID, name: "Gadget", price: 15, variants: [{ id: VARIANT_ID, priceOverride: 20, isActive: true }] },
      ]);
      tx.stock.updateMany.mockResolvedValue({ count: 1 });
      tx.order.create.mockImplementation(({ data }: { data: Record<string, unknown> }) =>
        Promise.resolve({ id: "order-1", ...data })
      );

      const res = await request(app)
        .post("/api/public/orders")
        .send({ ...baseBody, items: [{ productId: PRODUCT_ID, variantId: VARIANT_ID, quantity: 3 }] });

      expect(res.status).toBe(201);
      // 20 (variant override) * 3 = 60, not 15 (base price) * 3 = 45.
      expect(tx.order.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ subtotal: 60, total: 60 }) })
      );
      expect(tx.stock.updateMany).toHaveBeenCalledWith({
        where: { productId: PRODUCT_ID, variantId: VARIANT_ID, locationId: LOCATION_ID, quantity: { gte: 3 } },
        data: { quantity: { decrement: 3 } },
      });
    });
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

describe("GET /api/public/products/:id", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prisma.stock.findMany.mockResolvedValue([]);
  });

  it("only includes APPROVED reviews and only averages their ratings", async () => {
    prisma.product.findUnique.mockResolvedValue({
      id: PRODUCT_ID,
      sku: "SKU-1",
      name: "Gadget",
      description: null,
      price: 15,
      minStock: 0,
      category: null,
      images: [],
      // The mock itself just returns what the (mocked) query would produce for an
      // APPROVED-only filter - this test is really asserting the route queried with
      // that filter at all (next test) and shapes the response off whatever comes back.
      reviews: [{ id: "r1", rating: 5, status: ReviewStatus.APPROVED }],
      variants: [],
    });

    const res = await request(app).get(`/api/public/products/${PRODUCT_ID}`);

    expect(res.status).toBe(200);
    expect(res.body.averageRating).toBe(5);
    expect(res.body.reviews).toHaveLength(1);
  });

  it("includes each active variant with its own computed stock status", async () => {
    const variantId = "9a1db5b8-5987-4c03-9b80-4eba6ab248e0";
    prisma.product.findUnique.mockResolvedValue({
      id: PRODUCT_ID,
      sku: "SKU-1",
      name: "Shirt",
      description: null,
      price: 20,
      minStock: 5,
      category: null,
      images: [],
      reviews: [],
      variants: [{ id: variantId, sku: "SHIRT-L-RED", size: "L", color: "Red", priceOverride: 22, isActive: true }],
    });
    prisma.stock.findMany.mockResolvedValue([{ productId: PRODUCT_ID, variantId, quantity: 3 }]);

    const res = await request(app).get(`/api/public/products/${PRODUCT_ID}`);

    expect(res.status).toBe(200);
    expect(res.body.variants).toEqual([
      expect.objectContaining({ id: variantId, sku: "SHIRT-L-RED", stockStatus: "Low Stock" }),
    ]);
  });

  it("queries reviews filtered to APPROVED status", async () => {
    prisma.product.findUnique.mockResolvedValue({
      id: PRODUCT_ID,
      sku: "SKU-1",
      name: "Gadget",
      description: null,
      price: 15,
      minStock: 0,
      category: null,
      images: [],
      reviews: [],
      variants: [],
    });

    await request(app).get(`/api/public/products/${PRODUCT_ID}`);

    expect(prisma.product.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        include: expect.objectContaining({
          reviews: { where: { status: ReviewStatus.APPROVED }, orderBy: { createdAt: "desc" } },
        }),
      })
    );
  });
});

describe("POST /api/public/products/:id/reviews", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prisma.product.findUnique.mockResolvedValue({ id: PRODUCT_ID });
    prisma.review.create.mockImplementation(({ data }: { data: Record<string, unknown> }) =>
      Promise.resolve({ id: "review-1", ...data })
    );
  });

  it("creates a review with status PENDING", async () => {
    const res = await request(app)
      .post(`/api/public/products/${PRODUCT_ID}/reviews`)
      .send({ customerName: "Jane", rating: 5, comment: "Great!" });

    expect(res.status).toBe(201);
    expect(res.body.status).toBe(ReviewStatus.PENDING);
    expect(prisma.review.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ productId: PRODUCT_ID, status: ReviewStatus.PENDING }),
    });
  });

  it("ignores a client-supplied status and forces PENDING", async () => {
    const res = await request(app)
      .post(`/api/public/products/${PRODUCT_ID}/reviews`)
      .send({ customerName: "Jane", rating: 5, status: ReviewStatus.APPROVED });

    expect(res.status).toBe(201);
    expect(res.body.status).toBe(ReviewStatus.PENDING);
  });
});
