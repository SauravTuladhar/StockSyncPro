import { beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { MovementType, Role } from "@prisma/client";
import { app } from "../../app";

const { tx, prisma } = vi.hoisted(() => {
  const tx = {
    stock: { findFirst: vi.fn(), create: vi.fn(), update: vi.fn() },
    stockMovement: { create: vi.fn() },
  };
  const prisma = {
    stock: { findMany: vi.fn() },
    stockMovement: { findMany: vi.fn() },
    $transaction: vi.fn(async (callback: (tx: unknown) => unknown) => callback(tx)),
  };
  return { tx, prisma };
});

vi.mock("../../lib/prisma", () => ({ prisma }));

vi.mock("../../middleware/auth", () => ({
  requireAuth: (req: { user?: unknown }, _res: unknown, next: () => void) => {
    req.user = { id: "admin-1", role: Role.ADMIN, email: "admin@test.com" };
    next();
  },
  requireRole:
    () =>
    (_req: unknown, _res: unknown, next: () => void) =>
      next(),
}));

const PRODUCT_ID = "6e400812-b14d-433c-9831-5dfb2107deab";
const VARIANT_ID = "6a820d4b-ca5d-452f-88e4-291f28e88688";
const LOCATION_ID = "21753574-ae32-41dc-9da7-e1311353df02";

describe("GET /api/stock", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prisma.stock.findMany.mockResolvedValue([]);
  });

  it("filters by variantId when provided", async () => {
    await request(app).get(`/api/stock?variantId=${VARIANT_ID}`);

    expect(prisma.stock.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { variantId: VARIANT_ID } })
    );
  });

  it("queries with no where filters when none are given", async () => {
    await request(app).get("/api/stock");

    expect(prisma.stock.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: {} }));
  });
});

describe("POST /api/stock/adjust", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("creates a new row (no variant) when none exists yet", async () => {
    tx.stock.findFirst.mockResolvedValue(null);
    tx.stock.create.mockResolvedValue({ id: "stock-1", productId: PRODUCT_ID, variantId: null, locationId: LOCATION_ID, quantity: 10 });
    tx.stockMovement.create.mockResolvedValue({ id: "mov-1" });

    const res = await request(app)
      .post("/api/stock/adjust")
      .send({ productId: PRODUCT_ID, locationId: LOCATION_ID, type: MovementType.RECEIVE, quantity: 10 });

    expect(res.status).toBe(201);
    expect(tx.stock.create).toHaveBeenCalledWith({
      data: { productId: PRODUCT_ID, variantId: null, locationId: LOCATION_ID, quantity: 10 },
    });
    expect(tx.stockMovement.create).toHaveBeenCalledWith({
      data: { productId: PRODUCT_ID, variantId: undefined, locationId: LOCATION_ID, type: MovementType.RECEIVE, quantity: 10, reason: undefined, createdById: "admin-1" },
    });
  });

  it("updates an existing variant-specific row by its own id", async () => {
    tx.stock.findFirst.mockResolvedValue({ id: "stock-2", quantity: 5 });
    tx.stock.update.mockResolvedValue({ id: "stock-2", quantity: 15 });
    tx.stockMovement.create.mockResolvedValue({ id: "mov-2" });

    const res = await request(app)
      .post("/api/stock/adjust")
      .send({ productId: PRODUCT_ID, variantId: VARIANT_ID, locationId: LOCATION_ID, type: MovementType.RECEIVE, quantity: 10 });

    expect(res.status).toBe(201);
    expect(tx.stock.findFirst).toHaveBeenCalledWith({ where: { productId: PRODUCT_ID, variantId: VARIANT_ID, locationId: LOCATION_ID } });
    expect(tx.stock.update).toHaveBeenCalledWith({ where: { id: "stock-2" }, data: { quantity: 15 } });
    expect(tx.stock.create).not.toHaveBeenCalled();
  });

  it("rejects an adjustment that would push quantity negative", async () => {
    tx.stock.findFirst.mockResolvedValue({ id: "stock-3", quantity: 5 });

    const res = await request(app)
      .post("/api/stock/adjust")
      .send({ productId: PRODUCT_ID, locationId: LOCATION_ID, type: MovementType.ADJUSTMENT, quantity: -10 });

    expect(res.status).toBe(400);
    expect(tx.stock.update).not.toHaveBeenCalled();
    expect(tx.stock.create).not.toHaveBeenCalled();
  });
});
