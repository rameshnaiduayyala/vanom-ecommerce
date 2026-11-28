import * as controller from "./admin.controller.js";
import { authenticate, authorize } from "../../common/guards/auth.guard.js";
import * as orderController from "../orders/order.controller.js";

export async function adminRoutes(fastify) {
  fastify.post("/admin/orders", {
    preHandler: [authenticate, authorize("SUPERADMIN")],
    schema: {
      body: {
        type: "object",
        required: ["shippingAddress", "items"],
        additionalProperties: true,
        properties: {
          customerId: { type: "string", minLength: 1 },
          newCustomer: {
            type: "object",
            properties: {
              email: { type: "string", format: "email" },
              firstName: { type: "string", maxLength: 100 },
              lastName: { type: "string", maxLength: 100 },
              phone: { type: "string", maxLength: 50 }
            }
          },
          status: { type: "string", enum: ["PENDING_PAYMENT", "CONFIRMED", "PROCESSING"] },
          countryId: { type: "string" },
          currencyCode: { type: "string" },
          shippingCharges: { type: "number", minimum: 0 },
          tax: { type: "number", minimum: 0 },
          discount: { type: "number", minimum: 0 },
          shippingAddress: { type: "object", required: ["addressLine1", "city", "postalCode", "countryCode"] },
          billingAddress: { type: "object" },
          items: {
            type: "array",
            minItems: 1,
            items: {
              type: "object",
              required: ["productId", "quantity"],
              properties: {
                productId: { type: "string", minLength: 1 },
                variantId: { type: ["string", "null"] },
                quantity: { type: "integer", minimum: 1 }
              }
            }
          }
        }
      }
    }
  }, orderController.createAdminOrder);

  fastify.get("/admin/metrics", {
    preHandler: [authenticate, authorize("SUPERADMIN")]
  }, controller.getMetrics);

  fastify.get("/admin/reports", {
    preHandler: [authenticate, authorize("SUPERADMIN")]
  }, controller.getReports);

  fastify.get("/admin/reports/profit-loss", {
    preHandler: [authenticate, authorize("SUPERADMIN")]
  }, controller.getProfitLoss);

  fastify.get("/admin/audit-logs", {
    preHandler: [authenticate, authorize("SUPERADMIN")]
  }, controller.getAuditLogs);

  fastify.get("/admin/payments", {
    preHandler: [authenticate, authorize("SUPERADMIN")]
  }, controller.getPayments);

  fastify.get("/admin/inventory", {
    preHandler: [authenticate, authorize("SUPERADMIN")]
  }, controller.getInventory);

  fastify.get("/admin/quotes", {
    preHandler: [authenticate, authorize("SUPERADMIN")]
  }, controller.getQuotes);
}
