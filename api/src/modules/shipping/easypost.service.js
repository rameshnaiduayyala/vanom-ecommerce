import crypto from "node:crypto";
import { env } from "../../config/env.js";

const EASYPOST_API_BASE = "https://api.easypost.com/v2";

function isConfiguredKey(key) {
  return typeof key === "string" && key.trim().length > 15 && !key.includes("placeholder");
}

async function easyPostFetch(endpoint, options = {}) {
  const key = env.easyPostApiKey;
  if (!isConfiguredKey(key)) {
    throw new Error("EasyPost API key is not configured");
  }
  const response = await fetch(`${EASYPOST_API_BASE}${endpoint}`, {
    ...options,
    headers: {
      Authorization: `Basic ${Buffer.from(`${key}:`).toString("base64")}`,
      "Content-Type": "application/json",
      ...(options.headers || {})
    }
  });
  const text = await response.text();
  let data = {};
  try { data = text ? JSON.parse(text) : {}; } catch { data = { raw: text }; }
  if (!response.ok) {
    const message = data?.error?.message || data?.error?.errors?.map((e) => e.message).join(", ") || `EasyPost API error (${response.status})`;
    const error = new Error(message);
    error.status = response.status;
    error.details = data;
    throw error;
  }
  return data;
}

function toAddress(address, fallbackName = "Customer") {
  return {
    name: address.fullName || address.name || fallbackName,
    company: address.company || null,
    street1: address.addressLine1 || address.street1,
    street2: address.addressLine2 || address.street2 || null,
    city: address.city,
    state: address.state || null,
    zip: address.postalCode || address.zip,
    country: (address.countryCode || address.country || "US").toUpperCase(),
    phone: address.phone || null,
    email: address.email || null
  };
}

function toParcel(parcelInput) {
  const parcels = Array.isArray(parcelInput) ? parcelInput : [parcelInput];
  return {
    length: Math.max(...parcels.map((parcel) => Number(parcel.length || 10))),
    width: Math.max(...parcels.map((parcel) => Number(parcel.width || 8))),
    height: Math.min(36, parcels.reduce((sum, parcel) => sum + Number(parcel.height || 4), 0)),
    weight: parcels.reduce((sum, parcel) => sum + Number(parcel.weight || 1), 0)
  };
}

export const providerName = "easypost";
export const isLive = () => isConfiguredKey(env.easyPostApiKey);

export async function validateAddress(addressData) {
  if (!addressData?.addressLine1 || !addressData?.city || !addressData?.postalCode) {
    return { isValid: false, messages: [{ text: "Street address, city, and postal code are required.", code: "MissingFields" }], normalizedAddress: null };
  }
  const payload = toAddress(addressData);
  const result = await easyPostFetch("/addresses", { method: "POST", body: JSON.stringify({ address: { ...payload, verify: ["delivery"] } }) });
  const address = result.address || result;
  const errors = address.verifications?.delivery?.errors || [];
  return {
    isValid: errors.length === 0,
    validationResults: address.verifications || {},
    messages: errors.map((error) => ({ text: error.message || error.code, code: error.code })),
    normalizedAddress: {
      fullName: address.name || payload.name,
      company: address.company || payload.company,
      addressLine1: address.street1 || payload.street1,
      addressLine2: address.street2 || payload.street2,
      city: address.city || payload.city,
      state: address.state || payload.state,
      postalCode: address.zip || payload.zip,
      countryCode: (address.country || payload.country).toUpperCase(),
      phone: address.phone || payload.phone,
      email: address.email || payload.email
    }
  };
}

export async function getShippingRates({ addressFrom, addressTo, parcels = [] }) {
  const result = await easyPostFetch("/shipments", {
    method: "POST",
    body: JSON.stringify({
      shipment: {
        from_address: toAddress(addressFrom, "Warehouse Dispatch"),
        to_address: toAddress(addressTo),
        parcel: toParcel(parcels)
      }
    })
  });
  const shipment = result.shipment || result;
  const rates = (shipment.rates || []).map((rate) => ({
    id: `${shipment.id}:${rate.id}`,
    rateId: `${shipment.id}:${rate.id}`,
    carrier: rate.carrier || "Carrier",
    service: rate.service || "Standard Shipping",
    serviceLevel: rate.service || "standard",
    amount: Number(rate.rate || rate.amount || 0).toFixed(2),
    currency: (rate.currency || "USD").toUpperCase(),
    estimatedDays: rate.delivery_days ?? null,
    durationTerms: rate.delivery_date || null,
    carrierAccount: rate.carrier_account_id || null
  })).sort((a, b) => Number(a.amount) - Number(b.amount));
  return { shipmentId: shipment.id, rates, messages: [] };
}

export async function createTransaction({ rateId }) {
  if (!rateId) throw new Error("EasyPost rate ID is required to generate a shipping label.");
  const result = await easyPostFetch(`/shipments/${encodeURIComponent(rateId.split(":")[0])}/buy`, {
    method: "POST",
    body: JSON.stringify({ rate: { id: rateId.includes(":") ? rateId.split(":")[1] : rateId } })
  });
  const shipment = result.shipment || result;
  return {
    transactionId: shipment.id,
    status: shipment.status || "purchased",
    trackingNumber: shipment.tracker?.tracking_code || null,
    trackingUrl: shipment.tracker?.public_url || null,
    labelUrl: shipment.postage_label?.label_url || null,
    messages: []
  };
}

export async function getTracking(carrier, trackingNumber) {
  const result = await easyPostFetch("/trackers", {
    method: "POST",
    body: JSON.stringify({ tracker: { carrier: carrier || undefined, tracking_code: trackingNumber } })
  });
  const tracker = result.tracker || result;
  const status = (tracker.status || "unknown").toUpperCase();
  return {
    tracking_number: tracker.tracking_code,
    carrier: tracker.carrier,
    tracking_url_provider: tracker.public_url,
    eta: tracker.est_delivery_date,
    tracking_status: { status, status_details: tracker.status_detail || "Shipment in progress" },
    tracking_history: (tracker.tracking_details || []).map((entry) => ({ status: entry.status, status_details: entry.message, status_date: entry.datetime, location: entry.tracking_location }))
  };
}

export function verifyWebhook(rawBody, signature, secret = env.easyPostWebhookSecret) {
  if (!signature || !rawBody || !secret || secret.includes("placeholder")) return env.nodeEnv !== "production";
  const body = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(rawBody);
  const expectedHex = crypto.createHmac("sha256", secret).update(body).digest("hex");
  const expectedBase64 = crypto.createHmac("sha256", secret).update(body).digest("base64");
  const provided = String(signature).replace(/^HMAC\s+/i, "").trim();
  return [expectedHex, expectedBase64].some((expected) => {
    const a = Buffer.from(expected, "utf8");
    const b = Buffer.from(provided, "utf8");
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  });
}
