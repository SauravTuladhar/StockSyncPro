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
    productVariant: { findMany: vi.fn(), findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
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

describe("product variants", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("POST /api/products/:id/variants", () => {
    it("creates a variant, trimming its barcode the same way the product barcode is", async () => {
      prisma.product.findUnique.mockResolvedValue({ id: "product-1" });
      prisma.productVariant.create.mockImplementation(({ data }: { data: Record<string, unknown> }) =>
        Promise.resolve({ id: "variant-1", ...data })
      );

      const res = await request(app)
        .post("/api/products/product-1/variants")
        .send({ sku: "TSHIRT-RED-L", barcode: "  012345678905  ", size: "L", color: "Red" });

      expect(res.status).toBe(201);
      expect(res.body.barcode).toBe("012345678905");
      expect(prisma.productVariant.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ productId: "product-1", sku: "TSHIRT-RED-L" }) })
      );
    });

    it("404s for a product that doesn't exist", async () => {
      prisma.product.findUnique.mockResolvedValue(null);

      const res = await request(app).post("/api/products/missing/variants").send({ sku: "SKU-V1" });

      expect(res.status).toBe(404);
      expect(prisma.productVariant.create).not.toHaveBeenCalled();
    });
  });

  describe("PUT /api/products/:id/variants/:variantId", () => {
    it("404s when the variant doesn't belong to the given product", async () => {
      prisma.productVariant.findUnique.mockResolvedValue({ id: "variant-1", productId: "other-product" });

      const res = await request(app).put("/api/products/product-1/variants/variant-1").send({ isActive: false });

      expect(res.status).toBe(404);
      expect(prisma.productVariant.update).not.toHaveBeenCalled();
    });

    it("deactivates a variant", async () => {
      prisma.productVariant.findUnique.mockResolvedValue({ id: "variant-1", productId: "product-1" });
      prisma.productVariant.update.mockResolvedValue({ id: "variant-1", isActive: false });

      const res = await request(app).put("/api/products/product-1/variants/variant-1").send({ isActive: false });

      expect(res.status).toBe(200);
      expect(prisma.productVariant.update).toHaveBeenCalledWith({ where: { id: "variant-1" }, data: { isActive: false } });
    });
  });
});
