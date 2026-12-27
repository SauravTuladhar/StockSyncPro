import { Prisma, PrismaClient } from "@prisma/client";

export type StockStatus = "Out of Stock" | "Low Stock" | "In Stock";

type StockTx = Pick<PrismaClient, "stock"> | Prisma.TransactionClient;

interface StockKey {
  productId: string;
  variantId?: string | null;
  locationId: string;
}

// Replaces the old `findUnique({ where: { productId_locationId: {...} } })` lookup now that
// Stock has no composite unique field for Prisma to generate that input type from - uniqueness
// is enforced instead by two partial indexes (see schema.prisma's Stock model comment), which
// Prisma can't expose as a `where` shape. `variantId` is normalized to `null` so a lookup for a
// variant-less product's row reliably matches regardless of whether the caller passed `undefined`
// or `null`.
export const findStockRow = (tx: StockTx, { productId, variantId, locationId }: StockKey) =>
  tx.stock.findFirst({ where: { productId, variantId: variantId ?? null, locationId } });

// Replaces the old `upsert({ where: { productId_locationId: {...} }, ... })` idiom, which relied
// on that same now-removed composite unique. Without it, `upsert` can't target the right row, so
// this does an atomic increment-if-exists-else-create: try the UPDATE first (matches at most one
// row thanks to the partial unique indexes), and only create a new row if nothing matched. If two
// concurrent calls both see "no row" and both try to create, the loser hits the partial unique
// index's P2002 and is retried as an increment instead - so this stays race-safe without needing
// a named composite unique for `upsert` to key off.
export const incrementStock = async (tx: StockTx, { productId, variantId, locationId }: StockKey, delta: number) => {
  const normalizedVariantId = variantId ?? null;
  const updated = await tx.stock.updateMany({
    where: { productId, variantId: normalizedVariantId, locationId },
    data: { quantity: { increment: delta } },
  });
  if (updated.count > 0) {
    return findStockRow(tx, { productId, variantId: normalizedVariantId, locationId });
  }
  try {
    return await tx.stock.create({
      data: { productId, variantId: normalizedVariantId, locationId, quantity: Math.max(delta, 0) },
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      await tx.stock.updateMany({
        where: { productId, variantId: normalizedVariantId, locationId },
        data: { quantity: { increment: delta } },
      });
      return findStockRow(tx, { productId, variantId: normalizedVariantId, locationId });
    }
    throw err;
  }
};

export const computeStockStatus = (quantity: number, minStock: number): StockStatus => {
  if (quantity <= 0) return "Out of Stock";
  if (quantity <= minStock) return "Low Stock";
  return "In Stock";
};

export const generateOrderNumber = () =>
  `ORD-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

// Alphanumeric + hyphens only, since eSewa rejects transaction_uuid values with other characters.
export const generateTransactionUuid = () =>
  `TXN-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
