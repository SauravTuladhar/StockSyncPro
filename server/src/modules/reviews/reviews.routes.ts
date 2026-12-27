import { Router } from "express";
import { z } from "zod";
import { Role, ReviewStatus } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { validateBody } from "../../utils/validate";
import { requireAuth, requireRole } from "../../middleware/auth";
import { notFound } from "../../utils/errors";

export const reviewsRouter = Router();
reviewsRouter.use(requireAuth, requireRole(Role.ADMIN, Role.MANAGER));

reviewsRouter.get("/", async (req, res, next) => {
  try {
    const { status } = req.query as { status?: string };
    const reviews = await prisma.review.findMany({
      where: status ? { status: status as ReviewStatus } : undefined,
      include: { product: { select: { id: true, name: true, sku: true } } },
      orderBy: { createdAt: "desc" },
    });
    res.json(reviews);
  } catch (err) {
    next(err);
  }
});

const statusSchema = z.object({ status: z.nativeEnum(ReviewStatus) });

reviewsRouter.put("/:id/status", validateBody(statusSchema), async (req, res, next) => {
  try {
    const existing = await prisma.review.findUnique({ where: { id: req.params.id } });
    if (!existing) return next(notFound("Review"));

    const review = await prisma.review.update({
      where: { id: req.params.id },
      data: { status: req.body.status, reviewedById: req.user!.id, reviewedAt: new Date() },
    });
    res.json(review);
  } catch (err) {
    next(err);
  }
});

reviewsRouter.delete("/:id", async (req, res, next) => {
  try {
    const existing = await prisma.review.findUnique({ where: { id: req.params.id } });
    if (!existing) return next(notFound("Review"));
    await prisma.review.delete({ where: { id: req.params.id } });
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});
