import { describe, expect, it } from "vitest";
import { computeStockStatus, generateOrderNumber, generateTransactionUuid } from "./stock";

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
