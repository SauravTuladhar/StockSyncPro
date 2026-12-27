import { Router } from "express";
import { z } from "zod";
import { MovementType, OrderPaymentMethod, OrderStatus, PaymentStatus, ReviewStatus } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { validateBody } from "../../utils/validate";
import { badRequest, notFound } from "../../utils/errors";
import { computeStockStatus, generateOrderNumber, generateTransactionUuid } from "../../utils/stock";
import { assertVariantConsistency } from "../../utils/variants";
import { amountsMatch, buildEsewaPayment, checkEsewaStatus, verifyEsewaCallback } from "../payments/esewa";
import { cancelAndRestock } from "../orders/orders.service";
import { attachCustomerIfPresent } from "../../middleware/customerAuth";
import { computeCouponDiscount, validateCouponForOrder } from "../../utils/coupons";
import { sendOrderConfirmationEmail } from "../email/email.service";

export const publicRouter = Router();

publicRouter.get("/categories", async (_req, res, next) => {
  try {
    const categories = await prisma.category.findMany({ orderBy: { name: "asc" } });
    const byParent = new Map<string | null, typeof categories>();
    for (const c of categories) {
      const key = c.parentId ?? null;
      byParent.set(key, [...(byParent.get(key) ?? []), c]);
    }
    const build = (parentId: string | null): unknown[] =>
      (byParent.get(parentId) ?? []).map((c) => ({ id: c.id, name: c.name, children: build(c.id) }));
    res.json(build(null));
  } catch (err) {
    next(err);
  }
});

const withStockStatus = async (productIds: string[]) => {
  const stock = await prisma.stock.findMany({ where: { productId: { in: productIds } } });
  const totals = new Map<string, number>();
  for (const s of stock) totals.set(s.productId, (totals.get(s.productId) ?? 0) + s.quantity);
  return totals;
};

const withVariantStockStatus = async (variantIds: string[]) => {
  if (variantIds.length === 0) return new Map<string, number>();
  const stock = await prisma.stock.findMany({ where: { variantId: { in: variantIds } } });
  const totals = new Map<string, number>();
  for (const s of stock) {
    if (!s.variantId) continue;
    totals.set(s.variantId, (totals.get(s.variantId) ?? 0) + s.quantity);
  }
  return totals;
};

publicRouter.get("/products", async (req, res, next) => {
  try {
    const { categoryId, search, page = "1", pageSize = "20" } = req.query as Record<string, string>;
    const take = Math.min(Number(pageSize) || 20, 100);
    const skip = (Math.max(Number(page) || 1, 1) - 1) * take;

    const where = {
      ...(categoryId ? { categoryId } : {}),
      ...(search
        ? { OR: [{ name: { contains: search, mode: "insensitive" as const } }, { description: { contains: search, mode: "insensitive" as const } }] }
        : {}),
    };

    const [products, total] = await Promise.all([
      prisma.product.findMany({
        where,
        include: { category: true, images: { orderBy: { position: "asc" }, take: 1 } },
        orderBy: { name: "asc" },
        skip,
        take,
      }),
      prisma.product.count({ where }),
    ]);

    const totals = await withStockStatus(products.map((p) => p.id));

    res.json({
      total,
      page: Number(page) || 1,
      pageSize: take,
      products: products.map((p) => ({
        id: p.id,
        name: p.name,
        description: p.description,
        price: p.price,
        category: p.category,
        primaryImage: p.images[0]?.url ?? null,
        stockStatus: computeStockStatus(totals.get(p.id) ?? 0, p.minStock),
      })),
    });
  } catch (err) {
    next(err);
  }
});

publicRouter.get("/products/:id", async (req, res, next) => {
  try {
    const product = await prisma.product.findUnique({
      where: { id: req.params.id },
      include: {
        category: true,
        images: { orderBy: { position: "asc" } },
        reviews: { where: { status: ReviewStatus.APPROVED }, orderBy: { createdAt: "desc" } },
        variants: { where: { isActive: true } },
      },
    });
    if (!product) return next(notFound("Product"));

    const totals = await withStockStatus([product.id]);
    const variantTotals = await withVariantStockStatus(product.variants.map((v) => v.id));
    const avgRating = product.reviews.length
      ? product.reviews.reduce((sum, r) => sum + r.rating, 0) / product.reviews.length
      : null;

    res.json({
      id: product.id,
      sku: product.sku,
      name: product.name,
      description: product.description,
      price: product.price,
      category: product.category,
      images: product.images,
      reviews: product.reviews,
      variants: product.variants.map((v) => ({
        ...v,
        stockStatus: computeStockStatus(variantTotals.get(v.id) ?? 0, product.minStock),
      })),
      averageRating: avgRating,
      stockStatus: computeStockStatus(totals.get(product.id) ?? 0, product.minStock),
    });
  } catch (err) {
    next(err);
  }
});

