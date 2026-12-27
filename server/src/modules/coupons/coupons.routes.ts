import { Router } from "express";
import { z } from "zod";
import { CouponType, Role } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { validateBody } from "../../utils/validate";
import { requireAuth, requireRole } from "../../middleware/auth";
import { badRequest, notFound } from "../../utils/errors";

export const couponsRouter = Router();
couponsRouter.use(requireAuth, requireRole(Role.ADMIN, Role.MANAGER));

// Coupon.code is case-sensitive-unique at the DB level (flagged, accepted in the Phase A
// schema review) - the app is the enforcement point for normalizing to uppercase on every
// write and lookup, so "save10" and "SAVE10" are always treated as the same code.
const normalizeCode = (code: string) => code.trim().toUpperCase();

const baseSchema = z.object({
  code: z.string().min(3).max(30),
  type: z.nativeEnum(CouponType),
  value: z.number().positive(),
  minOrderTotal: z.number().nonnegative().optional(),
  maxUses: z.number().int().positive().optional(),
  expiresAt: z.coerce.date().optional(),
  isActive: z.boolean().optional(),
});

const createSchema = baseSchema.refine((d) => d.type !== CouponType.PERCENT || d.value <= 100, {
  message: "value must be at most 100 for a PERCENT coupon",
  path: ["value"],
});

const updateSchema = baseSchema.partial();

couponsRouter.get("/", async (_req, res, next) => {
  try {
    const coupons = await prisma.coupon.findMany({ orderBy: { createdAt: "desc" } });
    res.json(coupons);
  } catch (err) {
    next(err);
  }
});

couponsRouter.post("/", validateBody(createSchema), async (req, res, next) => {
  try {
    const code = normalizeCode(req.body.code);
    const existing = await prisma.coupon.findUnique({ where: { code } });
    if (existing) return next(badRequest("A coupon with this code already exists"));

    const coupon = await prisma.coupon.create({ data: { ...req.body, code } });
    res.status(201).json(coupon);
  } catch (err) {
    next(err);
  }
});

couponsRouter.put("/:id", validateBody(updateSchema), async (req, res, next) => {
  try {
    const existing = await prisma.coupon.findUnique({ where: { id: req.params.id } });
    if (!existing) return next(notFound("Coupon"));

    const data = { ...req.body };
    if (data.code) {
      data.code = normalizeCode(data.code);
      const codeOwner = await prisma.coupon.findUnique({ where: { code: data.code } });
      if (codeOwner && codeOwner.id !== req.params.id) return next(badRequest("A coupon with this code already exists"));
    }
    if (data.type === CouponType.PERCENT && (data.value ?? Number(existing.value)) > 100) {
      return next(badRequest("value must be at most 100 for a PERCENT coupon"));
    }

    const coupon = await prisma.coupon.update({ where: { id: req.params.id }, data });
    res.json(coupon);
  } catch (err) {
    next(err);
  }
});

couponsRouter.delete("/:id", async (req, res, next) => {
  try {
    const existing = await prisma.coupon.findUnique({ where: { id: req.params.id } });
    if (!existing) return next(notFound("Coupon"));
    await prisma.coupon.delete({ where: { id: req.params.id } });
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});
