import { prisma } from "../../config/prisma.js";
import { getInventorySummary, listInventory } from "./inventory.service.js";

function escapeCsvCell(value) {
  const str = String(value ?? "");
  if (str.includes(",") || str.includes('"') || str.includes("\n") || str.includes("\r")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Pure report builder for the weekly stock report.
 * Has zero email or scheduling concerns so it can be reused by
 * email jobs, HTTP exports, Slack/WhatsApp alerts, or CLI scripts.
 *
 * @param {string} organizationId
 * @returns {Promise<object>} Structured stock report
 */
export async function buildWeeklyStockReport(organizationId) {
  const [summary, inventoryPage, organization] = await Promise.all([
    getInventorySummary(organizationId),
    listInventory(organizationId, { page: 1, limit: 500 }),
    prisma.organization.findUnique({
      where: { id: organizationId },
      select: { id: true, name: true },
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
    const status = inv.status || (available <= 0 ? "OUT_OF_STOCK" : available <= reorderLevel ? "LOW_STOCK" : "IN_STOCK");

    // Warehouse aggregation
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

  // Sort critical lists for readability
  outOfStockItems.sort((a, b) => a.displayName.localeCompare(b.displayName));
  lowStockItems.sort((a, b) => a.available - b.available || a.displayName.localeCompare(b.displayName));
  const warehouses = Array.from(warehouseMap.values()).sort((a, b) =>
    a.warehouseName.localeCompare(b.warehouseName)
  );

  const allItems = items.map((inv) => {
    const product = inv.product || inv.variant?.product || null;
    const productName = product?.name || inv.sku || "Unnamed Product";
    const variantName = inv.variant?.name || null;
    const quantity = Number(inv.quantity || 0);
    const reserved = Number(inv.reservedQuantity || 0);
    const available = Number(inv.availableQuantity ?? Math.max(0, quantity - reserved));
    const reorderLevel = Number(inv.reorderLevel ?? 10);
    return {
      productName,
      variantName: variantName || "",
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
    },
    warehouses,
    outOfStockItems,
    lowStockItems,
    allItems,
  };
}

/**
 * Converts a structured stock report into a UTF-8 CSV Buffer
 * suitable for Excel / Google Sheets attachment.
 *
 * @param {object} report
 * @returns {Buffer}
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