const reviewSchema = z.object({
  customerName: z.string().min(1),
  rating: z.number().int().min(1).max(5),
  comment: z.string().optional(),
});

publicRouter.post("/products/:id/reviews", validateBody(reviewSchema), async (req, res, next) => {
  try {
    const product = await prisma.product.findUnique({ where: { id: req.params.id } });
    if (!product) return next(notFound("Product"));
    // Always PENDING, regardless of anything the client sends - reviews go live only after
    // an admin approves them in /admin/reviews (reviewSchema already strips an extraneous
    // status field from req.body too, but set this explicitly so intent isn't implicit).
    const review = await prisma.review.create({ data: { ...req.body, productId: product.id, status: ReviewStatus.PENDING } });
    res.status(201).json(review);
  } catch (err) {
    next(err);
  }
});

const checkoutSchema = z.object({
  customerName: z.string().min(1),
  email: z.string().email(),
  phone: z.string().optional(),
  shippingAddress: z.string().min(1),
  paymentMethod: z.nativeEnum(OrderPaymentMethod).default(OrderPaymentMethod.COD),
  couponCode: z.string().min(1).optional(),
  items: z
    .array(z.object({ productId: z.string().uuid(), variantId: z.string().uuid().optional(), quantity: z.number().int().positive() }))
    .min(1),
});

publicRouter.get("/payment-config", (_req, res) => {
  res.json({
    bankName: process.env.BANK_NAME ?? "Example Bank Ltd.",
    bankAccountName: process.env.BANK_ACCOUNT_NAME ?? "StockSync Pro Pvt. Ltd.",
    bankAccountNumber: process.env.BANK_ACCOUNT_NUMBER ?? "0000000000000",
  });
});

const validateCouponSchema = z.object({
  code: z.string().min(1),
  subtotal: z.number().nonnegative(),
});

// Preview-only: does NOT consume a use. Actual redemption happens atomically inside
// POST /orders's transaction, using the exact same discount math, so what a shopper
// is shown here is guaranteed to match what they're charged.
publicRouter.post("/coupons/validate", validateBody(validateCouponSchema), async (req, res, next) => {
  try {
    const { code, subtotal } = req.body;
    const coupon = await prisma.coupon.findUnique({ where: { code: code.trim().toUpperCase() } });
    if (!coupon) return next(badRequest("Invalid coupon code"));

    const validationError = validateCouponForOrder(coupon, subtotal);
    if (validationError) return next(badRequest(validationError));

    res.json({ valid: true, code: coupon.code, discountAmount: computeCouponDiscount(coupon, subtotal) });
  } catch (err) {
    next(err);
  }
});

publicRouter.post("/orders", attachCustomerIfPresent, validateBody(checkoutSchema), async (req, res, next) => {
  try {
    const { customerName, email, phone, shippingAddress, paymentMethod, couponCode, items } = req.body;
    // Optional: a logged-in customer's order gets linked via customerId (set by
    // attachCustomerIfPresent when a valid customer bearer token is present), but this is
    // purely additive - an anonymous request with no/invalid token still checks out exactly
    // as before. Never require an account to buy.
    const customerId = req.customer?.id;

    const fulfillmentLocation = await prisma.location.findFirst({ where: { isOnlineFulfillment: true } });
    if (!fulfillmentLocation) return next(badRequest("No online fulfillment location configured"));

    const order = await prisma.$transaction(async (tx) => {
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
          where: {
            productId: item.productId,
            variantId: item.variantId ?? null,
            locationId: fulfillmentLocation.id,
            quantity: { gte: item.quantity },
          },
          data: { quantity: { decrement: item.quantity } },
        });
        if (updated.count === 0) {
          throw badRequest(`${product.name} is out of stock`);
        }
        await tx.stockMovement.create({
          data: {
            productId: item.productId,
            variantId: item.variantId,
            locationId: fulfillmentLocation.id,
            type: MovementType.SALE,
            quantity: -item.quantity,
            reason: "Online order",
          },
        });

        const unitPrice = Number(variant?.priceOverride ?? product.price);
        const lineTotal = unitPrice * item.quantity;
        subtotal += lineTotal;
        lineItems.push({ productId: item.productId, variantId: item.variantId, quantity: item.quantity, unitPrice, lineTotal });
      }

      let couponId: string | undefined;
      let discountAmount = 0;

      if (couponCode) {
        const coupon = await tx.coupon.findUnique({ where: { code: couponCode.trim().toUpperCase() } });
        if (!coupon) throw badRequest("Invalid coupon code");

        const validationError = validateCouponForOrder(coupon, subtotal);
        if (validationError) throw badRequest(validationError);

        // Same atomic check-and-increment idiom as the stock guard above: the usage-limit
        // check is evaluated by Postgres as part of this one UPDATE, so two concurrent
        // checkouts racing the last use of a maxUses coupon can't both pass a stale read.
        const redeemed = await tx.coupon.updateMany({
          where: {
            id: coupon.id,
            isActive: true,
            OR: [{ maxUses: null }, { usedCount: { lt: coupon.maxUses ?? undefined } }],
          },
          data: { usedCount: { increment: 1 } },
        });
        if (redeemed.count === 0) throw badRequest("This coupon has reached its usage limit");

        couponId = coupon.id;
        discountAmount = computeCouponDiscount(coupon, subtotal);
      }

      return tx.order.create({
        data: {
          orderNumber: generateOrderNumber(),
          transactionUuid: generateTransactionUuid(),
          locationId: fulfillmentLocation.id,
          customerId,
          customerName,
          email,
          phone,
          shippingAddress,
          paymentMethod,
          subtotal,
          couponId,
          discountAmount,
          total: subtotal - discountAmount,
          items: { create: lineItems },
        },
        include: { items: { include: { product: true } } },
      });
    });

    // Awaited (not fire-and-forget): a serverless function can freeze execution the instant
    // the response is sent, so an un-awaited send risks never completing. A failure here must
    // never fail the checkout itself though - the order is already committed - so it's caught
    // and logged, not propagated.
    try {
      await sendOrderConfirmationEmail(order);
    } catch (err) {
      console.error("Failed to send order confirmation email", err);
    }

    if (paymentMethod === OrderPaymentMethod.ESEWA) {
      const esewaPayment = buildEsewaPayment({ amount: Number(order.total), transactionUuid: order.transactionUuid });
      return res.status(201).json({ order, esewaPayment });
    }

    res.status(201).json({ order });
  } catch (err) {
    next(err);
  }
});

