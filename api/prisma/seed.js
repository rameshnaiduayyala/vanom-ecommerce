import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/common/utils/password.js";
import { seedCategories } from "./seed-categories.js";

const prisma = new PrismaClient();

// Safely delete from a table — skips if table doesn't exist in DB yet
async function safeDelete(deletePromise) {
  try {
    await deletePromise;
  } catch {
    // Table may not exist yet (no migration), skip silently
  }
}

async function main() {
  // Ensure schema compatibility for dynamic columns (e.g. weight, unitPrice, sortOrder) on remote databases
  const columnMigrations = [
    `ALTER TABLE "BulkProductVariant" ADD COLUMN IF NOT EXISTS "weight" DECIMAL(10, 3)`,
    `ALTER TABLE "BulkProductVariant" ADD COLUMN IF NOT EXISTS "weightUnit" TEXT DEFAULT 'kg'`,
    `ALTER TABLE "BulkProductVariant" ADD COLUMN IF NOT EXISTS "sortOrder" INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE "BulkProductCountryPrice" ADD COLUMN IF NOT EXISTS "unitPrice" DECIMAL(12, 2)`,
    `ALTER TABLE "BulkVariantCountryPrice" ADD COLUMN IF NOT EXISTS "unitPrice" DECIMAL(12, 2) NOT NULL DEFAULT 0`,
    `ALTER TABLE "BulkOrderItem" ADD COLUMN IF NOT EXISTS "description" TEXT`,
    `ALTER TABLE "BulkOrderItem" ADD COLUMN IF NOT EXISTS "weight" DECIMAL(10, 3)`,
    `ALTER TABLE "BulkOrderItem" ADD COLUMN IF NOT EXISTS "weightUnit" TEXT DEFAULT 'kg'`,
    `ALTER TABLE "BulkOrderItem" ADD COLUMN IF NOT EXISTS "imageUrl" TEXT`,
    `ALTER TABLE "BulkOrderItem" ALTER COLUMN "appliedTier" DROP NOT NULL`,
  ];

  for (const sql of columnMigrations) {
    try {
      await prisma.$executeRawUnsafe(sql);
    } catch {
      // Ignore if table does not exist yet or already altered
    }
  }

  console.log("\n========================================================");
  console.log("🧹 1. RESETTING & PURGING ALL EXISTING APPLICATION DATA");
  console.log("========================================================");

  // 1. Unlink foreign-key relations on User to prevent cyclic constraint violations
  await safeDelete(prisma.user.updateMany({
    data: {
      bulkBusinessId: null,
      organizationId: null,
      countryId: null
    }
  }));

  // 2. Delete all records in strict reverse-dependency order (safeDelete skips missing tables)
  await safeDelete(prisma.shippoWebhookEvent.deleteMany({}));
  await safeDelete(prisma.shipmentItem.deleteMany({}));
  await safeDelete(prisma.shippingRateSnapshot.deleteMany({}));
  await safeDelete(prisma.shipment.deleteMany({}));
  await safeDelete(prisma.invoice.deleteMany({}));

  await safeDelete(prisma.bulkOrderItem.deleteMany({}));
  await safeDelete(prisma.bulkOrder.deleteMany({}));
  await safeDelete(prisma.bulkCartItem.deleteMany({}));
  await safeDelete(prisma.bulkCart.deleteMany({}));
  await safeDelete(prisma.bulkAddress.deleteMany({}));

  await safeDelete(prisma.orderItem.deleteMany({}));
  await safeDelete(prisma.orderAddress.deleteMany({}));
  await safeDelete(prisma.order.deleteMany({}));

  await safeDelete(prisma.cartItem.deleteMany({}));
  await safeDelete(prisma.cart.deleteMany({}));

  await safeDelete(prisma.inventoryTransferItem.deleteMany({}));
  await safeDelete(prisma.inventoryTransfer.deleteMany({}));
  await safeDelete(prisma.inventoryTransaction.deleteMany({}));
  await safeDelete(prisma.inventory.deleteMany({}));
  await safeDelete(prisma.warehouse.deleteMany({}));

  await safeDelete(prisma.review.deleteMany({}));
  await safeDelete(prisma.productVariantCountry.deleteMany({}));
  await safeDelete(prisma.productCountry.deleteMany({}));
  await safeDelete(prisma.productImage.deleteMany({}));
  await safeDelete(prisma.productVariant.deleteMany({}));
  await safeDelete(prisma.product.deleteMany({}));

  await safeDelete(prisma.bulkPricingTier.deleteMany({}));
  await safeDelete(prisma.bulkVariantCountryPrice.deleteMany({}));
  await safeDelete(prisma.bulkProductCountryPrice.deleteMany({}));
  await safeDelete(prisma.bulkProductVariant.deleteMany({}));
  await safeDelete(prisma.bulkProductImage.deleteMany({}));
  await safeDelete(prisma.bulkProduct.deleteMany({}));
  await safeDelete(prisma.bulkBusiness.deleteMany({}));

  await safeDelete(prisma.bannerCountry.deleteMany({}));
  await safeDelete(prisma.banner.deleteMany({}));
  await safeDelete(prisma.coupon.deleteMany({}));
  await safeDelete(prisma.category.deleteMany({}));
  await safeDelete(prisma.brand.deleteMany({}));
  await safeDelete(prisma.contactMessage.deleteMany({}));
  await safeDelete(prisma.storeSetting.deleteMany({}));
  await safeDelete(prisma.file.deleteMany({}));

  await safeDelete(prisma.passwordResetToken.deleteMany({}));
  await safeDelete(prisma.emailVerificationToken.deleteMany({}));
  await safeDelete(prisma.user.deleteMany({}));
  await safeDelete(prisma.organization.deleteMany({}));
  await safeDelete(prisma.country.deleteMany({}));
  await safeDelete(prisma.currency.deleteMany({}));

  console.log("✅ Database completely sanitized. Zero residual application records.");

  console.log("\n========================================================");
  console.log("🌱 2. SEEDING PRODUCTION-LIKE CLEAN DEMO DATASET");
  console.log("========================================================");

  // ── A. Currencies & Countries (ONLY USA and Canada) ───────────────────
  console.log("📍 Seeding 2 Currencies (USD, CAD) & 2 Countries (US, CA)...");
  const usd = await prisma.currency.create({
    data: { code: "USD", name: "US Dollar", symbol: "$" }
  });

  const cad = await prisma.currency.create({
    data: { code: "CAD", name: "Canadian Dollar", symbol: "CA$" }
  });

  const usCountry = await prisma.country.create({
    data: { code: "US", name: "United States", currencyId: usd.id }
  });

  const caCountry = await prisma.country.create({
    data: { code: "CA", name: "Canada", currencyId: cad.id }
  });

  // ── B. Multi-Tenant Root Organization ──────────────────────────────────
  console.log("🏢 Seeding Root Organization (Vanom Global Enterprise)...");
  const org = await prisma.organization.create({
    data: {
      name: "Vanom Global Enterprise",
      slug: "vanom-global",
      code: "VANOM-HQ",
      isActive: true
    }
  });

  // ── C. Exactly ONE Warehouse (Main USA Warehouse) ──────────────────────
  console.log("🏭 Seeding exactly 1 Warehouse (Main USA Warehouse)...");
  const mainWarehouse = await prisma.warehouse.create({
    data: {
      organizationId: org.id,
      name: "Main USA Warehouse",
      code: "WH-USA-01",
      country: "USA",
      city: "Dallas",
      state: "TX",
      postalCode: "75261",
      address: "1200 Logistics Blvd, Suite 100",
      phone: "+1-800-555-0150",
      email: "warehouse-dallas@vanom.com",
      isDefault: true,
      isActive: true
    }
  });

  // ── D. Brand, Category & Store Settings ───────────────────────────────
  console.log("🏷️  Seeding Brand, Store Settings & Categories...");
  const brand = await prisma.brand.create({
    data: {
      name: "Vanom Organics",
      slug: "vanom-organics",
      isActive: true
    }
  });

  await seedCategories();
  const category = (await prisma.category.findFirst({ where: { slug: "spices-masalas" } }))
    || (await prisma.category.findFirst({ where: { slug: "staples-pantry" } }))
    || (await prisma.category.findFirst());

  await prisma.storeSetting.create({
    data: {
      storeName: "Shombo LLC",
      invoicePrefix: "INV",
      defaultCurrency: "USD",
      email: "info@vanomshop.com",
      supportEmail: "info@vanomshop.com",
      legalName: "Shombo LLC",
      addressLine1: "23527 Park Side, Vlg Cir",
      city: "Aldie",
      state: "Virginia",
      postalCode: "20105",
      country: "United States"
    }
  });

  // ── E. Exactly ONE B2B Company ─────────────────────────────────────────
  console.log("💼 Seeding exactly 1 B2B Business (Demo USA Wholesale Inc.)...");
  const b2bBusiness = await prisma.bulkBusiness.create({
    data: {
      businessName: "Demo USA Wholesale Inc.",
      businessEmail: "purchasing@demousawholesale.com",
      businessPhone: "+1-800-555-0199",
      registrationNumber: "REG-US-778899",
      taxRegistrationNumber: "US-TAX-123456",
      countryCode: "US",
      address: "500 Enterprise Pkwy, Chicago, IL 60601",
      contactPersonName: "David Miller",
      status: "APPROVED",
      approvedAt: new Date(),
      approvedBy: "SUPERADMIN"
    }
  });

  await prisma.bulkAddress.create({
    data: {
      businessId: b2bBusiness.id,
      label: "Corporate HQ Warehouse",
      contactName: "David Miller",
      phone: "+1-800-555-0199",
      addressLine1: "500 Enterprise Pkwy",
      city: "Chicago",
      state: "IL",
      postalCode: "60601",
      countryCode: "US",
      isDefault: true
    }
  });

  // ── F. Exactly 3 Users (Credentials from ENV with safe development defaults) ───
  console.log("👥 Seeding exactly 3 Users (SUPERADMIN, B2C Customer, B2B Admin)...");

  const SUPERADMIN_EMAIL = process.env.SEED_SUPERADMIN_EMAIL || "admin@vanom.com";
  const SUPERADMIN_PASSWORD = process.env.SEED_SUPERADMIN_PASSWORD || "Admin@123456";

  const B2C_EMAIL = process.env.SEED_B2C_EMAIL || "customer@vanom.com";
  const B2C_PASSWORD = process.env.SEED_B2C_PASSWORD || "Customer@123456";

  const B2B_EMAIL = process.env.SEED_B2B_EMAIL || "wholesale@demousawholesale.com";
  const B2B_PASSWORD = process.env.SEED_B2B_PASSWORD || "Wholesale@123456";

  // 1. SUPERADMIN
  const superadminUser = await prisma.user.create({
    data: {
      email: SUPERADMIN_EMAIL,
      passwordHash: await hashPassword(SUPERADMIN_PASSWORD),
      firstName: "Super",
      lastName: "Admin",
      role: "SUPERADMIN",
      isActive: true,
      emailVerifiedAt: new Date(),
      countryId: usCountry.id,
      organizationId: org.id
    }
  });

  // 2. B2C CUSTOMER
  const b2cUser = await prisma.user.create({
    data: {
      email: B2C_EMAIL,
      passwordHash: await hashPassword(B2C_PASSWORD),
      firstName: "Sarah",
      lastName: "Connor",
      role: "USER",
      isActive: true,
      emailVerifiedAt: new Date(),
      countryId: usCountry.id,
      organizationId: org.id
    }
  });

  // 3. B2B CUSTOMER / BUSINESS ADMIN
  const b2bUser = await prisma.user.create({
    data: {
      email: B2B_EMAIL,
      passwordHash: await hashPassword(B2B_PASSWORD),
      firstName: "David",
      lastName: "Miller",
      role: "B2B_USER",
      isActive: true,
      emailVerifiedAt: new Date(),
      countryId: usCountry.id,
      organizationId: org.id,
      bulkBusinessId: b2bBusiness.id
    }
  });

  // ── G. Products & Inventory (Minimal required for store testing) ───────
  console.log("📦 Seeding minimal products attached strictly to Main USA Warehouse...");

  // 1 Retail Product with US & Canada pricing
  const retailProduct = await prisma.product.create({
    data: {
      name: "Royal Kashmiri Saffron Grade-A",
      slug: "royal-kashmiri-saffron-grade-a",
      sku: "SAFFRON-A-01",
      description: "Premium hand-harvested Grade-A Royal Kashmiri Saffron with high crocin potency.",
      basePrice: 45.0,
      stock: 100,
      isActive: true,
      isFeatured: true,
      categoryId: category.id,
      brandId: brand.id,
      countries: {
        create: [
          {
            countryId: usCountry.id,
            price: 45.0,
            oldPrice: 55.0,
            stock: 60,
            isAvailable: true,
          },
          {
            countryId: caCountry.id,
            price: 60.0,
            oldPrice: 75.0,
            stock: 40,
            isAvailable: true,
          },
        ],
      },
      images: {
        create: [
          {
            url: "https://images.unsplash.com/photo-1586201375761-83865001e31c?auto=format&fit=crop&w=800&q=80",
            sortOrder: 0,
          },
        ],
      },
    }
  });

  // Attach inventory to the single warehouse
  await prisma.inventory.create({
    data: {
      organizationId: org.id,
      warehouseId: mainWarehouse.id,
      productId: retailProduct.id,
      quantity: 100,
      reservedQuantity: 0,
      reorderLevel: 10,
      reorderQuantity: 25
    }
  });

  // 1 Wholesale Bulk Product with Dynamic Weight Variants & Independent Country Pricing
  await prisma.bulkProduct.create({
    data: {
      name: "Premium Basmati Rice Wholesale",
      slug: "premium-basmati-rice-wholesale",
      sku: "RICE-001",
      type: "VARIABLE",
      category: "Groceries & Daily Needs",
      brand: "Vanom Organics",
      description: "Aged long-grain aromatic Basmati rice for commercial kitchens, restaurants, and bulk distribution.",
      isActive: true,
      images: {
        create: [
          {
            mediaAssetId: "https://images.unsplash.com/photo-1586201375761-83865001e31c?auto=format&fit=crop&w=800&q=80",
            sortOrder: 0,
            isPrimary: true
          }
        ]
      },
      variants: {
        create: [
          {
            name: "500g",
            sku: "RICE-001-500G",
            weight: 500,
            weightUnit: "g",
            sortOrder: 1,
            isActive: true,
            countryPrices: {
              create: [
                { countryCode: "US", currencyCode: "USD", unitPrice: 4.50, moq: 1, stock: 500, isAvailable: true },
                { countryCode: "CA", currencyCode: "CAD", unitPrice: 6.00, moq: 1, stock: 300, isAvailable: true }
              ]
            }
          },
          {
            name: "1kg",
            sku: "RICE-001-1KG",
            weight: 1,
            weightUnit: "kg",
            sortOrder: 2,
            isActive: true,
            countryPrices: {
              create: [
                { countryCode: "US", currencyCode: "USD", unitPrice: 8.00, moq: 1, stock: 500, isAvailable: true },
                { countryCode: "CA", currencyCode: "CAD", unitPrice: 10.50, moq: 1, stock: 300, isAvailable: true }
              ]
            }
          },
          {
            name: "2kg",
            sku: "RICE-001-2KG",
            weight: 2,
            weightUnit: "kg",
            sortOrder: 3,
            isActive: true,
            countryPrices: {
              create: [
                { countryCode: "US", currencyCode: "USD", unitPrice: 15.00, moq: 1, stock: 500, isAvailable: true },
                { countryCode: "CA", currencyCode: "CAD", unitPrice: 20.00, moq: 1, stock: 300, isAvailable: true }
              ]
            }
          }
        ]
      }
    }
  });

  // ── H. AUTOMATED VALIDATION & AUDIT ────────────────────────────────────
  console.log("\n========================================================");
  console.log("🔍 3. AUTOMATED POST-SEED VERIFICATION");
  console.log("========================================================");

  const totalUsers = await prisma.user.count();
  const superadminCount = await prisma.user.count({ where: { role: "SUPERADMIN" } });
  const b2cCount = await prisma.user.count({ where: { role: "USER" } });
  const b2bCount = await prisma.user.count({ where: { role: "B2B_USER" } });
  const warehouseCount = await prisma.warehouse.count();
  const countryCount = await prisma.country.count();
  const businessCount = await prisma.bulkBusiness.count();

  const countries = await prisma.country.findMany({ select: { code: true, name: true } });
  const warehouse = await prisma.warehouse.findFirst({ select: { name: true, country: true, code: true } });
  const b2bUserCheck = await prisma.user.findUnique({
    where: { id: b2bUser.id },
    select: { bulkBusinessId: true, role: true }
  });

  const categoryCount = await prisma.category.count();
  const parentCategoryCount = await prisma.category.count({ where: { parentId: null } });

  console.log(`• Total Users         : ${totalUsers} (Expected: 3)`);
  console.log(`• SUPERADMIN Users    : ${superadminCount} (Expected: 1)`);
  console.log(`• B2C Users           : ${b2cCount} (Expected: 1)`);
  console.log(`• B2B Users           : ${b2bCount} (Expected: 1)`);
  console.log(`• Warehouses          : ${warehouseCount} (Expected: 1 - "${warehouse?.name}")`);
  console.log(`• Businesses (B2B)    : ${businessCount} (Expected: 1)`);
  console.log(`• Countries           : ${countryCount} (Expected: 2 - ${countries.map(c => c.code).join(", ")})`);
  console.log(`• Categories          : ${categoryCount} (${parentCategoryCount} parents + subcategories)`);

  if (totalUsers !== 3) throw new Error(`Validation failed: Expected 3 users, got ${totalUsers}`);
  if (superadminCount !== 1) throw new Error(`Validation failed: Expected 1 SUPERADMIN, got ${superadminCount}`);
  if (b2cCount !== 1) throw new Error(`Validation failed: Expected 1 B2C user, got ${b2cCount}`);
  if (b2bCount !== 1) throw new Error(`Validation failed: Expected 1 B2B user, got ${b2bCount}`);
  if (warehouseCount !== 1) throw new Error(`Validation failed: Expected 1 warehouse, got ${warehouseCount}`);
  if (countryCount !== 2) throw new Error(`Validation failed: Expected 2 countries (US, CA), got ${countryCount}`);
  if (businessCount !== 1) throw new Error(`Validation failed: Expected 1 business, got ${businessCount}`);
  if (b2bUserCheck?.bulkBusinessId !== b2bBusiness.id) {
    throw new Error("Validation failed: B2B user is not linked to B2B company");
  }

  console.log("\n========================================================");
  console.log("✨ DATABASE RESET & SEED VALIDATED SUCCESSFULLY!");
  console.log("========================================================");
  console.log("🏢 Organization : Vanom Global Enterprise (VANOM-HQ)");
  console.log("🏭 Warehouse    : Main USA Warehouse (WH-USA-01 - Dallas, TX)");
  console.log("💼 B2B Business : Demo USA Wholesale Inc. (US)");
  console.log("🌎 Countries    : United States (US), Canada (CA)");
  console.log("--------------------------------------------------------");
  console.log("👥 3 DEMO ACCOUNTS CREATED:");
  console.log(`  1. SUPERADMIN : ${SUPERADMIN_EMAIL}`);
  console.log(`  2. B2C USER   : ${B2C_EMAIL}`);
  console.log(`  3. B2B USER   : ${B2B_EMAIL}`);
  console.log("========================================================\n");
}

main()
  .catch((error) => {
    console.error("❌ Seed execution error:", error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
