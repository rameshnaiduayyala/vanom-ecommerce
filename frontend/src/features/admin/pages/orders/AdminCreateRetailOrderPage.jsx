import React, { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CreditCard, FileText, Plus, Receipt, ShoppingCart, Trash2, UserRound } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Api } from "@/services/api/api-client.js";
import { ProductSearchableDropdown } from "@/components/common/ProductSearchableDropdown.jsx";
import { Button } from "@/components/ui/Button.jsx";
import { toast } from "@/components/ui/Toast.jsx";
import { formatPrice } from "@/utils/formatters.js";

const emptyAddress = { fullName: "", phone: "", addressLine1: "", city: "", state: "", postalCode: "", countryCode: "US" };
const inputClass = "w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100";
const labelClass = "mb-1.5 block text-[11px] font-bold uppercase tracking-wide text-slate-500";

function getItems(response) {
  if (Array.isArray(response)) return response;
  return response?.items || response?.data || [];
}

function getProductPrice(product) {
  return Number(product?.price ?? product?.basePrice ?? product?.salePrice ?? product?.unitPrice ?? 0);
}

function getVariantLabel(variant) {
  if (!variant) return "";
  if (variant.name) return variant.name;
  if (variant.attributes && typeof variant.attributes === "object") {
    return Object.values(variant.attributes).filter(Boolean).join(" / ");
  }
  return "";
}

function getVariantPrice(variant, countryCode, product) {
  const countryPrice = variant?.countries?.find((entry) => entry.countryCode === countryCode && entry.isAvailable !== false);
  return Number(countryPrice?.price ?? variant?.price ?? getProductPrice(product));
}

export function AdminCreateRetailOrderPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [customerMode, setCustomerMode] = useState("existing");
  const [customerId, setCustomerId] = useState("");
  const [newCustomer, setNewCustomer] = useState({ firstName: "", lastName: "", email: "", phone: "" });
  const [items, setItems] = useState([{ selectionId: "", productId: "", variantId: null, selectedItem: null, selectedVariant: null, quantity: 1 }]);
  const [address, setAddress] = useState(emptyAddress);
  const [shippingCharges, setShippingCharges] = useState("");
  const [tax, setTax] = useState("");
  const [discount, setDiscount] = useState("");
  const [paymentStatus, setPaymentStatus] = useState("PENDING");
  const [paymentMethod, setPaymentMethod] = useState("CARD");

  const { data: usersResponse, isLoading: usersLoading } = useQuery({
    queryKey: ["admin-manual-order-customers"],
    queryFn: () => Api.admin.getUsers({ limit: 100, isActive: true })
  });
  const { data: productsResponse, isLoading: productsLoading } = useQuery({
    queryKey: ["admin-manual-order-products"],
    queryFn: () => Api.admin.getProductsDropdown({ limit: 1000 })
  });
  const users = useMemo(() => getItems(usersResponse), [usersResponse]);
  const products = useMemo(() => getItems(productsResponse), [productsResponse]);

  const summary = useMemo(() => {
    const lineItems = items.map((item) => {
      const product = products.find((candidate) => candidate.id === item.productId);
      const quantity = Number(item.quantity || 0);
      const variant = item.selectedVariant || item.selectedItem?.raw || null;
      const unitPrice = getVariantPrice(variant, address.countryCode, product);
      return { ...item, product, variant, variantLabel: getVariantLabel(variant), quantity, unitPrice, lineTotal: unitPrice * quantity };
    });
    const subtotal = lineItems.reduce((sum, item) => sum + item.lineTotal, 0);
    const shipping = Number(shippingCharges) || 0;
    const taxValue = Number(tax) || 0;
    const discountValue = Number(discount) || 0;
    return { lineItems, subtotal, shipping, tax: taxValue, discount: discountValue, total: Math.max(0, subtotal + shipping + taxValue - discountValue) };
  }, [items, products, address.countryCode, shippingCharges, tax, discount]);

  const createMutation = useMutation({
    mutationFn: (payload) => Api.admin.createManualOrder(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-retail-orders"] });
      queryClient.invalidateQueries({ queryKey: ["admin-dashboard-metrics"] });
      toast.success("Order Created", "The B2C retail order was created successfully.");
      navigate("/admin/retail-orders");
    },
    onError: (error) => toast.error("Order Creation Failed", error?.message || "Unable to create order.")
  });

  const updateItem = (index, field, value) => setItems((current) => current.map((item, itemIndex) => itemIndex === index
    ? { ...item, [field]: field === "quantity" ? Math.max(1, Number(value) || 1) : value }
    : item));
  const updateAddress = (field, value) => setAddress((current) => ({ ...current, [field]: value }));
  const updateNewCustomer = (field, value) => setNewCustomer((current) => ({ ...current, [field]: value }));

  const handleSubmit = (event) => {
    event.preventDefault();
    if ((customerMode === "existing" && !customerId) || (customerMode === "new" && (!newCustomer.email || !newCustomer.firstName))) {
      toast.error("Missing Customer", "Select an existing customer or enter the new customer name and email.");
      return;
    }
    if (items.some((item) => !item.productId || (products.find((product) => product.id === item.productId)?.variants?.length > 0 && !item.variantId))) {
      toast.error("Missing Items", "Select a product for every order line.");
      return;
    }
    if (!address.fullName || !address.phone || !address.addressLine1 || !address.city || !address.postalCode) {
      toast.error("Missing Address", "Complete the customer delivery address.");
      return;
    }
    createMutation.mutate({
      ...(customerMode === "existing" ? { customerId } : { newCustomer }),
      status: paymentStatus === "PENDING" ? "PENDING_PAYMENT" : "CONFIRMED",
      paymentStatus,
      paymentMethod,
      currencyCode: address.countryCode === "IN" ? "INR" : "USD",
      shippingAddress: address,
      billingAddress: address,
      items: items.map(({ productId, variantId, quantity }) => ({ productId, variantId, quantity })),
      shippingCharges: summary.shipping,
      tax: summary.tax,
      discount: summary.discount
    });
  };

  return (
    <form onSubmit={handleSubmit} className="min-h-full min-w-0 space-y-4 pb-6 sm:space-y-6 sm:pb-8">
      <div className="flex min-w-0 flex-col gap-3 border-b border-slate-200 pb-4 sm:gap-4 sm:pb-5 md:flex-row md:items-center md:justify-between">
        <div className="flex min-w-0 items-start gap-2.5 sm:items-center sm:gap-3">
          <button type="button" onClick={() => navigate("/admin/retail-orders")} className="mt-0.5 shrink-0 rounded-lg border border-slate-200 bg-white p-2 text-slate-500 hover:bg-slate-50 sm:mt-0"><ArrowLeft className="h-4 w-4" /></button>
          <div className="min-w-0"><p className="text-[10px] font-bold uppercase tracking-widest text-emerald-700 sm:text-xs">B2C Retail</p><h1 className="truncate text-xl font-black text-slate-900 sm:text-2xl">Create Retail Order</h1><p className="mt-1 text-xs text-slate-500">Create a customer order with payment and delivery details.</p></div>
        </div>
        <div className="flex w-full gap-2 sm:w-auto"><Button type="button" variant="outline" onClick={() => navigate("/admin/retail-orders")} className="flex-1 sm:flex-none">Cancel</Button><Button type="submit" isLoading={createMutation.isPending} className="flex-1 bg-emerald-700 hover:bg-emerald-800 sm:flex-none"><Receipt className="h-4 w-4" /> Create Order</Button></div>
      </div>

      <div className="grid min-w-0 grid-cols-1 items-start gap-4 lg:gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-6">
          <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
            <div className="mb-4 flex items-center gap-2"><UserRound className="h-4 w-4 text-emerald-700" /><h2 className="font-bold text-slate-900">Customer</h2></div>
            <div className="mb-4 inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1 text-xs font-bold"><button type="button" onClick={() => setCustomerMode("existing")} className={`rounded-md px-3 py-1.5 ${customerMode === "existing" ? "bg-white text-emerald-700 shadow-sm" : "text-slate-500"}`}>Existing customer</button><button type="button" onClick={() => setCustomerMode("new")} className={`rounded-md px-3 py-1.5 ${customerMode === "new" ? "bg-white text-emerald-700 shadow-sm" : "text-slate-500"}`}>New customer</button></div>
            {customerMode === "existing" ? <select value={customerId} onChange={(event) => setCustomerId(event.target.value)} className={inputClass} disabled={usersLoading}><option value="">{usersLoading ? "Loading customers..." : "Select customer"}</option>{users.filter((user) => user.role !== "SUPERADMIN").map((user) => <option key={user.id} value={user.id}>{`${user.firstName || ""} ${user.lastName || ""}`.trim() || user.email} — {user.email}</option>)}</select> : <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{[["firstName", "First name"], ["lastName", "Last name"], ["email", "Email address"], ["phone", "Phone"]].map(([field, placeholder]) => <input key={field} type={field === "email" ? "email" : "text"} value={newCustomer[field]} onChange={(event) => updateNewCustomer(field, event.target.value)} placeholder={placeholder} className={inputClass} />)}</div>}
          </section>

          <section className="min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
            <div className="mb-3 flex items-center justify-between sm:mb-4"><div className="flex items-center gap-2"><ShoppingCart className="h-4 w-4 text-emerald-700" /><h2 className="font-bold text-slate-900">Order Items</h2></div><button type="button" onClick={() => setItems((current) => [...current, { selectionId: "", productId: "", variantId: null, selectedItem: null, selectedVariant: null, quantity: 1 }])} className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-emerald-700"><Plus className="h-4 w-4" /> Add item</button></div>
            <div className="hidden grid-cols-[minmax(0,1.35fr)_minmax(145px,1fr)_72px_96px_100px_36px] gap-2 border-b border-slate-100 px-2 pb-2 text-[10px] font-bold uppercase tracking-wide text-slate-400 lg:grid xl:gap-3"><span>Product</span><span>Weight</span><span>Qty</span><span>Unit Price</span><span>Line Total</span><span /></div>
            <div className="space-y-3">
              {items.map((item, index) => {
                const product = products.find((candidate) => candidate.id === item.productId);
                const variants = Array.isArray(product?.variants) ? product.variants.filter((variant) => variant.isActive !== false) : [];
                const variant = item.selectedVariant;
                const unitPrice = getVariantPrice(variant, address.countryCode, product);
                return <div key={index} className="grid min-w-0 grid-cols-1 items-end gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3 lg:grid-cols-[minmax(0,1.35fr)_minmax(145px,1fr)_72px_96px_100px_36px] xl:gap-3">
                  <div><label className={labelClass}>Product</label><ProductSearchableDropdown value={item.selectionId} products={products} onChange={(value, selectedItem) => setItems((current) => current.map((entry, itemIndex) => itemIndex === index ? { ...entry, selectionId: value, productId: selectedItem?.productId || value, variantId: null, selectedItem: selectedItem || null, selectedVariant: null } : entry))} placeholder={productsLoading ? "Loading products..." : "Select product"} searchPlaceholder="Search product or SKU..." showImage={false} showPrice={false} showSku showCategory={false} disabled={productsLoading} portal size="md" className="w-full" /></div>
                  <div><label className={labelClass}>Weight</label><select value={item.variantId || ""} onChange={(event) => { const selectedVariant = variants.find((candidate) => candidate.id === event.target.value) || null; setItems((current) => current.map((entry, itemIndex) => itemIndex === index ? { ...entry, variantId: selectedVariant?.id || null, selectedVariant } : entry)); }} disabled={!product || variants.length === 0} className={inputClass}><option value="">{!product ? "Select product first" : variants.length ? "Select weight / variant" : "Standard product"}</option>{variants.map((variantOption) => <option key={variantOption.id} value={variantOption.id}>{getVariantLabel(variantOption) || `${variantOption.weight || ""} ${variantOption.weightUnit || ""}`.trim()}{variantOption.sku ? ` · ${variantOption.sku}` : ""}</option>)}</select></div>
                  <div><label className={labelClass}>Qty</label><input type="number" min="1" value={item.quantity} onChange={(event) => updateItem(index, "quantity", event.target.value)} className={`${inputClass} text-center font-bold`} /></div>
                  <div><label className={labelClass}>Unit Price</label><p className="rounded-lg bg-white px-2 py-3 text-center text-xs font-bold text-slate-700">{product ? formatPrice(unitPrice, address.countryCode === "IN" ? "INR" : "USD") : "—"}</p></div>
                  <div><label className={labelClass}>Line Total</label><p className="rounded-lg bg-white px-2 py-3 text-center text-xs font-black text-emerald-700">{product ? formatPrice(unitPrice * Number(item.quantity || 0), address.countryCode === "IN" ? "INR" : "USD") : "—"}</p></div>
                  <button type="button" onClick={() => setItems((current) => current.length === 1 ? current : current.filter((_, itemIndex) => itemIndex !== index))} className="flex h-[42px] items-center justify-center rounded-lg border border-rose-200 bg-white text-rose-600 hover:bg-rose-50"><Trash2 className="h-4 w-4" /></button>
                </div>;
              })}
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><div className="mb-4 flex items-center gap-2"><FileText className="h-4 w-4 text-emerald-700" /><h2 className="font-bold text-slate-900">Delivery Address</h2></div><div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{[["fullName", "Full name"], ["phone", "Phone"], ["addressLine1", "Address"], ["city", "City"], ["state", "State"], ["postalCode", "Postal code"]].map(([field, placeholder]) => <input key={field} value={address[field]} onChange={(event) => updateAddress(field, event.target.value)} placeholder={placeholder} className={`${inputClass} ${field === "addressLine1" ? "sm:col-span-2" : ""}`} />)}<select value={address.countryCode} onChange={(event) => updateAddress("countryCode", event.target.value)} className={inputClass}><option value="US">United States (USD)</option><option value="IN">India (INR)</option><option value="GB">United Kingdom (USD)</option><option value="CA">Canada (USD)</option></select></div></section>
        </div>

        <aside className="min-w-0 space-y-4 xl:sticky xl:top-5 xl:space-y-5">
          <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
            <div className="mb-4 flex items-center gap-2"><CreditCard className="h-4 w-4 text-emerald-700" /><h2 className="font-bold text-slate-900">Payment</h2></div>
            <label className={labelClass}>Payment Status</label>
            <select value={paymentStatus} onChange={(event) => setPaymentStatus(event.target.value)} className={`${inputClass} mb-4`}><option value="PAID">Paid</option><option value="PENDING">Pending</option><option value="COP">COP</option></select>
            <label className={labelClass}>Payment Method</label>
            <select value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)} className={inputClass}><option value="CARD">Card</option><option value="RAZORPAY">Razorpay</option><option value="PAYPAL">PayPal</option><option value="BANK_TRANSFER">Bank transfer</option><option value="COD">Cash on delivery</option><option value="CASH">Cash</option></select>
          </section>
          <section className="min-w-0 rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4 shadow-sm sm:p-5">
            <div className="mb-3 flex items-center justify-between sm:mb-4"><h2 className="font-bold text-slate-900">Order Summary</h2><span className="rounded-full bg-white px-2 py-1 text-[10px] font-bold text-emerald-700">{summary.lineItems.filter((item) => item.product).length} line items</span></div>
            <div className="mb-4 rounded-xl border border-emerald-100 bg-white p-3">
              {summary.lineItems.some((item) => item.product) ? summary.lineItems.filter((item) => item.product).map((item, index) => (
                <div key={`${item.product.id}-${index}`} className="border-b border-slate-100 py-3 last:border-0 first:pt-0 last:pb-0">
                  <div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="truncate text-xs font-bold text-slate-800">{item.product.name || item.product.productName || "Product"}</p>{item.variantLabel && <p className="mt-1 text-[10px] font-bold text-emerald-700">Variant: {item.variantLabel}</p>}{item.variant?.weight && <p className="mt-0.5 text-[10px] text-slate-500">Weight: {item.variant.weight} {item.variant.weightUnit || "lb"}</p>}<p className="mt-1 text-[10px] text-slate-500">SKU: {item.variant?.sku || item.product.sku || "N/A"}</p></div><span className="shrink-0 text-xs font-black text-slate-900">{formatPrice(item.lineTotal, address.countryCode === "IN" ? "INR" : "USD")}</span></div>
                  <div className="mt-2 flex justify-between text-[11px] text-slate-500"><span>{item.quantity} × {formatPrice(item.unitPrice, address.countryCode === "IN" ? "INR" : "USD")}</span><span>Qty: {item.quantity}</span></div>
                </div>
              )) : <p className="py-3 text-center text-xs text-slate-400">Select products to see item details.</p>}
            </div>
            <div className="space-y-2 text-sm"><div className="flex justify-between text-slate-600"><span>Subtotal</span><span>{formatPrice(summary.subtotal, address.countryCode === "IN" ? "INR" : "USD")}</span></div><div className="flex justify-between text-slate-600"><span>Shipping</span><span>{formatPrice(summary.shipping, address.countryCode === "IN" ? "INR" : "USD")}</span></div><div className="flex justify-between text-slate-600"><span>Tax</span><span>{formatPrice(summary.tax, address.countryCode === "IN" ? "INR" : "USD")}</span></div><div className="flex justify-between text-slate-600"><span>Discount</span><span className="text-rose-600">-{formatPrice(summary.discount, address.countryCode === "IN" ? "INR" : "USD")}</span></div><div className="grid grid-cols-3 gap-2 border-t border-emerald-200 pt-3"><input type="number" min="0" step="0.01" value={shippingCharges} onChange={(event) => setShippingCharges(event.target.value)} placeholder="Shipping" className={inputClass} /><input type="number" min="0" step="0.01" value={tax} onChange={(event) => setTax(event.target.value)} placeholder="Tax" className={inputClass} /><input type="number" min="0" step="0.01" value={discount} onChange={(event) => setDiscount(event.target.value)} placeholder="Discount" className={inputClass} /></div><div className="flex items-center justify-between pt-2 text-base font-black text-slate-900"><span>Grand Total</span><span>{formatPrice(summary.total, address.countryCode === "IN" ? "INR" : "USD")}</span></div></div>
            <div className="mt-4 space-y-1 border-t border-emerald-200 pt-3 text-[11px] text-slate-500"><p><strong>Payment:</strong> {paymentStatus} · {paymentMethod.replace(/_/g, " ")}</p><p><strong>Currency:</strong> {address.countryCode === "IN" ? "INR" : "USD"}</p></div>
            <p className="mt-4 text-[11px] text-slate-500">Prices are recalculated by the server when the order is submitted.</p>
          </section>
        </aside>
      </div>
    </form>
  );
}

export default AdminCreateRetailOrderPage;
