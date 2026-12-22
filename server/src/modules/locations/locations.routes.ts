import { Router } from "express";
import { z } from "zod";
import { LocationType, Role } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { validateBody } from "../../utils/validate";
import { requireAuth, requireRole } from "../../middleware/auth";
import { notFound } from "../../utils/errors";

export const locationsRouter = Router();
locationsRouter.use(requireAuth);

const writeSchema = z.object({
  name: z.string().min(1),
  type: z.nativeEnum(LocationType),
});

locationsRouter.get("/", async (_req, res, next) => {
  try {
    const locations = await prisma.location.findMany({ orderBy: { name: "asc" } });
    res.json(locations);
  } catch (err) {
    next(err);
  }
});

locationsRouter.post("/", requireRole(Role.ADMIN, Role.MANAGER), validateBody(writeSchema), async (req, res, next) => {
  try {
    const location = await prisma.location.create({ data: req.body });
    res.status(201).json(location);
  } catch (err) {
    next(err);
  }
});

locationsRouter.put("/:id", requireRole(Role.ADMIN, Role.MANAGER), validateBody(writeSchema.partial()), async (req, res, next) => {
  try {
    const existing = await prisma.location.findUnique({ where: { id: req.params.id } });
    if (!existing) return next(notFound("Location"));
    const location = await prisma.location.update({ where: { id: req.params.id }, data: req.body });
    res.json(location);
  } catch (err) {
    next(err);
  }
});

locationsRouter.delete("/:id", requireRole(Role.ADMIN, Role.MANAGER), async (req, res, next) => {
  try {
    const existing = await prisma.location.findUnique({ where: { id: req.params.id } });
    if (!existing) return next(notFound("Location"));
    await prisma.location.delete({ where: { id: req.params.id } });
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});
