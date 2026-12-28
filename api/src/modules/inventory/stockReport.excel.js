import ExcelJS from "exceljs";

function styleHeaderRow(row, bgArgb = "FF0B4627") {
  row.height = 24;
  row.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 11 };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: bgArgb },
    };
    cell.alignment = { vertical: "middle", horizontal: "left", wrapText: false };
    cell.border = {
      top: { style: "thin", color: { argb: "FFD1D5DB" } },
      bottom: { style: "thin", color: { argb: "FFD1D5DB" } },
      left: { style: "thin", color: { argb: "FFD1D5DB" } },
      right: { style: "thin", color: { argb: "FFD1D5DB" } },
    };
  });
}

function addStyledTableSheet(workbook, name, tabColor, headerArgb, columns, rows) {
  const sheet = workbook.addWorksheet(name, {
    properties: { tabColor: { argb: tabColor } },
    views: [{ state: "frozen", ySplit: 1 }],
  });

  sheet.columns = columns;
  const headerRow = sheet.getRow(1);
  styleHeaderRow(headerRow, headerArgb);

  rows.forEach((r, idx) => {
    const row = sheet.addRow(r);
    if (idx % 2 === 1) {
      row.eachCell({ includeEmpty: true }, (cell) => {
        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: "FFF8FAFC" },
        };
      });
    }
    row.eachCell({ includeEmpty: true }, (cell) => {
      cell.alignment = { vertical: "middle", horizontal: "left" };
      cell.border = {
        bottom: { style: "hair", color: { argb: "FFE2E8F0" } },
      };
    });
  });

  sheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: Math.max(1, rows.length + 1), column: columns.length },
  };

  return sheet;
}

/**
 * Pure Excel (.xlsx) workbook generator for the Weekly Report.
 * Includes 6 formatted sheets:
 *   1. Summary (KPIs + Warehouse Breakdown)
 *   2. All Products (per-warehouse inventory)
 *   3. Out of Stock
 *   4. Low Stock
 *   5. Orders (B2C Retail + B2B Bulk)
 *   6. Deliveries (Shipments)
 *
 * @param {object} report Structured report from buildWeeklyStockReport()
 * @returns {Promise<Buffer>}
 */
