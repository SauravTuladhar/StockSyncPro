import { Router } from "express";
import { Role, SaleStatus } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { requireAuth, requireRole } from "../../middleware/auth";

export const reportsRouter = Router();
reportsRouter.use(requireAuth, requireRole(Role.ADMIN, Role.MANAGER));

reportsRouter.get("/profit-loss", async (req, res, next) => {
  try {
    const { from, to } = req.query as { from?: string; to?: string };
    const dateFilter = {
      ...(from ? { gte: new Date(from) } : {}),
      ...(to ? { lte: new Date(to) } : {}),
    };

    const sales = await prisma.sale.findMany({
      where: {
        status: { not: SaleStatus.RETURNED },
        ...(from || to ? { createdAt: dateFilter } : {}),
      },
      include: { items: { include: { product: true } } },
    });

    const revenue = sales.reduce((sum, s) => sum + Number(s.total), 0);
    const costOfGoodsSold = sales.reduce(
      (sum, s) => sum + s.items.reduce((itemSum, i) => itemSum + Number(i.product.cost) * i.quantity, 0),
      0
    );
    const grossProfit = revenue - costOfGoodsSold;

    const expenses = await prisma.expense.findMany({
      where: from || to ? { date: dateFilter } : undefined,
      include: { category: true },
    });
    const totalExpenses = expenses.reduce((sum, e) => sum + Number(e.amount), 0);
    const expensesByCategory: Record<string, number> = {};
    for (const expense of expenses) {
      const key = expense.category.name;
      expensesByCategory[key] = (expensesByCategory[key] ?? 0) + Number(expense.amount);
    }

    const netProfit = grossProfit - totalExpenses;

    res.json({ revenue, costOfGoodsSold, grossProfit, totalExpenses, expensesByCategory, netProfit });
  } catch (err) {
    next(err);
  }
});

reportsRouter.get("/stock-valuation", async (_req, res, next) => {
  try {
    const stock = await prisma.stock.findMany({ include: { product: true, location: true } });

    const byProduct = stock.map((s) => ({
      productId: s.productId,
      productName: s.product.name,
      locationId: s.locationId,
      locationName: s.location.name,
      quantity: s.quantity,
      costValue: s.quantity * Number(s.product.cost),
      retailValue: s.quantity * Number(s.product.price),
    }));

    const totalCostValue = byProduct.reduce((sum, p) => sum + p.costValue, 0);
    const totalRetailValue = byProduct.reduce((sum, p) => sum + p.retailValue, 0);

    res.json({ byProduct, totalCostValue, totalRetailValue });
  } catch (err) {
    next(err);
  }
});
