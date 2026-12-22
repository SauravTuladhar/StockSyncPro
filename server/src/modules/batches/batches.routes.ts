import { Router } from "express";
import { z } from "zod";
import { Role } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { validateBody } from "../../utils/validate";
import { requireAuth, requireRole } from "../../middleware/auth";

export const batchesRouter = Router();
batchesRouter.use(requireAuth);

const createSchema = z.object({
  productId: z.string().uuid(),
  locationId: z.string().uuid(),
  lotNumber: z.string().min(1),
  expiryDate: z.string().datetime().optional(),
  quantity: z.number().int().nonnegative(),
});

batchesRouter.get("/", async (req, res, next) => {
  try {
    const { productId, locationId, expiringWithinDays } = req.query as {
      productId?: string;
      locationId?: string;
      expiringWithinDays?: string;
    };

    const batches = await prisma.batch.findMany({
      where: {
        ...(productId ? { productId } : {}),
        ...(locationId ? { locationId } : {}),
        ...(expiringWithinDays
          ? { expiryDate: { lte: new Date(Date.now() + Number(expiringWithinDays) * 86400000) } }
          : {}),
      },
      include: { product: true, location: true },
      orderBy: { expiryDate: "asc" },
    });
    res.json(batches);
  } catch (err) {
    next(err);
  }
});

batchesRouter.post("/", requireRole(Role.ADMIN, Role.MANAGER), validateBody(createSchema), async (req, res, next) => {
  try {
    const batch = await prisma.batch.create({ data: req.body });
    res.status(201).json(batch);
  } catch (err) {
    next(err);
  }
});