export async function buildStockReportExcel(report) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = report?.organizationName || "Vanom Organics";
  workbook.created = new Date();

  // ── 1. Summary Sheet ─────────────────────────────────────────────────
  const summarySheet = workbook.addWorksheet("Summary", {
    properties: { tabColor: { argb: "FF0B4627" } },
  });
  summarySheet.columns = [
    { header: "Metric", key: "metric", width: 28 },
    { header: "Value", key: "value", width: 24 },
  ];

  const titleRow = summarySheet.getRow(1);
  titleRow.values = [`${report.organizationName} — Weekly Operations & Stock Report`, ""];
  summarySheet.mergeCells("A1:B1");
  titleRow.height = 28;
  titleRow.getCell(1).font = { bold: true, size: 14, color: { argb: "FFFFFFFF" } };
  titleRow.getCell(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0B4627" } };
  titleRow.getCell(1).alignment = { vertical: "middle", horizontal: "left" };

  summarySheet.addRow(["Report Date", report.reportDate]);
  summarySheet.addRow(["Generated At (ISO)", report.generatedAt]);
  summarySheet.addRow(["", ""]);

  const kpiHeader = summarySheet.addRow(["Inventory & Operations KPI", "Count / Units"]);
  styleHeaderRow(kpiHeader, "FF1E293B");

  const kpiRows = [
    ["Total SKUs (Per Warehouse)", report.summary.totalSkus],
    ["Total Units On Hand", report.summary.totalUnits],
    ["Reserved Units", report.summary.reservedUnits],
    ["Available Units", report.summary.availableUnits],
    ["Out of Stock Entries", report.summary.outOfStockCount],
    ["Low Stock Entries", report.summary.lowStockCount],
    ["Active Warehouses", report.summary.warehouseCount],
    ["Total Orders (Retail + Bulk)", report.summary.totalOrdersCount ?? (report.orders?.length || 0)],
    ["Retail (B2C) Orders", report.summary.retailOrdersCount ?? 0],
    ["Bulk (B2B) Orders", report.summary.bulkOrdersCount ?? 0],
    ["Total Deliveries / Shipments", report.summary.deliveriesCount ?? (report.deliveries?.length || 0)],
  ];
  for (const r of kpiRows) {
    summarySheet.addRow(r);
  }

  // Warehouse Breakdown table inside Summary
  if (Array.isArray(report.warehouses) && report.warehouses.length > 0) {
    summarySheet.addRow(["", ""]);
    const whHeader = summarySheet.addRow(["Warehouse", "Total SKUs", "On Hand", "Reserved", "Available", "Out of Stock", "Low Stock"]);
    summarySheet.getColumn(3).width = 14;
    summarySheet.getColumn(4).width = 14;
    summarySheet.getColumn(5).width = 14;
    summarySheet.getColumn(6).width = 14;
    summarySheet.getColumn(7).width = 14;
    styleHeaderRow(whHeader, "FF006B3C");
    for (const wh of report.warehouses) {
      summarySheet.addRow([
        wh.warehouseName,
        wh.totalSkus,
        wh.totalUnits,
        wh.reservedUnits,
        wh.availableUnits,
        wh.outOfStockCount,
        wh.lowStockCount,
      ]);
    }
  }

  // ── 2. All Products Sheet ────────────────────────────────────────────
  addStyledTableSheet(
    workbook,
    "All Products",
    "FF00875A",
    "FF0B4627",
    [
      { header: "Product Name", key: "productName", width: 32 },
      { header: "Variant", key: "variantName", width: 18 },
      { header: "SKU", key: "sku", width: 18 },
      { header: "Category", key: "category", width: 20 },
      { header: "Warehouse", key: "warehouseName", width: 22 },
      { header: "On Hand", key: "quantity", width: 12 },
      { header: "Reserved", key: "reserved", width: 12 },
      { header: "Available", key: "available", width: 12 },
      { header: "Reorder Level", key: "reorderLevel", width: 14 },
      { header: "Status", key: "status", width: 16 },
    ],
    report.allItems || []
  );

  // ── 3. Out of Stock Sheet ────────────────────────────────────────────
  addStyledTableSheet(
    workbook,
    "Out of Stock",
    "FFBE123C",
    "FFBE123C",
    [
      { header: "Product Name", key: "productName", width: 32 },
      { header: "Variant", key: "variantName", width: 18 },
      { header: "SKU", key: "sku", width: 18 },
      { header: "Category", key: "category", width: 20 },
      { header: "Warehouse", key: "warehouseName", width: 22 },
      { header: "On Hand", key: "quantity", width: 12 },
      { header: "Reserved", key: "reserved", width: 12 },
      { header: "Available", key: "available", width: 12 },
      { header: "Reorder Level", key: "reorderLevel", width: 14 },
      { header: "Status", key: "status", width: 16 },
    ],
    report.outOfStockItems || []
  );

  // ── 4. Low Stock Sheet ───────────────────────────────────────────────
  addStyledTableSheet(
    workbook,
    "Low Stock",
    "FFD97706",
    "FFD97706",
    [
      { header: "Product Name", key: "productName", width: 32 },
      { header: "Variant", key: "variantName", width: 18 },
      { header: "SKU", key: "sku", width: 18 },
      { header: "Category", key: "category", width: 20 },
      { header: "Warehouse", key: "warehouseName", width: 22 },
      { header: "On Hand", key: "quantity", width: 12 },
      { header: "Reserved", key: "reserved", width: 12 },
      { header: "Available", key: "available", width: 12 },
      { header: "Reorder Level", key: "reorderLevel", width: 14 },
      { header: "Status", key: "status", width: 16 },
    ],
    report.lowStockItems || []
  );

  // ── 5. Orders Sheet (B2C + B2B) ──────────────────────────────────────
  addStyledTableSheet(
    workbook,
    "Orders",
    "FF2563EB",
    "FF1E40AF",
    [
      { header: "Channel", key: "channel", width: 12 },
      { header: "Order Ref", key: "orderRef", width: 20 },
      { header: "Customer / Business", key: "customerName", width: 28 },
      { header: "Email", key: "customerEmail", width: 28 },
      { header: "Status", key: "status", width: 16 },
      { header: "Currency", key: "currencyCode", width: 10 },
      { header: "Subtotal", key: "subtotal", width: 13 },
      { header: "Discount", key: "discount", width: 12 },
      { header: "Shipping", key: "shippingCharges", width: 12 },
      { header: "Tax", key: "tax", width: 11 },
      { header: "Total", key: "total", width: 13 },
      { header: "Order Date", key: "createdAt", width: 22 },
    ],
    report.orders || []
  );

  // ── 6. Deliveries Sheet (Shipments) ──────────────────────────────────
  addStyledTableSheet(
    workbook,
    "Deliveries",
    "FF047857",
    "FF047857",
    [
      { header: "Shipment ID", key: "id", width: 24 },
      { header: "Order ID", key: "orderId", width: 24 },
      { header: "Warehouse", key: "warehouseName", width: 22 },
      { header: "Carrier", key: "carrier", width: 16 },
      { header: "Service", key: "service", width: 20 },
      { header: "Tracking Number", key: "trackingNumber", width: 26 },
      { header: "Status", key: "status", width: 16 },
      { header: "Shipping Cost", key: "shippingCost", width: 14 },
      { header: "Currency", key: "currency", width: 10 },
      { header: "Created At", key: "createdAt", width: 22 },
      { header: "Updated At", key: "updatedAt", width: 22 },
    ],
    report.deliveries || []
  );

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}
