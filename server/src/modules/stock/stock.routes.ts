import { Router } from "express";
import { z } from "zod";
import { MovementType, Role } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { validateBody } from "../../utils/validate";
import { requireAuth, requireRole } from "../../middleware/auth";
import { badRequest } from "../../utils/errors";

export const stockRouter = Router();
stockRouter.use(requireAuth);

stockRouter.get("/", async (req, res, next) => {
  try {
    const { locationId, lowStock } = req.query as { locationId?: string; lowStock?: string };

    const stock = await prisma.stock.findMany({
      where: locationId ? { locationId } : undefined,
      include: { product: true, location: true },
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
  locationId: z.string().uuid(),
  type: z.nativeEnum(MovementType),
  quantity: z.number().int(),
  reason: z.string().optional(),
});

stockRouter.post("/adjust", requireRole(Role.ADMIN, Role.MANAGER), validateBody(adjustSchema), async (req, res, next) => {
  try {
    const { productId, locationId, type, quantity, reason } = req.body;

    const result = await prisma.$transaction(async (tx) => {
      const existing = await tx.stock.findUnique({ where: { productId_locationId: { productId, locationId } } });
      const newQuantity = (existing?.quantity ?? 0) + quantity;
      if (newQuantity < 0) throw badRequest("Resulting stock quantity cannot be negative");

      const stock = await tx.stock.upsert({
        where: { productId_locationId: { productId, locationId } },
        update: { quantity: newQuantity },
        create: { productId, locationId, quantity: newQuantity },
      });

      const movement = await tx.stockMovement.create({
        data: { productId, locationId, type, quantity, reason, createdById: req.user!.id },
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
