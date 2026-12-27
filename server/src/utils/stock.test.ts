import { describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";
import { computeStockStatus, findStockRow, generateOrderNumber, generateTransactionUuid, incrementStock } from "./stock";

const fakeTx = () => ({
  stock: { findFirst: vi.fn(), updateMany: vi.fn(), create: vi.fn() },
});

describe("computeStockStatus", () => {
  it("is 'Out of Stock' when quantity is zero", () => {
    expect(computeStockStatus(0, 5)).toBe("Out of Stock");
  });

  it("is 'Out of Stock' when quantity is negative (over-sold/drifted stock)", () => {
    expect(computeStockStatus(-3, 5)).toBe("Out of Stock");
  });

  it("is 'Low Stock' when quantity is below the reorder point", () => {
    expect(computeStockStatus(2, 5)).toBe("Low Stock");
  });

  it("is 'Low Stock' when quantity exactly equals the reorder point (boundary is inclusive)", () => {
    expect(computeStockStatus(5, 5)).toBe("Low Stock");
  });

  it("is 'In Stock' once quantity exceeds the reorder point", () => {
    expect(computeStockStatus(6, 5)).toBe("In Stock");
  });

  it("treats a zero minStock as 'no reorder point': only quantity <= 0 counts as out of stock", () => {
    expect(computeStockStatus(0, 0)).toBe("Out of Stock");
    expect(computeStockStatus(1, 0)).toBe("In Stock");
  });
});

describe("generateOrderNumber", () => {
  it("produces an ORD-prefixed, uppercase alphanumeric identifier", () => {
    const orderNumber = generateOrderNumber();
    expect(orderNumber).toMatch(/^ORD-[0-9A-Z]+-[0-9A-Z]{4}$/);
  });

  it("generates distinct values across calls", () => {
    const numbers = new Set(Array.from({ length: 20 }, () => generateOrderNumber()));
    expect(numbers.size).toBe(20);
  });
});

describe("findStockRow", () => {
  it("normalizes a missing variantId to null so the lookup matches a variant-less row", async () => {
    const tx = fakeTx();
    tx.stock.findFirst.mockResolvedValue({ id: "stock-1" });

    await findStockRow(tx as any, { productId: "p1", locationId: "l1" });

    expect(tx.stock.findFirst).toHaveBeenCalledWith({ where: { productId: "p1", variantId: null, locationId: "l1" } });
  });
});

describe("incrementStock", () => {
  it("increments an existing row via the atomic updateMany guard, without creating a new one", async () => {
    const tx = fakeTx();
    tx.stock.updateMany.mockResolvedValue({ count: 1 });
    tx.stock.findFirst.mockResolvedValue({ id: "stock-1", quantity: 15 });

    const result = await incrementStock(tx as any, { productId: "p1", locationId: "l1" }, 5);

    expect(tx.stock.updateMany).toHaveBeenCalledWith({
      where: { productId: "p1", variantId: null, locationId: "l1" },
      data: { quantity: { increment: 5 } },
    });
    expect(tx.stock.create).not.toHaveBeenCalled();
    expect(result).toEqual({ id: "stock-1", quantity: 15 });
  });

  it("creates a new row when no row matched the atomic update", async () => {
    const tx = fakeTx();
    tx.stock.updateMany.mockResolvedValue({ count: 0 });
    tx.stock.create.mockResolvedValue({ id: "stock-2", quantity: 5 });

    await incrementStock(tx as any, { productId: "p1", variantId: "v1", locationId: "l1" }, 5);

    expect(tx.stock.create).toHaveBeenCalledWith({
      data: { productId: "p1", variantId: "v1", locationId: "l1", quantity: 5 },
    });
  });

  it("retries as an increment when a concurrent create wins the race (P2002)", async () => {
    const tx = fakeTx();
    tx.stock.updateMany.mockResolvedValueOnce({ count: 0 }).mockResolvedValueOnce({ count: 1 });
    tx.stock.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError("Unique constraint failed", { code: "P2002", clientVersion: "5.22.0" })
    );
    tx.stock.findFirst.mockResolvedValue({ id: "stock-3", quantity: 5 });

    const result = await incrementStock(tx as any, { productId: "p1", locationId: "l1" }, 5);

    expect(tx.stock.updateMany).toHaveBeenCalledTimes(2);
    expect(result).toEqual({ id: "stock-3", quantity: 5 });
  });

  it("re-throws a non-P2002 error from create", async () => {
    const tx = fakeTx();
    tx.stock.updateMany.mockResolvedValue({ count: 0 });
    tx.stock.create.mockRejectedValue(new Error("connection lost"));

    await expect(incrementStock(tx as any, { productId: "p1", locationId: "l1" }, 5)).rejects.toThrow("connection lost");
  });
});

describe("generateTransactionUuid", () => {
  it("produces a TXN-prefixed, uppercase alphanumeric identifier", () => {
    const uuid = generateTransactionUuid();
    expect(uuid).toMatch(/^TXN-[0-9A-Z]+-[0-9A-Z]{6}$/);
  });

  it("contains only alphanumerics and hyphens, since eSewa rejects transaction_uuid values with other characters", () => {
    const uuid = generateTransactionUuid();
    expect(uuid).toMatch(/^[A-Z0-9-]+$/);
  });

  it("generates distinct values across calls", () => {
    const uuids = new Set(Array.from({ length: 20 }, () => generateTransactionUuid()));
    expect(uuids.size).toBe(20);
  });
});
