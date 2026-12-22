import { Router } from "express";
import { OrderStatus, SaleStatus } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { requireAuth } from "../../middleware/auth";

export const dashboardRouter = Router();
dashboardRouter.use(requireAuth);

dashboardRouter.get("/summary", async (_req, res, next) => {
  try {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    const todaysSales = await prisma.sale.findMany({
      where: { createdAt: { gte: startOfDay }, status: { not: SaleStatus.RETURNED } },
      include: { items: true },
    });

    const totalSalesToday = todaysSales.reduce((sum, s) => sum + Number(s.total), 0);

    const paymentBreakdown: Record<string, number> = {};
    for (const sale of todaysSales) {
      paymentBreakdown[sale.paymentMethod] = (paymentBreakdown[sale.paymentMethod] ?? 0) + Number(sale.total);
    }

    const productTotals = new Map<string, number>();
    for (const sale of todaysSales) {
      for (const item of sale.items) {
        productTotals.set(item.productId, (productTotals.get(item.productId) ?? 0) + item.quantity);
      }
    }
    const topProductIds = [...productTotals.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
    const topProducts = await prisma.product.findMany({ where: { id: { in: topProductIds.map(([id]) => id) } } });
    const topProductsWithQty = topProductIds.map(([id, qty]) => ({
      product: topProducts.find((p) => p.id === id),
      quantitySold: qty,
    }));

    const stock = await prisma.stock.findMany({ include: { product: true, location: true } });
    const lowStockAlerts = stock.filter((s) => s.quantity <= (s.product.minStock ?? 0));
    const reorderAlerts = stock.filter((s) => s.quantity <= (s.product.reorderPoint ?? 0));

    const expiringBatches = await prisma.batch.findMany({
      where: { expiryDate: { lte: new Date(Date.now() + 7 * 86400000) } },
      include: { product: true, location: true },
      orderBy: { expiryDate: "asc" },
    });

    const pendingOnlineOrders = await prisma.order.count({ where: { status: OrderStatus.PENDING } });

    res.json({
      totalSalesToday,
      transactionCountToday: todaysSales.length,
      paymentBreakdown,
      topProducts: topProductsWithQty,
      lowStockAlerts,
      reorderAlerts,
      expiringBatches,
      pendingOnlineOrders,
    });
  } catch (err) {
    next(err);
  }
});
