import { Router } from "express";
import { z } from "zod";
import { MovementType, PaymentMethod, Role, SaleStatus } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { validateBody } from "../../utils/validate";
import { requireAuth, requireRole } from "../../middleware/auth";
import { badRequest, notFound } from "../../utils/errors";
import { incrementStock } from "../../utils/stock";
import { assertVariantConsistency } from "../../utils/variants";

export const salesRouter = Router();
salesRouter.use(requireAuth);

const checkoutSchema = z.object({
  locationId: z.string().uuid(),
  customerName: z.string().optional(),
  discount: z.number().nonnegative().default(0),
  tax: z.number().nonnegative().default(0),
  paymentMethod: z.nativeEnum(PaymentMethod),
  items: z
    .array(
      z.object({
        productId: z.string().uuid(),
        variantId: z.string().uuid().optional(),
        quantity: z.number().int().positive(),
      })
    )
    .min(1),
});

salesRouter.get("/", async (req, res, next) => {
  try {
    const { from, to, locationId } = req.query as { from?: string; to?: string; locationId?: string };
    const sales = await prisma.sale.findMany({
      where: {
        ...(locationId ? { locationId } : {}),
        ...(from || to
          ? {
              createdAt: {
                ...(from ? { gte: new Date(from) } : {}),
                ...(to ? { lte: new Date(to) } : {}),
              },
            }
          : {}),
      },
      include: { items: { include: { product: true } }, cashier: true, location: true },
      orderBy: { createdAt: "desc" },
      take: 200,
    });
    res.json(sales);
  } catch (err) {
    next(err);
  }
});

salesRouter.get("/:id", async (req, res, next) => {
  try {
    const sale = await prisma.sale.findUnique({
      where: { id: req.params.id },
      include: { items: { include: { product: true } }, cashier: true, location: true },
    });
    if (!sale) return next(notFound("Sale"));
    res.json(sale);
  } catch (err) {
    next(err);
  }
});

salesRouter.post("/", requireRole(Role.ADMIN, Role.MANAGER, Role.CASHIER), validateBody(checkoutSchema), async (req, res, next) => {
  try {
    const { locationId, customerName, discount, tax, paymentMethod, items } = req.body;

    const sale = await prisma.$transaction(async (tx) => {
      const products = await tx.product.findMany({
        where: { id: { in: items.map((i: { productId: string }) => i.productId) } },
        include: { variants: { where: { isActive: true } } },
      });
      const productMap = new Map(products.map((p) => [p.id, p]));

      let subtotal = 0;
      const lineItems: { productId: string; variantId?: string; quantity: number; unitPrice: number; lineTotal: number }[] = [];

      for (const item of items as { productId: string; variantId?: string; quantity: number }[]) {
        const product = productMap.get(item.productId);
        if (!product) throw notFound(`Product ${item.productId}`);

        assertVariantConsistency(product, product.variants.length > 0, item.variantId);
        const variant = item.variantId ? product.variants.find((v) => v.id === item.variantId) : undefined;
        if (item.variantId && !variant) throw notFound(`Variant ${item.variantId}`);

        // Atomic check-and-decrement: the `quantity: { gte: ... }` guard is evaluated by Postgres
        // as part of the same UPDATE, so concurrent checkouts for the same product/location are
        // serialized on the row and can't both pass a stale read - a plain findUnique-then-update
        // would let two concurrent transactions both see sufficient stock and both decrement,
        // overselling. If the guard fails, updateMany matches zero rows instead of throwing.
        const updated = await tx.stock.updateMany({
          where: { productId: item.productId, variantId: item.variantId ?? null, locationId, quantity: { gte: item.quantity } },
          data: { quantity: { decrement: item.quantity } },
        });
        if (updated.count === 0) {
          throw badRequest(`Insufficient stock for ${product.name} at this location`);
        }
        await tx.stockMovement.create({
          data: {
            productId: item.productId,
            variantId: item.variantId,
            locationId,
            type: MovementType.SALE,
            quantity: -item.quantity,
            reason: "POS sale",
            createdById: req.user!.id,
          },
        });

        const unitPrice = Number(variant?.priceOverride ?? product.price);
        const lineTotal = unitPrice * item.quantity;
        subtotal += lineTotal;
        lineItems.push({ productId: item.productId, variantId: item.variantId, quantity: item.quantity, unitPrice, lineTotal });
      }

      if (discount > subtotal + tax) {
        throw badRequest("Discount cannot exceed subtotal plus tax");
      }
      const total = subtotal - discount + tax;

      return tx.sale.create({
        data: {
          locationId,
          cashierId: req.user!.id,
          customerName,
          subtotal,
          discount,
          tax,
          total,
          paymentMethod,
          items: { create: lineItems },
        },
        include: { items: { include: { product: true } } },
      });
    });

    res.status(201).json(sale);
  } catch (err) {
    next(err);
  }
});

salesRouter.post("/:id/return", requireRole(Role.ADMIN, Role.MANAGER, Role.CASHIER), async (req, res, next) => {
  try {
    const sale = await prisma.sale.findUnique({ where: { id: req.params.id }, include: { items: true } });
    if (!sale) return next(notFound("Sale"));
    if (sale.status === SaleStatus.RETURNED) return next(badRequest("Sale already fully returned"));

    await prisma.$transaction(async (tx) => {
      for (const item of sale.items) {
        await incrementStock(tx, { productId: item.productId, variantId: item.variantId, locationId: sale.locationId }, item.quantity);
        await tx.stockMovement.create({
          data: {
            productId: item.productId,
            variantId: item.variantId,
            locationId: sale.locationId,
            type: MovementType.RETURN,
            quantity: item.quantity,
            reason: `Return of sale ${sale.id}`,
            createdById: req.user!.id,
          },
        });
      }
      await tx.sale.update({ where: { id: sale.id }, data: { status: SaleStatus.RETURNED } });
    });

    res.status(200).json({ ok: true });
  } catch (err) {
    next(err);
  }
});
