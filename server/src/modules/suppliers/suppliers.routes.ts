import { Router } from "express";
import { z } from "zod";
import { Role } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { validateBody } from "../../utils/validate";
import { requireAuth, requireRole } from "../../middleware/auth";
import { notFound } from "../../utils/errors";

export const suppliersRouter = Router();
suppliersRouter.use(requireAuth);

const writeSchema = z.object({
  name: z.string().min(1),
  contactName: z.string().optional(),
  email: z.string().email().optional(),
  phone: z.string().optional(),
  leadTimeDays: z.number().int().nonnegative().optional(),
  notes: z.string().optional(),
});

suppliersRouter.get("/", async (_req, res, next) => {
  try {
    const suppliers = await prisma.supplier.findMany({ orderBy: { name: "asc" } });
    res.json(suppliers);
  } catch (err) {
    next(err);
  }
});

suppliersRouter.post("/", requireRole(Role.ADMIN, Role.MANAGER), validateBody(writeSchema), async (req, res, next) => {
  try {
    const supplier = await prisma.supplier.create({ data: req.body });
    res.status(201).json(supplier);
  } catch (err) {
    next(err);
  }
});

suppliersRouter.put("/:id", requireRole(Role.ADMIN, Role.MANAGER), validateBody(writeSchema.partial()), async (req, res, next) => {
  try {
    const existing = await prisma.supplier.findUnique({ where: { id: req.params.id } });
    if (!existing) return next(notFound("Supplier"));
    const supplier = await prisma.supplier.update({ where: { id: req.params.id }, data: req.body });
    res.json(supplier);
  } catch (err) {
    next(err);
  }
});

suppliersRouter.delete("/:id", requireRole(Role.ADMIN, Role.MANAGER), async (req, res, next) => {
  try {
    const existing = await prisma.supplier.findUnique({ where: { id: req.params.id } });
    if (!existing) return next(notFound("Supplier"));
    await prisma.supplier.delete({ where: { id: req.params.id } });
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});
