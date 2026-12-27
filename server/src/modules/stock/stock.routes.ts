import { Router } from "express";
import { z } from "zod";
import { MovementType, Role } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { validateBody } from "../../utils/validate";
import { requireAuth, requireRole } from "../../middleware/auth";
import { badRequest } from "../../utils/errors";
import { findStockRow } from "../../utils/stock";

export const stockRouter = Router();
stockRouter.use(requireAuth);

stockRouter.get("/", async (req, res, next) => {
  try {
    const { locationId, variantId, lowStock } = req.query as { locationId?: string; variantId?: string; lowStock?: string };

    const stock = await prisma.stock.findMany({
      where: { ...(locationId ? { locationId } : {}), ...(variantId ? { variantId } : {}) },
      include: { product: true, location: true, variant: true },
      orderBy: { product: { name: "asc" } },
    });

    const result = lowStock === "true"
      ? stock.filter((s) => s.quantity <= (s.product.minStock ?? 0))
      : stock;

    res.json(result);
  } catch (err) {
    next(err);
  }
});

const adjustSchema = z.object({
  productId: z.string().uuid(),
  variantId: z.string().uuid().optional(),
  locationId: z.string().uuid(),
  type: z.nativeEnum(MovementType),
  quantity: z.number().int(),
  reason: z.string().optional(),
});

stockRouter.post("/adjust", requireRole(Role.ADMIN, Role.MANAGER), validateBody(adjustSchema), async (req, res, next) => {
  try {
    const { productId, variantId, locationId, type, quantity, reason } = req.body;

    const result = await prisma.$transaction(async (tx) => {
      const existing = await findStockRow(tx, { productId, variantId, locationId });
      const newQuantity = (existing?.quantity ?? 0) + quantity;
      if (newQuantity < 0) throw badRequest("Resulting stock quantity cannot be negative");

      const stock = existing
        ? await tx.stock.update({ where: { id: existing.id }, data: { quantity: newQuantity } })
        : await tx.stock.create({ data: { productId, variantId: variantId ?? null, locationId, quantity: newQuantity } });

      const movement = await tx.stockMovement.create({
        data: { productId, variantId, locationId, type, quantity, reason, createdById: req.user!.id },
      });

      return { stock, movement };
    });

    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

stockRouter.get("/movements", async (req, res, next) => {
  try {
    const { productId, locationId } = req.query as { productId?: string; locationId?: string };
    const movements = await prisma.stockMovement.findMany({
      where: { ...(productId ? { productId } : {}), ...(locationId ? { locationId } : {}) },
      include: { product: true, location: true, createdBy: true },
      orderBy: { createdAt: "desc" },
      take: 200,
    });
    res.json(movements);
  } catch (err) {
    next(err);
  }
});
