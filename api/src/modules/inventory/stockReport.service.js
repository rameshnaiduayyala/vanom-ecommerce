import { prisma } from "../../config/prisma.js";
import { getInventorySummary, listInventory } from "./inventory.service.js";

function escapeCsvCell(value) {
  const str = String(value ?? "");
  if (str.includes(",") || str.includes('"') || str.includes("\n") || str.includes("\r")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function formatDate(value) {
  if (!value) return "";
  try {
    return new Date(value).toISOString().replace("T", " ").slice(0, 19);
  } catch {
    return String(value);
  }
}

/**
 * Pure report builder for the weekly operations & stock report.
 * Includes: Inventory summary, warehouse breakdown, All Products,
 * Out of Stock, Low Stock, Orders (Retail + Bulk), and Deliveries/Shipments.
 *
 * @param {string} organizationId
 * @returns {Promise<object>} Structured report
 */
export async function buildWeeklyStockReport(organizationId) {
  const [summary, inventoryPage, organization, retailOrders, bulkOrders, shipments] =
    await Promise.all([
      getInventorySummary(organizationId),
      listInventory(organizationId, { page: 1, limit: 500 }),
      prisma.organization.findUnique({
        where: { id: organizationId },
        select: { id: true, name: true },
      }),
      prisma.order.findMany({
        where: { OR: [{ organizationId }, { organizationId: null }] },
        orderBy: { createdAt: "desc" },
        take: 500,
        include: {
          user: { select: { firstName: true, lastName: true, email: true } },
        },
      }),
      prisma.bulkOrder.findMany({
        orderBy: { createdAt: "desc" },
        take: 500,
        include: {
          business: { select: { businessName: true, businessEmail: true } },
        },
      }),
      prisma.shipment.findMany({
        where: { organizationId },
        orderBy: { createdAt: "desc" },
        take: 500,
        include: {
          warehouse: { select: { name: true, code: true } },
        },
      }),
    ]);

  const items = inventoryPage?.items || [];
  const warehouseMap = new Map();
  const outOfStockItems = [];
  const lowStockItems = [];

  for (const inv of items) {
    const product = inv.product || inv.variant?.product || null;
    const productName = product?.name || inv.sku || "Unnamed Product";
    const variantName = inv.variant?.name || null;
    const sku = inv.variant?.sku || product?.sku || inv.sku || "N/A";
    const warehouseId = inv.warehouse?.id || inv.warehouseId || "unknown";
    const warehouseName = inv.warehouse?.name || inv.warehouse?.code || "Warehouse";
    const warehouseCode = inv.warehouse?.code || "";
    const quantity = Number(inv.quantity || 0);
    const reserved = Number(inv.reservedQuantity || 0);
    const available = Number(inv.availableQuantity ?? Math.max(0, quantity - reserved));
    const reorderLevel = Number(inv.reorderLevel ?? 10);
    const status =
      inv.status ||
      (available <= 0 ? "OUT_OF_STOCK" : available <= reorderLevel ? "LOW_STOCK" : "IN_STOCK");

    if (!warehouseMap.has(warehouseId)) {
      warehouseMap.set(warehouseId, {
        warehouseId,
        warehouseName,
        warehouseCode,
        totalSkus: 0,
        totalUnits: 0,
        reservedUnits: 0,
        availableUnits: 0,
        outOfStockCount: 0,
        lowStockCount: 0,
      });
    }
    const wh = warehouseMap.get(warehouseId);
    wh.totalSkus += 1;
    wh.totalUnits += quantity;
    wh.reservedUnits += reserved;
    wh.availableUnits += available;

    const normalizedRow = {
      id: inv.id,
      productName,
      variantName,
      displayName: variantName ? `${productName} (${variantName})` : productName,
      sku,
      category: product?.category?.name || "General",
      warehouseName,
      warehouseCode,
      quantity,
      reserved,
      available,
      reorderLevel,
      status,
    };

    if (status === "OUT_OF_STOCK") {
      wh.outOfStockCount += 1;
      outOfStockItems.push(normalizedRow);
    } else if (status === "LOW_STOCK") {
      wh.lowStockCount += 1;
      lowStockItems.push(normalizedRow);
    }
  }

  outOfStockItems.sort((a, b) => a.displayName.localeCompare(b.displayName));
  lowStockItems.sort(
    (a, b) => a.available - b.available || a.displayName.localeCompare(b.displayName)
  );
  const warehouses = Array.from(warehouseMap.values()).sort((a, b) =>
    a.warehouseName.localeCompare(b.warehouseName)
  );

  const allItems = items.map((inv) => {
    const product = inv.product || inv.variant?.product || null;
    const productName = product?.name || inv.sku || "Unnamed Product";
    const quantity = Number(inv.quantity || 0);
    const reserved = Number(inv.reservedQuantity || 0);
    const available = Number(inv.availableQuantity ?? Math.max(0, quantity - reserved));
    const reorderLevel = Number(inv.reorderLevel ?? 10);
    return {
      productName,
      variantName: inv.variant?.name || "",
      sku: inv.variant?.sku || product?.sku || inv.sku || "N/A",
      category: product?.category?.name || "General",
      warehouseName: inv.warehouse?.name || inv.warehouse?.code || "Warehouse",
      quantity,
      reserved,
      available,
      reorderLevel,
      status: inv.status || "IN_STOCK",
    };
  });

  // Normalize Orders (Retail B2C + Bulk B2B)
  const normalizedRetailOrders = (retailOrders || []).map((o) => {
    const customerName = [o.user?.firstName, o.user?.lastName].filter(Boolean).join(" ") || "Customer";
    return {
      channel: "B2C Retail",
      orderRef: o.id,
      customerName,
      customerEmail: o.user?.email || "",
      status: o.status,
      currencyCode: o.currencyCode || "USD",
      subtotal: Number(o.subtotal || 0),
      discount: Number(o.discount || 0),
      shippingCharges: Number(o.shippingCharges || 0),
      tax: Number(o.tax || 0),
      total: Number(o.total || 0),
      createdAt: formatDate(o.createdAt),
    };
  });

  const normalizedBulkOrders = (bulkOrders || []).map((o) => ({
    channel: "B2B Bulk",
    orderRef: o.orderNumber || o.id,
    customerName: o.business?.businessName || "Business Customer",
    customerEmail: o.business?.businessEmail || "",
    status: o.status,
    currencyCode: o.currencyCode || "USD",
    subtotal: Number(o.subtotal || 0),
    discount: Number(o.discount || 0),
    shippingCharges: Number(o.shippingCharges || 0),
    tax: Number(o.tax || 0),
    total: Number(o.total || 0),
    createdAt: formatDate(o.createdAt),
  }));

  const orders = [...normalizedRetailOrders, ...normalizedBulkOrders].sort((a, b) =>
    String(b.createdAt).localeCompare(String(a.createdAt))
  );

  // Normalize Deliveries / Shipments
  const deliveries = (shipments || []).map((s) => ({
    id: s.id,
    orderId: s.orderId,
    warehouseName: s.warehouse?.name || s.warehouse?.code || "Warehouse",
    carrier: s.carrier || "",
    service: s.service || s.serviceLevel || "",
    trackingNumber: s.trackingNumber || "",
    status: s.status,
    shippingCost: Number(s.shippingCost || 0),
    currency: s.currency || "USD",
    createdAt: formatDate(s.createdAt),
    updatedAt: formatDate(s.updatedAt),
  }));

  const now = new Date();
  return {
    generatedAt: now.toISOString(),
    reportDate: now.toLocaleDateString("en-US", {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
    }),
    organizationId,
    organizationName: organization?.name || "Vanom Organics",
    summary: {
      totalSkus: Number(summary?.totalItems ?? items.length),
      totalUnits: Number(summary?.totalQuantity ?? 0),
      reservedUnits: Number(summary?.totalReserved ?? 0),
      availableUnits: Number(summary?.totalAvailable ?? 0),
      outOfStockCount: outOfStockItems.length,
      lowStockCount: lowStockItems.length,
      warehouseCount: Number(summary?.warehouseCount ?? warehouses.length),
      retailOrdersCount: normalizedRetailOrders.length,
      bulkOrdersCount: normalizedBulkOrders.length,
      totalOrdersCount: orders.length,
      deliveriesCount: deliveries.length,
    },
    warehouses,
    outOfStockItems,
    lowStockItems,
    allItems,
    orders,
    deliveries,
  };
}

/**
 * Converts a structured stock report into a UTF-8 CSV Buffer.
 */
export function buildStockReportCsv(report) {
  const headers = [
    "Product Name",
    "Variant",
    "SKU",
    "Category",
    "Warehouse",
    "On Hand Qty",
    "Reserved Qty",
    "Available Qty",
    "Reorder Level",
    "Status",
  ];

  const rows = (report?.allItems || []).map((item) =>
    [
      item.productName,
      item.variantName,
      item.sku,
      item.category,
      item.warehouseName,
      item.quantity,
      item.reserved,
      item.available,
      item.reorderLevel,
      item.status,
    ]
      .map(escapeCsvCell)
      .join(",")
  );

  const csvContent = [headers.map(escapeCsvCell).join(","), ...rows].join("\r\n");
  return Buffer.from(`\uFEFF${csvContent}`, "utf-8");
}
