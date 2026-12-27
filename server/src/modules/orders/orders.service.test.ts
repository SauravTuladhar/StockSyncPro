import { beforeEach, describe, expect, it, vi } from "vitest";
import { MovementType, OrderStatus, PaymentStatus } from "@prisma/client";
import { cancelAndRestock } from "./orders.service";

// orders.service.ts talks to Prisma only through the `prisma` singleton exported by
// ../../lib/prisma, so mocking that module (instead of @prisma/client itself) is enough
// to keep these tests from ever touching the real Supabase database, while still letting
// us import the real enum values above (plain generated constants, no DB connection).
// vi.mock() is hoisted above these imports by vitest, so its factory can't close over plain
// top-level consts declared below it - vi.hoisted() defines them in that same hoisted scope.
const { tx, prisma } = vi.hoisted(() => {
  const tx = {
    stock: { updateMany: vi.fn(), findFirst: vi.fn(), create: vi.fn() },
    stockMovement: { create: vi.fn() },
    coupon: { updateMany: vi.fn() },
    order: { update: vi.fn() },
  };
  const prisma = {
    order: { findUnique: vi.fn(), update: vi.fn() },
    $transaction: vi.fn(async (callback: (tx: unknown) => unknown) => callback(tx)),
  };
  return { tx, prisma };
});

vi.mock("../../lib/prisma", () => ({ prisma }));

describe("cancelAndRestock", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prisma.$transaction.mockImplementation(async (callback: (tx: unknown) => unknown) => callback(tx));
  });

  it("throws a not-found error when the order does not exist", async () => {
    prisma.order.findUnique.mockResolvedValue(null);

    await expect(cancelAndRestock("missing-order", "test")).rejects.toMatchObject({
      status: 404,
      message: "Order not found",
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("is a no-op and returns the order unchanged if it is already settled", async () => {
    const settledOrder = { id: "order-1", status: OrderStatus.FULFILLED, items: [] };
    prisma.order.findUnique.mockResolvedValue(settledOrder);

    const result = await cancelAndRestock("order-1", "test");

    expect(result).toBe(settledOrder);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("restocks every item, logs a RETURN movement per item, and cancels the order", async () => {
    const order = {
      id: "order-1",
      status: OrderStatus.PENDING,
      locationId: "loc-1",
      items: [
        { productId: "prod-existing", variantId: null, quantity: 3 },
        { productId: "prod-new", variantId: null, quantity: 2 },
      ],
    };
    prisma.order.findUnique.mockResolvedValue(order);

    // prod-existing already has a stock row (the atomic increment matches it); prod-new has
    // none yet, exercising incrementStock's create branch.
    tx.stock.updateMany.mockImplementation(({ where }: { where: { productId: string } }) =>
      Promise.resolve({ count: where.productId === "prod-existing" ? 1 : 0 })
    );
    tx.stock.findFirst.mockResolvedValue({ id: "stock-existing", quantity: 13 });
    tx.stock.create.mockResolvedValue({ id: "stock-new", quantity: 2 });
    const cancelledOrder = { ...order, status: OrderStatus.CANCELLED };
    tx.order.update.mockResolvedValue(cancelledOrder);

    const result = await cancelAndRestock("order-1", "Cancelled online order ORD-1", "user-1");

    expect(tx.stock.updateMany).toHaveBeenCalledWith({
      where: { productId: "prod-existing", variantId: null, locationId: "loc-1" },
      data: { quantity: { increment: 3 } },
    });
    expect(tx.stock.updateMany).toHaveBeenCalledWith({
      where: { productId: "prod-new", variantId: null, locationId: "loc-1" },
      data: { quantity: { increment: 2 } },
    });
    // Only prod-new (whose updateMany matched zero rows) falls through to create a new row.
    expect(tx.stock.create).toHaveBeenCalledWith({
      data: { productId: "prod-new", variantId: null, locationId: "loc-1", quantity: 2 },
    });
    expect(tx.stock.create).toHaveBeenCalledTimes(1);

    expect(tx.stockMovement.create).toHaveBeenCalledWith({
      data: {
        productId: "prod-existing",
        variantId: null,
        locationId: "loc-1",
        type: MovementType.RETURN,
        quantity: 3,
        reason: "Cancelled online order ORD-1",
        createdById: "user-1",
      },
    });
    expect(tx.stockMovement.create).toHaveBeenCalledTimes(2);

    expect(tx.order.update).toHaveBeenCalledWith({
      where: { id: "order-1" },
      data: { status: OrderStatus.CANCELLED },
    });
    expect(result).toBe(cancelledOrder);
  });

  it("also sets the payment status when one is supplied (e.g. a failed eSewa verification)", async () => {
    const order = { id: "order-2", status: OrderStatus.PENDING, locationId: "loc-1", items: [] };
    prisma.order.findUnique.mockResolvedValue(order);

    await cancelAndRestock("order-2", "eSewa payment verification mismatch", undefined, PaymentStatus.FAILED);

    expect(tx.order.update).toHaveBeenCalledWith({
      where: { id: "order-2" },
      data: { status: OrderStatus.CANCELLED, paymentStatus: PaymentStatus.FAILED },
    });
  });

  it("omits paymentStatus entirely (rather than writing it as undefined) when none is supplied", async () => {
    const order = { id: "order-3", status: OrderStatus.PENDING, locationId: "loc-1", items: [] };
    prisma.order.findUnique.mockResolvedValue(order);

    await cancelAndRestock("order-3", "Cancelled by admin");

    const data = tx.order.update.mock.calls[0][0].data;
    expect(data).not.toHaveProperty("paymentStatus");
  });

  it("releases the coupon's usage count when a coupon-discounted order is cancelled", async () => {
    const order = { id: "order-4", status: OrderStatus.PENDING, locationId: "loc-1", couponId: "coupon-1", items: [] };
    prisma.order.findUnique.mockResolvedValue(order);

    await cancelAndRestock("order-4", "Cancelled by admin");

    expect(tx.coupon.updateMany).toHaveBeenCalledWith({
      where: { id: "coupon-1", usedCount: { gt: 0 } },
      data: { usedCount: { decrement: 1 } },
    });
  });

  it("does not touch Coupon at all for an order with no coupon", async () => {
    const order = { id: "order-5", status: OrderStatus.PENDING, locationId: "loc-1", couponId: null, items: [] };
    prisma.order.findUnique.mockResolvedValue(order);

    await cancelAndRestock("order-5", "Cancelled by admin");

    expect(tx.coupon.updateMany).not.toHaveBeenCalled();
  });
});