publicRouter.get("/payments/esewa/success", async (req, res, next) => {
  try {
    const data = req.query.data as string | undefined;
    const storefrontUrl = process.env.STOREFRONT_URL ?? "http://localhost:5174";
    if (!data) return res.redirect(`${storefrontUrl}/checkout?error=payment_failed`);

    const payload = verifyEsewaCallback(data);
    if (!payload) return res.redirect(`${storefrontUrl}/checkout?error=payment_failed`);

    const order = await prisma.order.findUnique({ where: { transactionUuid: payload.transaction_uuid } });
    if (!order || !amountsMatch(payload.total_amount, Number(order.total))) {
      if (order) await cancelAndRestock(order.id, "eSewa payment verification mismatch", undefined, PaymentStatus.FAILED);
      return res.redirect(`${storefrontUrl}/checkout?error=payment_failed`);
    }

    if (order.status !== OrderStatus.PENDING) {
      // Already settled (e.g. a repeated callback) - redirect to the confirmation page without re-processing.
      return res.redirect(`${storefrontUrl}/order/${order.id}?email=${encodeURIComponent(order.email)}`);
    }

    const status = await checkEsewaStatus(order.transactionUuid, Number(order.total));
    if (status?.status !== "COMPLETE") {
      await cancelAndRestock(order.id, "eSewa status check did not confirm payment", undefined, PaymentStatus.FAILED);
      return res.redirect(`${storefrontUrl}/checkout?error=payment_failed`);
    }

    await prisma.order.update({
      where: { id: order.id },
      data: { paymentStatus: PaymentStatus.PAID, esewaRefId: typeof status.ref_id === "string" ? status.ref_id : payload.transaction_code },
    });

    res.redirect(`${storefrontUrl}/order/${order.id}?email=${encodeURIComponent(order.email)}`);
  } catch (err) {
    next(err);
  }
});

publicRouter.get("/payments/esewa/failure", async (req, res, next) => {
  try {
    const storefrontUrl = process.env.STOREFRONT_URL ?? "http://localhost:5174";
    const data = req.query.data as string | undefined;
    const payload = data ? verifyEsewaCallback(data) : null;

    if (payload) {
      const order = await prisma.order.findUnique({ where: { transactionUuid: payload.transaction_uuid } });
      if (order) await cancelAndRestock(order.id, "eSewa payment failed or was cancelled by the customer", undefined, PaymentStatus.FAILED);
    }

    res.redirect(`${storefrontUrl}/checkout?error=payment_failed`);
  } catch (err) {
    next(err);
  }
});

publicRouter.get("/orders/:id", async (req, res, next) => {
  try {
    const { email } = req.query as { email?: string };
    if (!email) return next(badRequest("email is required to look up an order"));

    const order = await prisma.order.findUnique({
      where: { id: req.params.id },
      include: { items: { include: { product: true } }, location: true },
    });
    if (!order || order.email.toLowerCase() !== email.toLowerCase()) return next(notFound("Order"));

    res.json(order);
  } catch (err) {
    next(err);
  }
});
