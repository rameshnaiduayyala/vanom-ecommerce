import React, { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Building2, FileText, Plus, Receipt, ShoppingCart, Trash2 } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Api } from "@/services/api/api-client.js";
import { ProductSearchableDropdown } from "@/components/common/ProductSearchableDropdown.jsx";
import { Button } from "@/components/ui/Button.jsx";
import { toast } from "@/components/ui/Toast.jsx";
import { formatPrice } from "@/utils/formatters.js";

const inputClass = "w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100";
const labelClass = "mb-1.5 block text-[11px] font-bold uppercase tracking-wide text-slate-500";
const emptyItem = () => ({ productId: "", variantId: "", quantity: 1 });

function listItems(response) {
  if (Array.isArray(response)) return response;
  return response?.items || response?.data || [];
}

function getPrice(product, variant, countryCode, quantity) {
  const prices = variant?.countryPrices || product?.countryPrices || [];
  const country = prices.find((entry) => entry.countryCode?.toUpperCase() === countryCode);
  const tiers = country?.tiers || [];
  const tier = tiers.filter((entry) => quantity >= entry.minQuantity && (!entry.maxQuantity || quantity <= entry.maxQuantity)).sort((a, b) => b.minQuantity - a.minQuantity)[0];
  return Number(tier?.price ?? country?.unitPrice ?? 0);
}

function variantLabel(variant) {
  if (!variant) return "Standard product";
  return variant.name || (variant.weight ? `${variant.weight} ${variant.weightUnit || "kg"}` : variant.sku || "Variant");
}

export function AdminCreateBulkOrderPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [businessId, setBusinessId] = useState("");
  const [countryCode, setCountryCode] = useState("US");
  const [paymentStatus, setPaymentStatus] = useState("PENDING");
  const [notes, setNotes] = useState("");
  const [address, setAddress] = useState({ contactName: "", phone: "", addressLine1: "", city: "", state: "", postalCode: "" });
  const [items, setItems] = useState([emptyItem()]);

  const { data: businessesResponse, isLoading: businessesLoading } = useQuery({ queryKey: ["admin-bulk-businesses-create"], queryFn: () => Api.b2b.listAdminBusinesses({ limit: 500, status: "APPROVED" }) });
  const { data: productsResponse, isLoading: productsLoading } = useQuery({ queryKey: ["admin-bulk-products-create"], queryFn: () => Api.b2b.getBulkProducts() });
  const businesses = useMemo(() => listItems(businessesResponse), [businessesResponse]);
  const products = useMemo(() => listItems(productsResponse), [productsResponse]);
  const selectedBusiness = businesses.find((business) => business.id === businessId);

  const lines = useMemo(() => items.map((item) => {
    const product = products.find((entry) => entry.id === item.productId);
    const variant = product?.variants?.find((entry) => entry.id === item.variantId);
    const quantity = Number(item.quantity) || 0;
    const unitPrice = getPrice(product, variant, countryCode, quantity);
    return { ...item, product, variant, quantity, unitPrice, total: unitPrice * quantity };
  }), [items, products, countryCode]);
  const subtotal = lines.reduce((sum, line) => sum + line.total, 0);

  const createMutation = useMutation({
    mutationFn: (payload) => Api.b2b.createAdminBulkOrder(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-b2b-bulk-orders"] });
      toast.success("Bulk Order Created", "Manual B2B order created successfully.");
      navigate("/admin/bulk-orders");
    },
    onError: (error) => toast.error("Order Creation Failed", error?.message || "Unable to create bulk order.")
  });

  const updateItem = (index, changes) => setItems((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, ...changes } : item));
  const updateAddress = (field, value) => setAddress((current) => ({ ...current, [field]: value }));

  const handleSubmit = (event) => {
    event.preventDefault();
    if (!businessId || items.some((item) => !item.productId || !item.quantity || (products.find((product) => product.id === item.productId)?.variants?.length > 0 && !item.variantId))) {
      toast.error("Missing Order Details", "Select a business, product, and weight/variant for every line.");
      return;
    }
    createMutation.mutate({
      businessId, countryCode, paymentStatus, notes,
      shippingAddress: { ...address, countryCode },
      items: items.map(({ productId, variantId, quantity }) => ({ productId, variantId: variantId || null, quantity: Number(quantity) }))
    });
  };

  return <form onSubmit={handleSubmit} className="min-h-full min-w-0 space-y-4 pb-6 sm:space-y-6 sm:pb-8">
    <div className="flex min-w-0 flex-col gap-3 border-b border-slate-200 pb-4 md:flex-row md:items-center md:justify-between">
      <div className="flex min-w-0 items-center gap-2.5"><button type="button" onClick={() => navigate("/admin/bulk-orders")} className="shrink-0 rounded-lg border border-slate-200 bg-white p-2 text-slate-500 hover:bg-slate-50"><ArrowLeft className="h-4 w-4" /></button><div className="min-w-0"><p className="text-[10px] font-bold uppercase tracking-widest text-emerald-700">B2B Wholesale</p><h1 className="truncate text-xl font-black text-slate-900 sm:text-2xl">Create Manual Bulk Order</h1></div></div>
      <div className="flex w-full gap-2 sm:w-auto"><Button type="button" variant="outline" onClick={() => navigate("/admin/bulk-orders")} className="flex-1 sm:flex-none">Cancel</Button><Button type="submit" isLoading={createMutation.isPending} className="flex-1 bg-emerald-700 hover:bg-emerald-800 sm:flex-none"><Receipt className="h-4 w-4" /> Create Order</Button></div>
    </div>

    <div className="grid min-w-0 grid-cols-1 items-start gap-4 lg:gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0 space-y-4 sm:space-y-6">
        <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"><div className="mb-3 flex items-center gap-2"><Building2 className="h-4 w-4 text-emerald-700" /><h2 className="font-bold text-slate-900">Business Account</h2></div><select value={businessId} onChange={(event) => setBusinessId(event.target.value)} disabled={businessesLoading} className={inputClass}><option value="">{businessesLoading ? "Loading approved businesses..." : "Select approved business"}</option>{businesses.map((business) => <option key={business.id} value={business.id}>{business.businessName} — {business.businessEmail}</option>)}</select>{selectedBusiness && <p className="mt-2 text-xs text-slate-500">Contact: {selectedBusiness.contactPersonName} · {selectedBusiness.businessPhone}</p>}</section>

        <section className="min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"><div className="mb-3 flex items-center justify-between"><div className="flex items-center gap-2"><ShoppingCart className="h-4 w-4 text-emerald-700" /><h2 className="font-bold text-slate-900">Order Lines</h2></div><button type="button" onClick={() => setItems((current) => [...current, emptyItem()])} className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-emerald-700"><Plus className="h-4 w-4" /> Add item</button></div><div className="hidden grid-cols-[minmax(0,1.3fr)_minmax(150px,1fr)_72px_100px_105px_36px] gap-2 border-b border-slate-100 px-2 pb-2 text-[10px] font-bold uppercase tracking-wide text-slate-400 lg:grid"><span>Product</span><span>Weight / Variant</span><span>Qty</span><span>Unit Price</span><span>Line Total</span><span /></div><div className="space-y-3">{items.map((item, index) => { const line = lines[index]; const variants = line.product?.variants?.filter((variant) => variant.isActive !== false) || []; return <div key={index} className="grid min-w-0 grid-cols-1 items-end gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3 lg:grid-cols-[minmax(0,1.3fr)_minmax(150px,1fr)_72px_100px_105px_36px]"><div><label className={labelClass}>Product</label><ProductSearchableDropdown value={item.productId} products={products} onChange={(value) => updateItem(index, { productId: value, variantId: "" })} placeholder={productsLoading ? "Loading products..." : "Select bulk product"} searchPlaceholder="Search product or SKU..." showImage={false} showPrice={false} showSku showCategory={false} disabled={productsLoading} portal size="md" className="w-full" /></div><div><label className={labelClass}>Weight / Variant</label><select value={item.variantId} disabled={!line.product || variants.length === 0} onChange={(event) => updateItem(index, { variantId: event.target.value })} className={inputClass}><option value="">{!line.product ? "Select product first" : variants.length ? "Select weight / variant" : "Standard product"}</option>{variants.map((variant) => <option key={variant.id} value={variant.id}>{variantLabel(variant)} · {variant.sku}</option>)}</select></div><div><label className={labelClass}>Qty</label><input type="number" min="1" value={item.quantity} onChange={(event) => updateItem(index, { quantity: Math.max(1, Number(event.target.value) || 1) })} className={`${inputClass} text-center font-bold`} /></div><div><label className={labelClass}>Unit Price</label><p className="rounded-lg bg-white px-2 py-3 text-center text-xs font-bold text-slate-700">{line.product ? formatPrice(line.unitPrice, countryCode === "IN" ? "INR" : "USD") : "—"}</p></div><div><label className={labelClass}>Line Total</label><p className="rounded-lg bg-white px-2 py-3 text-center text-xs font-black text-emerald-700">{line.product ? formatPrice(line.total, countryCode === "IN" ? "INR" : "USD") : "—"}</p></div><button type="button" onClick={() => setItems((current) => current.length === 1 ? current : current.filter((_, itemIndex) => itemIndex !== index))} className="flex h-[42px] items-center justify-center rounded-lg border border-rose-200 bg-white text-rose-600 hover:bg-rose-50"><Trash2 className="h-4 w-4" /></button></div>; })}</div></section>

        <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"><div className="mb-3 flex items-center gap-2"><FileText className="h-4 w-4 text-emerald-700" /><h2 className="font-bold text-slate-900">Delivery Address</h2></div><div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{[["contactName", "Contact name"], ["phone", "Phone"], ["addressLine1", "Address"], ["city", "City"], ["state", "State"], ["postalCode", "Postal code"]].map(([field, placeholder]) => <input key={field} value={address[field]} onChange={(event) => updateAddress(field, event.target.value)} placeholder={placeholder} className={`${inputClass} ${field === "addressLine1" ? "sm:col-span-2" : ""}`} />)}<select value={countryCode} onChange={(event) => setCountryCode(event.target.value)} className={inputClass}><option value="US">United States (USD)</option><option value="IN">India (INR)</option><option value="CA">Canada (USD)</option><option value="GB">United Kingdom (USD)</option></select></div></section>
      </div>
      <aside className="min-w-0 space-y-4 xl:sticky xl:top-5"><section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"><label className={labelClass}>Payment Status</label><select value={paymentStatus} onChange={(event) => setPaymentStatus(event.target.value)} className={inputClass}><option value="PENDING">Pending</option><option value="PAID">Paid</option></select></section><section className="min-w-0 rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4 shadow-sm sm:p-5"><h2 className="mb-4 font-bold text-slate-900">Order Summary</h2><div className="mb-4 rounded-xl border border-emerald-100 bg-white p-3"><p className="flex justify-between text-sm text-slate-600"><span>Line items</span><strong>{lines.filter((line) => line.product).length}</strong></p><p className="mt-2 flex justify-between text-sm text-slate-600"><span>Total units</span><strong>{lines.reduce((sum, line) => sum + line.quantity, 0)}</strong></p></div><div className="flex items-center justify-between border-t border-emerald-200 pt-3 text-base font-black text-slate-900"><span>Estimated subtotal</span><span>{formatPrice(subtotal, countryCode === "IN" ? "INR" : "USD")}</span></div><p className="mt-3 text-[11px] text-slate-500">Final wholesale price, freight, tax, and stock are recalculated by the server.</p><label className={`${labelClass} mt-4`}>Order Notes</label><textarea value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="PO reference or handling instructions" rows="3" className={inputClass} /></section></aside>
    </div>
  </form>;
}

export default AdminCreateBulkOrderPage;
