import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  PackageX,
  X,
  ArrowRight,
  Loader2,
  CheckCircle2,
  Boxes,
  Warehouse,
} from "lucide-react";
import { Api } from "@/services/api/api-client.js";
import { ROUTES } from "@/constants/routes.js";

const FALLBACK_IMG =
  "https://images.unsplash.com/photo-1586201375761-83865001e31c?auto=format&fit=crop&w=200&q=80";

function getProductImage(product) {
  if (!product) return FALLBACK_IMG;
  if (Array.isArray(product.images) && product.images.length > 0) {
    const first = product.images[0];
    return typeof first === "string"
      ? first
      : first?.url || first?.file?.url || FALLBACK_IMG;
  }
  return product.image || FALLBACK_IMG;
}

function extractList(res) {
  if (Array.isArray(res)) return res;
  if (Array.isArray(res?.items)) return res.items;
  if (Array.isArray(res?.data?.items)) return res.data.items;
  if (Array.isArray(res?.data)) return res.data;
  return [];
}

export function StockAlertModal({
  isOpen,
  onClose,
  initialTab = "out_of_stock",
  outOfStockCount = 0,
  lowStockCount = 0,
}) {
  const [activeTab, setActiveTab] = useState(initialTab);

  useEffect(() => {
    if (isOpen) {
      if (initialTab === "low_stock" && lowStockCount > 0) {
        setActiveTab("low_stock");
      } else if (outOfStockCount > 0) {
        setActiveTab("out_of_stock");
      } else if (lowStockCount > 0) {
        setActiveTab("low_stock");
      } else {
        setActiveTab(initialTab || "out_of_stock");
      }
    }
  }, [isOpen, initialTab, outOfStockCount, lowStockCount]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [isOpen, onClose]);

  const { data: outOfStockRes, isLoading: loadingOut } = useQuery({
    queryKey: ["admin-inventory-alerts", "out_of_stock"],
    queryFn: () => Api.admin.getOutOfStock(),
    enabled: isOpen,
    staleTime: 15000,
  });

  const { data: lowStockRes, isLoading: loadingLow } = useQuery({
    queryKey: ["admin-inventory-alerts", "low_stock"],
    queryFn: () => Api.admin.getLowStock(),
    enabled: isOpen,
    staleTime: 15000,
  });

  if (!isOpen) return null;

  const rawOut = extractList(outOfStockRes);
  const rawLow = extractList(lowStockRes);

  // Merge & deduplicate out-of-stock items from both endpoints
  // (catches both quantity <= 0 and reservedQuantity >= quantity)
  const outMap = new Map();
  for (const item of [...rawOut, ...rawLow]) {
    const avail = Number(item.availableQuantity ?? ((item.quantity ?? 0) - (item.reservedQuantity ?? 0)));
    if (item.status === "OUT_OF_STOCK" || avail <= 0) {
      outMap.set(item.id, item);
    }
  }
  const outOfStockItems = Array.from(outMap.values());

  const lowStockItems = rawLow.filter((item) => {
    const avail = Number(item.availableQuantity ?? ((item.quantity ?? 0) - (item.reservedQuantity ?? 0)));
    return item.status === "LOW_STOCK" || (avail > 0 && avail <= (item.reorderLevel ?? 10));
  });

  const isOutTab = activeTab === "out_of_stock";
  const items = isOutTab ? outOfStockItems : lowStockItems;
  const isLoading = isOutTab ? (loadingOut && loadingLow) : loadingLow;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs animate-in fade-in duration-150"
      role="dialog"
      aria-modal="true"
      aria-label="Stock Alerts"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[85vh] bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 bg-gradient-to-r from-rose-50/80 via-white to-amber-50/80 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div
              className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 border ${
                outOfStockCount > 0
                  ? "bg-rose-100 text-rose-600 border-rose-300 animate-blink-danger"
                  : "bg-amber-100 text-amber-600 border-amber-300 animate-blink-warning"
              }`}
            >
              {outOfStockCount > 0 ? (
                <PackageX className="w-[22px] h-[22px]" strokeWidth={1.9} />
              ) : (
                <AlertTriangle className="w-[22px] h-[22px]" strokeWidth={1.9} />
              )}
            </div>
            <div>
              <h2 className="text-lg font-black text-slate-900 tracking-tight">
                Warehouse Stock Alerts
              </h2>
              <p className="text-xs font-medium text-slate-500">
                Per-warehouse out of stock &amp; low stock items needing restock
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center transition-colors cursor-pointer"
            title="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-5 pt-3 pb-2 border-b border-slate-100 flex items-center gap-2.5 bg-slate-50/50 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab("out_of_stock")}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
              isOutTab
                ? "bg-rose-600 text-white border-rose-600 shadow-xs"
                : "bg-white text-slate-700 border-slate-200 hover:border-rose-300 hover:text-rose-700"
            }`}
          >
            <PackageX className="w-4 h-4" />
            <span>Out of Stock</span>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-black tabular-nums ${
                isOutTab
                  ? "bg-white/20 text-white"
                  : outOfStockCount > 0
                  ? "bg-rose-100 text-rose-700 animate-blink-danger"
                  : "bg-slate-100 text-slate-500"
              }`}
            >
              {outOfStockRes ? outOfStockItems.length : outOfStockCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("low_stock")}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
              !isOutTab
                ? "bg-amber-500 text-white border-amber-500 shadow-xs"
                : "bg-white text-slate-700 border-slate-200 hover:border-amber-300 hover:text-amber-700"
            }`}
          >
            <AlertTriangle className="w-4 h-4" />
            <span>Low Stock</span>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-black tabular-nums ${
                !isOutTab
                  ? "bg-white/20 text-white"
                  : lowStockCount > 0
                  ? "bg-amber-100 text-amber-800 animate-blink-warning"
                  : "bg-slate-100 text-slate-500"
              }`}
            >
              {lowStockRes ? lowStockItems.length : lowStockCount}
            </span>
          </button>
        </div>

        {/* Warehouse Inventory Item List */}
        <div className="flex-1 overflow-y-auto p-5 space-y-2.5">
          {isLoading ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2 text-slate-500">
              <Loader2 className="w-6 h-6 animate-spin text-[#006B3C]" />
              <p className="text-xs font-semibold">Loading warehouse stock alerts...</p>
            </div>
          ) : items.length === 0 ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2 text-center">
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <p className="text-sm font-bold text-slate-800">
                {isOutTab
                  ? "No Out of Stock Items!"
                  : "No Low Stock Items!"}
              </p>
              <p className="text-xs text-slate-500">
                {isOutTab
                  ? "All warehouse stock entries currently have inventory available."
                  : "All warehouse stock entries are above their reorder levels."}
              </p>
            </div>
          ) : (
            items.map((inv) => {
              const product = inv.product || inv.variant?.product || null;
              const productName = product?.name || inv.sku || "Product";
              const variantLabel = inv.variant?.name || null;
              const sku = inv.variant?.sku || product?.sku || inv.sku || "N/A";
              const img = getProductImage(product);
              const warehouseName =
                inv.warehouse?.name || inv.warehouse?.code || "Warehouse";
              const avail = Number(inv.availableQuantity ?? inv.quantity ?? 0);
              const reorderLevel = inv.reorderLevel ?? 10;
              const productId = product?.id || inv.productId;

              return (
                <div
                  key={inv.id}
                  className={`flex items-center justify-between gap-3 p-3 rounded-xl border transition-colors ${
                    isOutTab
                      ? "bg-rose-50/50 border-rose-200 hover:bg-rose-50"
                      : "bg-amber-50/50 border-amber-200 hover:bg-amber-50"
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={img}
                      alt={productName}
                      onError={(e) => {
                        e.currentTarget.src = FALLBACK_IMG;
                      }}
                      className="w-11 h-11 rounded-lg object-cover border border-slate-200 bg-white shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 truncate">
                        {productName}
                        {variantLabel && (
                          <span className="ml-1.5 text-xs font-semibold text-purple-700">
                            ({variantLabel})
                          </span>
                        )}
                      </p>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 mt-0.5">
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-bold">
                          <Warehouse className="w-3 h-3 text-slate-500" />
                          {warehouseName}
                        </span>
                        <span className="font-mono font-semibold text-slate-600">
                          {sku}
                        </span>
                        {!isOutTab && (
                          <span className="text-amber-700 font-medium">
                            Reorder at ≤{reorderLevel}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-extrabold border whitespace-nowrap shadow-xs ${
                        isOutTab
                          ? "bg-rose-600 text-white border-rose-700 animate-blink-danger"
                          : "bg-amber-500 text-white border-amber-600 animate-blink-warning"
                      }`}
                    >
                      <span className="relative flex h-2 w-2">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-75" />
                        <span className="relative inline-flex rounded-full h-2 w-2 bg-white" />
                      </span>
                      {isOutTab ? "0 left" : `${avail} left`}
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <Link
            to={ROUTES.ADMIN.INVENTORY}
            onClick={onClose}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[#006B3C] hover:underline transition-colors"
          >
            <Boxes className="w-4 h-4" />
            <span>Open Inventory &amp; Transfer Stock</span>
          </Link>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              Close
            </button>
            <Link
              to={ROUTES.ADMIN.PRODUCTS}
              onClick={onClose}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#006B3C] hover:bg-[#005530] text-white text-xs font-bold shadow-xs transition-colors"
            >
              <span>Manage Products</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

export default StockAlertModal;
