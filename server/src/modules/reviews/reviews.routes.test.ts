import { beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { ReviewStatus, Role } from "@prisma/client";
import { app } from "../../app";

const { prisma } = vi.hoisted(() => ({
  prisma: {
    review: { findMany: vi.fn(), findUnique: vi.fn(), update: vi.fn(), delete: vi.fn() },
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

describe("reviews routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("GET /api/reviews", () => {
    it("lists all reviews when no status filter is given", async () => {
      prisma.review.findMany.mockResolvedValue([]);

      const res = await request(app).get("/api/reviews");

      expect(res.status).toBe(200);
      expect(prisma.review.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: undefined })
      );
    });

    it("filters by status when provided", async () => {
      prisma.review.findMany.mockResolvedValue([]);

      const res = await request(app).get("/api/reviews?status=PENDING");

      expect(res.status).toBe(200);
      expect(prisma.review.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { status: "PENDING" } })
      );
    });
  });

  describe("PUT /api/reviews/:id/status", () => {
    it("404s for a review that doesn't exist", async () => {
      prisma.review.findUnique.mockResolvedValue(null);

      const res = await request(app).put("/api/reviews/missing/status").send({ status: ReviewStatus.APPROVED });

      expect(res.status).toBe(404);
      expect(prisma.review.update).not.toHaveBeenCalled();
    });

    it("approves a review and records the reviewer", async () => {
      prisma.review.findUnique.mockResolvedValue({ id: "review-1", status: ReviewStatus.PENDING });
      prisma.review.update.mockResolvedValue({ id: "review-1", status: ReviewStatus.APPROVED });

      const res = await request(app).put("/api/reviews/review-1/status").send({ status: ReviewStatus.APPROVED });

      expect(res.status).toBe(200);
      expect(prisma.review.update).toHaveBeenCalledWith({
        where: { id: "review-1" },
        data: { status: ReviewStatus.APPROVED, reviewedById: "admin-1", reviewedAt: expect.any(Date) },
      });
    });

    it("rejects an invalid status value", async () => {
      const res = await request(app).put("/api/reviews/review-1/status").send({ status: "NOT_A_STATUS" });

      expect(res.status).toBe(400);
      expect(prisma.review.update).not.toHaveBeenCalled();
    });
  });

  describe("DELETE /api/reviews/:id", () => {
    it("404s for a review that doesn't exist", async () => {
      prisma.review.findUnique.mockResolvedValue(null);

      const res = await request(app).delete("/api/reviews/missing");

      expect(res.status).toBe(404);
      expect(prisma.review.delete).not.toHaveBeenCalled();
    });

    it("deletes an existing review", async () => {
      prisma.review.findUnique.mockResolvedValue({ id: "review-1" });

      const res = await request(app).delete("/api/reviews/review-1");

      expect(res.status).toBe(204);
      expect(prisma.review.delete).toHaveBeenCalledWith({ where: { id: "review-1" } });
    });
  });
});
