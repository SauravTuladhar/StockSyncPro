import { beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { Role } from "@prisma/client";
import { app } from "../../app";

// The barcode scanner's decoded text never has surrounding whitespace, but a manually-typed
// barcode (pasted from a vendor sheet) can - these tests guard the trim-on-write normalization
// in products.routes.ts that keeps the two in sync so POS/scanner lookups actually match.
const { prisma } = vi.hoisted(() => ({
  prisma: {
    product: { findMany: vi.fn(), findUnique: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn() },
  },
}));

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

const baseBody = { sku: "SKU-1", name: "Widget", price: 9.99, cost: 4.0 };

describe("POST /api/products", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prisma.product.create.mockImplementation(({ data }: { data: Record<string, unknown> }) =>
      Promise.resolve({ id: "product-1", ...data })
    );
  });

  it("trims surrounding whitespace from a manually-typed barcode", async () => {
    const res = await request(app).post("/api/products").send({ ...baseBody, barcode: "  012345678905  " });

    expect(res.status).toBe(201);
    expect(res.body.barcode).toBe("012345678905");
  });

  it("treats a blank-after-trim barcode as no barcode, not an empty string", async () => {
    const res = await request(app).post("/api/products").send({ ...baseBody, barcode: "   " });

    expect(res.status).toBe(201);
    expect(res.body.barcode).toBeUndefined();
  });

  it("omits barcode entirely when none is sent", async () => {
    const res = await request(app).post("/api/products").send(baseBody);

    expect(res.status).toBe(201);
    expect(prisma.product.create).toHaveBeenCalledWith({ data: expect.not.objectContaining({ barcode: expect.anything() }) });
  });
});

describe("PUT /api/products/:id", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prisma.product.findUnique.mockResolvedValue({ id: "product-1", barcode: "old-code" });
    prisma.product.update.mockImplementation(({ data }: { data: Record<string, unknown> }) =>
      Promise.resolve({ id: "product-1", ...data })
    );
  });

  it("trims a re-scanned/retyped barcode on update", async () => {
    const res = await request(app).put("/api/products/product-1").send({ barcode: " 012345678905 " });

    expect(res.status).toBe(200);
    expect(res.body.barcode).toBe("012345678905");
  });
});
