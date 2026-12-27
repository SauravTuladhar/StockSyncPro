import { MovementType, OrderStatus, PaymentStatus } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { notFound } from "../../utils/errors";

/**
 * Cancels a PENDING order and restocks its items, in one transaction.
 * Shared by the admin "Cancel" action and the eSewa failure/verification-failed callback,
 * so both paths restock identically and can't drift apart.
 */
export const cancelAndRestock = async (orderId: string, reason: string, userId?: string, paymentStatus?: PaymentStatus) => {
  const order = await prisma.order.findUnique({ where: { id: orderId }, include: { items: true } });
  if (!order) throw notFound("Order");
  if (order.status !== OrderStatus.PENDING) return order; // already settled, nothing to undo

  return prisma.$transaction(async (tx) => {
    for (const item of order.items) {
      const stock = await tx.stock.findUnique({
        where: { productId_locationId: { productId: item.productId, locationId: order.locationId } },
      });
      await tx.stock.upsert({
        where: { productId_locationId: { productId: item.productId, locationId: order.locationId } },
        update: { quantity: (stock?.quantity ?? 0) + item.quantity },
        create: { productId: item.productId, locationId: order.locationId, quantity: item.quantity },
      });
      await tx.stockMovement.create({
        data: {
          productId: item.productId,
          locationId: order.locationId,
          type: MovementType.RETURN,
          quantity: item.quantity,
          reason,
          createdById: userId,
        },
      });
    }

    // A cancelled order never happened, so a coupon it used shouldn't still count against
    // that coupon's usage limit - otherwise a maxUses coupon could be exhausted by orders
    // that were placed and then immediately cancelled/failed. Guarded at >0 so a double
    // cancellation (or any race) can't push usedCount negative.
    if (order.couponId) {
      await tx.coupon.updateMany({
        where: { id: order.couponId, usedCount: { gt: 0 } },
        data: { usedCount: { decrement: 1 } },
      });
    }

    return tx.order.update({
      where: { id: order.id },
      data: { status: OrderStatus.CANCELLED, ...(paymentStatus ? { paymentStatus } : {}) },
    });
  });
};
