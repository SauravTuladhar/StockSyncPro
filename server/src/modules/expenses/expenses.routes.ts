import { Router } from "express";
import { z } from "zod";
import { Role } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { validateBody } from "../../utils/validate";
import { requireAuth, requireRole } from "../../middleware/auth";
import { notFound } from "../../utils/errors";

export const expensesRouter = Router();
expensesRouter.use(requireAuth, requireRole(Role.ADMIN, Role.MANAGER));

const categorySchema = z.object({ name: z.string().min(1) });

expensesRouter.get("/categories", async (_req, res, next) => {
  try {
    res.json(await prisma.expenseCategory.findMany({ orderBy: { name: "asc" } }));
  } catch (err) {
    next(err);
  }
});

expensesRouter.post("/categories", validateBody(categorySchema), async (req, res, next) => {
  try {
    res.status(201).json(await prisma.expenseCategory.create({ data: req.body }));
  } catch (err) {
    next(err);
  }
});

const expenseSchema = z.object({
  categoryId: z.string().uuid(),
  description: z.string().min(1),
  amount: z.number().positive(),
  date: z.string().datetime().optional(),
});

expensesRouter.get("/", async (req, res, next) => {
  try {
    const { from, to, categoryId } = req.query as { from?: string; to?: string; categoryId?: string };
    const expenses = await prisma.expense.findMany({
      where: {
        ...(categoryId ? { categoryId } : {}),
        ...(from || to ? { date: { ...(from ? { gte: new Date(from) } : {}), ...(to ? { lte: new Date(to) } : {}) } } : {}),
      },
      include: { category: true },
      orderBy: { date: "desc" },
    });
    res.json(expenses);
  } catch (err) {
    next(err);
  }
});

expensesRouter.post("/", validateBody(expenseSchema), async (req, res, next) => {
  try {
    const expense = await prisma.expense.create({ data: { ...req.body, createdById: req.user!.id } });
    res.status(201).json(expense);
  } catch (err) {
    next(err);
  }
});

expensesRouter.put("/:id", validateBody(expenseSchema.partial()), async (req, res, next) => {
  try {
    const existing = await prisma.expense.findUnique({ where: { id: req.params.id } });
    if (!existing) return next(notFound("Expense"));
    const expense = await prisma.expense.update({ where: { id: req.params.id }, data: req.body });
    res.json(expense);
  } catch (err) {
    next(err);
  }
});

expensesRouter.delete("/:id", async (req, res, next) => {
  try {
    const existing = await prisma.expense.findUnique({ where: { id: req.params.id } });
    if (!existing) return next(notFound("Expense"));
    await prisma.expense.delete({ where: { id: req.params.id } });
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});
