import React, { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2, X } from "lucide-react";
import { Api } from "@/services/api/api-client.js";
import { Button } from "@/components/ui/Button.jsx";
import { toast } from "@/components/ui/Toast.jsx";
import { ProductSearchableDropdown } from "@/components/common/ProductSearchableDropdown.jsx";

const emptyAddress = {
  fullName: "",
  phone: "",
  addressLine1: "",
  city: "",
  state: "",
  postalCode: "",
  countryCode: "US",
};

function getItems(response) {
  if (Array.isArray(response)) return response;
  return response?.items || response?.data || [];
}

export function ManualRetailOrderModal({ isOpen, onClose }) {
  const queryClient = useQueryClient();
  const [customerId, setCustomerId] = useState("");
  const [customerMode, setCustomerMode] = useState("existing");
  const [newCustomer, setNewCustomer] = useState({ firstName: "", lastName: "", email: "", phone: "" });
  const [items, setItems] = useState([{ productId: "", quantity: 1 }]);
  const [address, setAddress] = useState(emptyAddress);
  const [shippingCharges, setShippingCharges] = useState("0");
  const [tax, setTax] = useState("0");
  const [discount, setDiscount] = useState("0");

  const { data: usersResponse, isLoading: usersLoading } = useQuery({
    queryKey: ["admin-manual-order-customers"],
    queryFn: () => Api.admin.getUsers({ limit: 100, isActive: true }),
    enabled: isOpen,
  });

  const { data: productsResponse, isLoading: productsLoading } = useQuery({
    queryKey: ["admin-manual-order-products"],
    queryFn: () => Api.admin.getProductsDropdown({ limit: 1000 }),
    enabled: isOpen,
  });

  const users = useMemo(() => getItems(usersResponse), [usersResponse]);
  const products = useMemo(() => getItems(productsResponse), [productsResponse]);

  const createMutation = useMutation({
    mutationFn: (payload) => Api.admin.createManualOrder(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-retail-orders"] });
      queryClient.invalidateQueries({ queryKey: ["admin-dashboard-metrics"] });
      toast.success("Order Created", "The manual retail order was created successfully.");
      handleClose();
    },
    onError: (error) => toast.error("Order Creation Failed", error?.message || "Unable to create order."),
  });

  const handleClose = () => {
    setCustomerId("");
    setCustomerMode("existing");
    setNewCustomer({ firstName: "", lastName: "", email: "", phone: "" });
    setItems([{ productId: "", quantity: 1 }]);
    setAddress(emptyAddress);
    setShippingCharges("0");
    setTax("0");
    setDiscount("0");
    onClose();
  };

  const updateAddress = (field, value) => setAddress((current) => ({ ...current, [field]: value }));
  const updateItem = (index, field, value) => {
    setItems((current) => current.map((item, itemIndex) => (
      itemIndex === index ? { ...item, [field]: field === "quantity" ? Math.max(1, Number(value) || 1) : value } : item
    )));
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    if ((customerMode === "existing" && !customerId) || (customerMode === "new" && (!newCustomer.email || !newCustomer.firstName))) {
      toast.error("Missing Customer", customerMode === "new" ? "Enter the new customer’s name and email." : "Select an existing customer.");
      return;
    }
    if (items.some((item) => !item.productId)) {
      toast.error("Missing Items", "Select a product for every order line.");
      return;
    }
    if (!address.fullName || !address.addressLine1 || !address.city || !address.postalCode || !address.countryCode) {
      toast.error("Missing Address", "Complete the customer delivery address.");
      return;
    }

    createMutation.mutate({
      ...(customerMode === "existing" ? { customerId } : { newCustomer }),
      status: "CONFIRMED",
      currencyCode: address.countryCode === "IN" ? "INR" : "USD",
      shippingAddress: address,
      billingAddress: address,
      items,
      shippingCharges: Number(shippingCharges) || 0,
      tax: Number(tax) || 0,
      discount: Number(discount) || 0,
    });
  };

  if (!isOpen) return null;

  const inputClass = "w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 outline-none focus:border-emerald-600";
  const labelClass = "mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-500";
  const updateNewCustomer = (field, value) => setNewCustomer((current) => ({ ...current, [field]: value }));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
      <form onSubmit={handleSubmit} className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="text-lg font-black text-slate-900">Add Manual Retail Order</h2>
            <p className="mt-0.5 text-xs text-slate-500">Create a B2C order for an existing customer.</p>
          </div>
          <button type="button" onClick={handleClose} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-5 overflow-y-auto p-5">
          <div>
            <div className="mb-2 flex items-center justify-between">
              <label className={labelClass}>Customer</label>
              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1 text-[11px] font-bold">
                <button type="button" onClick={() => setCustomerMode("existing")} className={`rounded-md px-2.5 py-1 ${customerMode === "existing" ? "bg-white text-emerald-700 shadow-sm" : "text-slate-500"}`}>Existing</button>
                <button type="button" onClick={() => setCustomerMode("new")} className={`rounded-md px-2.5 py-1 ${customerMode === "new" ? "bg-white text-emerald-700 shadow-sm" : "text-slate-500"}`}>New customer</button>
              </div>
            </div>
            {customerMode === "existing" ? (
              <select value={customerId} onChange={(event) => setCustomerId(event.target.value)} className={inputClass} disabled={usersLoading}>
                <option value="">{usersLoading ? "Loading customers..." : "Select customer"}</option>
                {users.filter((user) => user.role !== "SUPERADMIN").map((user) => (
                  <option key={user.id} value={user.id}>
                    {`${user.firstName || ""} ${user.lastName || ""}`.trim() || user.email} — {user.email}
                  </option>
                ))}
              </select>
            ) : (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input value={newCustomer.firstName} onChange={(event) => updateNewCustomer("firstName", event.target.value)} placeholder="First name" className={inputClass} />
                <input value={newCustomer.lastName} onChange={(event) => updateNewCustomer("lastName", event.target.value)} placeholder="Last name" className={inputClass} />
                <input type="email" value={newCustomer.email} onChange={(event) => updateNewCustomer("email", event.target.value)} placeholder="Email address" className={inputClass} />
                <input value={newCustomer.phone} onChange={(event) => updateNewCustomer("phone", event.target.value)} placeholder="Phone (optional)" className={inputClass} />
              </div>
            )}
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <label className={labelClass}>Order Items</label>
              <button type="button" onClick={() => setItems((current) => [...current, { productId: "", quantity: 1 }])} className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 hover:text-emerald-900">
                <Plus className="h-3.5 w-3.5" /> Add item
              </button>
            </div>
            <div className="space-y-2">
              {items.map((item, index) => (
                <div key={index} className="grid grid-cols-[minmax(0,1fr)_88px_42px] items-end gap-2 rounded-xl border border-slate-200 bg-slate-50/50 p-2">
                  <div className="min-w-0">
                    <span className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-slate-400">Product</span>
                    <ProductSearchableDropdown
                      value={item.productId}
                      products={products}
                      onChange={(value) => updateItem(index, "productId", value)}
                      placeholder={productsLoading ? "Loading products..." : "Search product name or SKU"}
                      searchPlaceholder="Search product name or SKU..."
                      showImage={false}
                      showPrice
                      showSku
                      showCategory={false}
                      disabled={productsLoading}
                      portal
                      size="md"
                      className="w-full"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-slate-400">Qty</label>
                    <input type="number" min="1" value={item.quantity} onChange={(event) => updateItem(index, "quantity", event.target.value)} className={`${inputClass} h-[42px] w-full text-center font-bold`} aria-label="Quantity" />
                  </div>
                  <button type="button" onClick={() => setItems((current) => current.length === 1 ? current : current.filter((_, itemIndex) => itemIndex !== index))} className="flex h-[42px] items-center justify-center rounded-lg border border-rose-200 bg-white text-rose-600 hover:bg-rose-50" title="Remove item">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div>
            <label className={labelClass}>Delivery Address</label>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {[["fullName", "Full name"], ["phone", "Phone"], ["addressLine1", "Address"], ["city", "City"], ["state", "State"], ["postalCode", "Postal code"]].map(([field, placeholder]) => (
                <input key={field} value={address[field]} onChange={(event) => updateAddress(field, event.target.value)} placeholder={placeholder} className={`${inputClass} ${field === "addressLine1" ? "sm:col-span-2" : ""}`} />
              ))}
              <select value={address.countryCode} onChange={(event) => updateAddress("countryCode", event.target.value)} className={inputClass}>
                <option value="US">United States (USD)</option>
                <option value="IN">India (INR)</option>
                <option value="GB">United Kingdom (USD)</option>
                <option value="CA">Canada (USD)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {[["shippingCharges", "Shipping"], ["tax", "Tax"], ["discount", "Discount"]].map(([field, label]) => (
              <div key={field}>
                <label className={labelClass}>{label}</label>
                <input type="number" min="0" step="0.01" value={{ shippingCharges, tax, discount }[field]} onChange={(event) => ({ shippingCharges: setShippingCharges, tax: setTax, discount: setDiscount }[field])(event.target.value)} className={inputClass} />
              </div>
            ))}
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-4">
          <Button type="button" variant="outline" onClick={handleClose}>Cancel</Button>
          <Button type="submit" isLoading={createMutation.isPending} className="bg-emerald-700 hover:bg-emerald-800">Create Order</Button>
        </div>
      </form>
    </div>
  );
}

export default ManualRetailOrderModal;
