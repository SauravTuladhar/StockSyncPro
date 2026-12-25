import { beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { OrderPaymentMethod } from "@prisma/client";
import { app } from "../../app";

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
    order: { create: vi.fn() },
  };
  const prisma = {
    location: { findFirst: vi.fn() },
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
});
