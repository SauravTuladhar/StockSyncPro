import { beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { CouponType, Role } from "@prisma/client";
import { app } from "../../app";

const { prisma } = vi.hoisted(() => ({
  prisma: {
    coupon: { findMany: vi.fn(), findUnique: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn() },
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

describe("coupons routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("POST /api/coupons", () => {
    it("normalizes the code to uppercase on create", async () => {
      prisma.coupon.findUnique.mockResolvedValue(null);
      prisma.coupon.create.mockImplementation(({ data }: { data: Record<string, unknown> }) =>
        Promise.resolve({ id: "coupon-1", ...data })
      );

      const res = await request(app)
        .post("/api/coupons")
        .send({ code: "save10", type: CouponType.PERCENT, value: 10 });

      expect(res.status).toBe(201);
      expect(res.body.code).toBe("SAVE10");
    });

    it("rejects a duplicate code (case-insensitively)", async () => {
      prisma.coupon.findUnique.mockResolvedValue({ id: "existing", code: "SAVE10" });

      const res = await request(app)
        .post("/api/coupons")
        .send({ code: "save10", type: CouponType.PERCENT, value: 10 });

      expect(res.status).toBe(400);
      expect(prisma.coupon.create).not.toHaveBeenCalled();
    });

    it("rejects a PERCENT coupon with value over 100", async () => {
      const res = await request(app)
        .post("/api/coupons")
        .send({ code: "HUGE", type: CouponType.PERCENT, value: 150 });

      expect(res.status).toBe(400);
      expect(prisma.coupon.create).not.toHaveBeenCalled();
    });

    it("allows a FLAT coupon with a value over 100", async () => {
      prisma.coupon.findUnique.mockResolvedValue(null);
      prisma.coupon.create.mockImplementation(({ data }: { data: Record<string, unknown> }) =>
        Promise.resolve({ id: "coupon-2", ...data })
      );

      const res = await request(app)
        .post("/api/coupons")
        .send({ code: "FLAT200", type: CouponType.FLAT, value: 200 });

      expect(res.status).toBe(201);
    });
  });

  describe("PUT /api/coupons/:id", () => {
    it("404s for a coupon that doesn't exist", async () => {
      prisma.coupon.findUnique.mockResolvedValue(null);

      const res = await request(app).put("/api/coupons/missing").send({ isActive: false });

      expect(res.status).toBe(404);
      expect(prisma.coupon.update).not.toHaveBeenCalled();
    });

    it("deactivates a coupon", async () => {
      prisma.coupon.findUnique.mockResolvedValue({ id: "coupon-1", code: "SAVE10", type: CouponType.PERCENT, value: 10 });
      prisma.coupon.update.mockResolvedValue({ id: "coupon-1", isActive: false });

      const res = await request(app).put("/api/coupons/coupon-1").send({ isActive: false });

      expect(res.status).toBe(200);
      expect(prisma.coupon.update).toHaveBeenCalledWith({ where: { id: "coupon-1" }, data: { isActive: false } });
    });
  });

  describe("DELETE /api/coupons/:id", () => {
    it("404s for a coupon that doesn't exist", async () => {
      prisma.coupon.findUnique.mockResolvedValue(null);

      const res = await request(app).delete("/api/coupons/missing");

      expect(res.status).toBe(404);
      expect(prisma.coupon.delete).not.toHaveBeenCalled();
    });

    it("deletes an existing coupon", async () => {
      prisma.coupon.findUnique.mockResolvedValue({ id: "coupon-1" });

      const res = await request(app).delete("/api/coupons/coupon-1");

      expect(res.status).toBe(204);
      expect(prisma.coupon.delete).toHaveBeenCalledWith({ where: { id: "coupon-1" } });
    });
  });
});
