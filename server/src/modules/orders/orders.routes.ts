import { Router } from "express";
import { z } from "zod";
import { OrderStatus, PaymentStatus, Role } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { validateBody } from "../../utils/validate";
import { requireAuth, requireRole } from "../../middleware/auth";
import { badRequest, notFound } from "../../utils/errors";
import { cancelAndRestock } from "./orders.service";

export const ordersRouter = Router();
ordersRouter.use(requireAuth, requireRole(Role.ADMIN, Role.MANAGER));

const withDetail = { items: { include: { product: true } }, location: true } as const;

ordersRouter.get("/", async (req, res, next) => {
  try {
    const { status } = req.query as { status?: OrderStatus };
    const orders = await prisma.order.findMany({
      where: status ? { status } : undefined,
      include: withDetail,
      orderBy: { createdAt: "desc" },
      take: 200,
    });
    res.json(orders);
  } catch (err) {
    next(err);
  }
});

ordersRouter.get("/:id", async (req, res, next) => {
  try {
    const order = await prisma.order.findUnique({ where: { id: req.params.id }, include: withDetail });
    if (!order) return next(notFound("Order"));
    res.json(order);
  } catch (err) {
    next(err);
  }
});

const statusSchema = z.object({ status: z.nativeEnum(OrderStatus) });

ordersRouter.put("/:id/status", validateBody(statusSchema), async (req, res, next) => {
  try {
    const order = await prisma.order.findUnique({ where: { id: req.params.id } });
    if (!order) return next(notFound("Order"));

    const { status } = req.body;
    if (order.status !== OrderStatus.PENDING) {
      return next(badRequest(`Order is already ${order.status.toLowerCase()}`));
    }

    if (status === OrderStatus.CANCELLED) {
      await cancelAndRestock(order.id, `Cancelled online order ${order.orderNumber}`, req.user!.id);
    } else if (status === OrderStatus.FULFILLED) {
      // Cash/bank payment is collected at fulfillment time for these methods.
      await prisma.order.update({
        where: { id: order.id },
        data: { status: OrderStatus.FULFILLED, paymentStatus: PaymentStatus.PAID },
      });
    } else {
      await prisma.order.update({ where: { id: order.id }, data: { status } });
    }

    const updated = await prisma.order.findUnique({ where: { id: order.id }, include: withDetail });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

const paymentStatusSchema = z.object({ paymentStatus: z.nativeEnum(PaymentStatus) });

ordersRouter.put("/:id/payment-status", validateBody(paymentStatusSchema), async (req, res, next) => {
  try {
    const order = await prisma.order.findUnique({ where: { id: req.params.id } });
    if (!order) return next(notFound("Order"));
    if (order.status !== OrderStatus.PENDING) {
      return next(badRequest(`Order is already ${order.status.toLowerCase()}, payment status can no longer be changed here`));
    }

    const updated = await prisma.order.update({
      where: { id: order.id },
      data: { paymentStatus: req.body.paymentStatus },
      include: withDetail,
    });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});
