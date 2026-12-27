import { Router } from "express";
import { z } from "zod";
import { Role } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { validateBody } from "../../utils/validate";
import { requireAuth, requireRole } from "../../middleware/auth";
import { notFound } from "../../utils/errors";

export const productsRouter = Router();
productsRouter.use(requireAuth);

// Trimmed (and blank-after-trim treated as "no barcode") so a manually-typed barcode (e.g.
// pasted from a vendor sheet with stray whitespace) can't silently fail to match the same
// code read back by the camera scanner, whose decoded text never has surrounding whitespace.
const barcodeField = z
  .string()
  .transform((v) => v.trim() || undefined)
  .optional();

const writeSchema = z.object({
  sku: z.string().min(1),
  barcode: barcodeField,
  name: z.string().min(1),
  description: z.string().optional(),
  price: z.number().nonnegative(),
  cost: z.number().nonnegative(),
  categoryId: z.string().uuid().optional(),
  supplierId: z.string().uuid().optional(),
  reorderPoint: z.number().int().nonnegative().optional(),
  minStock: z.number().int().nonnegative().optional(),
});

productsRouter.get("/", async (req, res, next) => {
  try {
    const { search, categoryId } = req.query as { search?: string; categoryId?: string };
    const products = await prisma.product.findMany({
      where: {
        ...(categoryId ? { categoryId } : {}),
        ...(search
          ? {
              OR: [
                { name: { contains: search, mode: "insensitive" } },
                { sku: { contains: search, mode: "insensitive" } },
                { barcode: { contains: search, mode: "insensitive" } },
              ],
            }
          : {}),
      },
      include: { category: true, supplier: true, images: { orderBy: { position: "asc" } }, variants: true },
      orderBy: { name: "asc" },
    });
    res.json(products);
  } catch (err) {
    next(err);
  }
});

productsRouter.get("/barcode/:barcode", async (req, res, next) => {
  try {
    const product = await prisma.product.findUnique({ where: { barcode: req.params.barcode } });
    if (!product) return next(notFound("Product"));
    res.json(product);
  } catch (err) {
    next(err);
  }
});

productsRouter.get("/:id", async (req, res, next) => {
  try {
    const product = await prisma.product.findUnique({
      where: { id: req.params.id },
      include: {
        category: true,
        supplier: true,
        stock: { include: { location: true } },
        images: { orderBy: { position: "asc" } },
        variants: true,
      },
    });
    if (!product) return next(notFound("Product"));
    res.json(product);
  } catch (err) {
    next(err);
  }
});

productsRouter.post("/", requireRole(Role.ADMIN, Role.MANAGER), validateBody(writeSchema), async (req, res, next) => {
  try {
    const product = await prisma.product.create({ data: req.body });
    res.status(201).json(product);
  } catch (err) {
    next(err);
  }
});

productsRouter.put("/:id", requireRole(Role.ADMIN, Role.MANAGER), validateBody(writeSchema.partial()), async (req, res, next) => {
  try {
    const existing = await prisma.product.findUnique({ where: { id: req.params.id } });
    if (!existing) return next(notFound("Product"));
    const product = await prisma.product.update({ where: { id: req.params.id }, data: req.body });
    res.json(product);
  } catch (err) {
    next(err);
  }
});

productsRouter.delete("/:id", requireRole(Role.ADMIN, Role.MANAGER), async (req, res, next) => {
  try {
    const existing = await prisma.product.findUnique({ where: { id: req.params.id } });
    if (!existing) return next(notFound("Product"));
    await prisma.product.delete({ where: { id: req.params.id } });
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});

const imageSchema = z.object({ url: z.string().url(), position: z.number().int().nonnegative().optional() });

productsRouter.post("/:id/images", requireRole(Role.ADMIN, Role.MANAGER), validateBody(imageSchema), async (req, res, next) => {
  try {
    const product = await prisma.product.findUnique({ where: { id: req.params.id } });
    if (!product) return next(notFound("Product"));
    const image = await prisma.productImage.create({ data: { ...req.body, productId: product.id } });
    res.status(201).json(image);
  } catch (err) {
    next(err);
  }
});

productsRouter.delete("/:id/images/:imageId", requireRole(Role.ADMIN, Role.MANAGER), async (req, res, next) => {
  try {
    const image = await prisma.productImage.findUnique({ where: { id: req.params.imageId } });
    if (!image || image.productId !== req.params.id) return next(notFound("Image"));
    await prisma.productImage.delete({ where: { id: req.params.imageId } });
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});

const variantWriteSchema = z.object({
  sku: z.string().min(1),
  barcode: barcodeField,
  size: z.string().optional(),
  color: z.string().optional(),
  priceOverride: z.number().nonnegative().optional(),
  isActive: z.boolean().optional(),
});

// No DELETE route for variants, deliberately - a variant can be referenced by historical
// Stock/StockMovement/OrderItem/SaleItem rows (all onDelete: Restrict), so the only supported
// way to retire one is isActive: false via PUT.
productsRouter.get("/:id/variants", requireRole(Role.ADMIN, Role.MANAGER), async (req, res, next) => {
  try {
    const variants = await prisma.productVariant.findMany({ where: { productId: req.params.id }, orderBy: { createdAt: "asc" } });
    res.json(variants);
  } catch (err) {
    next(err);
  }
});

productsRouter.post("/:id/variants", requireRole(Role.ADMIN, Role.MANAGER), validateBody(variantWriteSchema), async (req, res, next) => {
  try {
    const product = await prisma.product.findUnique({ where: { id: req.params.id } });
    if (!product) return next(notFound("Product"));
    const variant = await prisma.productVariant.create({ data: { ...req.body, productId: product.id } });
    res.status(201).json(variant);
  } catch (err) {
    next(err);
  }
});

productsRouter.put(
  "/:id/variants/:variantId",
  requireRole(Role.ADMIN, Role.MANAGER),
  validateBody(variantWriteSchema.partial()),
  async (req, res, next) => {
    try {
      const existing = await prisma.productVariant.findUnique({ where: { id: req.params.variantId } });
      if (!existing || existing.productId !== req.params.id) return next(notFound("Variant"));
      const variant = await prisma.productVariant.update({ where: { id: req.params.variantId }, data: req.body });
      res.json(variant);
    } catch (err) {
      next(err);
    }
  }
);
