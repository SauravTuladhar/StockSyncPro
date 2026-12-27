import "dotenv/config";
import { PrismaClient, LocationType, Role } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  const adminEmail = process.env.SEED_ADMIN_EMAIL ?? "admin@stocksync.local";
  const adminPassword = process.env.SEED_ADMIN_PASSWORD ?? "ChangeMe123!";

  const admin = await prisma.user.upsert({
    where: { email: adminEmail },
    update: {},
    create: {
      email: adminEmail,
      name: "Admin",
      role: Role.ADMIN,
      passwordHash: await bcrypt.hash(adminPassword, 10),
    },
  });

  await prisma.user.upsert({
    where: { email: "cashier@stocksync.local" },
    update: {},
    create: {
      email: "cashier@stocksync.local",
      name: "Cashier One",
      role: Role.CASHIER,
      passwordHash: await bcrypt.hash("Cashier123!", 10),
    },
  });

  const mainStore = await prisma.location.upsert({
    where: { name: "Main Store" },
    update: { isOnlineFulfillment: true },
    create: { name: "Main Store", type: LocationType.STORE, isOnlineFulfillment: true },
  });

  const warehouse = await prisma.location.upsert({
    where: { name: "Central Warehouse" },
    update: {},
    create: { name: "Central Warehouse", type: LocationType.WAREHOUSE },
  });

  const beverages =
    (await prisma.category.findFirst({ where: { name: "Beverages", parentId: null } })) ??
    (await prisma.category.create({ data: { name: "Beverages" } }));

  const supplier = await prisma.supplier.create({
    data: {
      name: "Acme Distributors",
      contactName: "Jane Doe",
      email: "jane@acmedist.example",
      phone: "555-0100",
      leadTimeDays: 5,
    },
  });

  const products = await Promise.all(
    [
      { sku: "BEV-001", barcode: "012345678901", name: "Sparkling Water 500ml", price: 1.99, cost: 0.8, minStock: 20, reorderPoint: 30 },
      { sku: "BEV-002", barcode: "012345678902", name: "Cola 330ml Can", price: 1.49, cost: 0.6, minStock: 30, reorderPoint: 50 },
      { sku: "BEV-003", barcode: "012345678903", name: "Orange Juice 1L", price: 3.49, cost: 1.9, minStock: 10, reorderPoint: 15 },
    ].map((p) =>
      prisma.product.upsert({
        where: { sku: p.sku },
        update: {},
        create: { ...p, categoryId: beverages.id, supplierId: supplier.id },
      })
    )
  );

  for (const product of products) {
    // These seed products never have variants, so every Stock row here has variantId: null -
    // findFirst + create/update replaces the old composite-unique upsert (see
    // server/src/utils/stock.ts's findStockRow/incrementStock for the same pattern used
    // elsewhere; this script doesn't import app code, so it's inlined here).
    for (const locationId of [mainStore.id, warehouse.id]) {
      const existing = await prisma.stock.findFirst({ where: { productId: product.id, variantId: null, locationId } });
      if (existing) continue;
      await prisma.stock.create({
        data: { productId: product.id, locationId, quantity: locationId === mainStore.id ? 50 : 200 },
      });
    }
  }

  const imagesBySku: Record<string, string> = {
    "BEV-001": "https://picsum.photos/seed/bev-001/600/600",
    "BEV-002": "https://picsum.photos/seed/bev-002/600/600",
    "BEV-003": "https://picsum.photos/seed/bev-003/600/600",
  };
  for (const product of products) {
    const existingImage = await prisma.productImage.findFirst({ where: { productId: product.id } });
    if (!existingImage && imagesBySku[product.sku]) {
      await prisma.productImage.create({ data: { productId: product.id, url: imagesBySku[product.sku], position: 0 } });
    }
  }

  const waterProduct = products.find((p) => p.sku === "BEV-001");
  if (waterProduct) {
    const existingReview = await prisma.review.findFirst({ where: { productId: waterProduct.id } });
    if (!existingReview) {
      await prisma.review.create({
        data: { productId: waterProduct.id, customerName: "Priya S.", rating: 5, comment: "Always fresh and cold, great price." },
      });
    }
  }

  const rent = await prisma.expenseCategory.upsert({
    where: { name: "Rent" },
    update: {},
    create: { name: "Rent" },
  });

  await prisma.expense.create({
    data: {
      categoryId: rent.id,
      description: "Monthly store rent",
      amount: 1200,
      createdById: admin.id,
    },
  });

  console.log("Seed complete.");
  console.log(`Admin login: ${adminEmail} / ${adminPassword}`);
  console.log("Cashier login: cashier@stocksync.local / Cashier123!");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
