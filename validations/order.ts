import { z } from "zod";
import {
  ORDER_TOTAL_COD_ISSUE,
  orderTotalField,
  orderTotalMatchesPayment,
  pkMobile,
} from "./field-contracts";

// ─── Admin order create schema ───────────────────────────────────────────────
// Matches the POST /api/v1/order body contract.
// The backend derives vendorId / zoneId / pickup snapshot from the branchId —
// so only branchId + customer details + amounts are required from the form.

// ─── Cancel / Reassign reason schemas (Feature #2 — order lifecycle) ──────────
// Used by the cancel-order / reassign-order dialogs on the admin order detail page.
// Mirrors the cross-stack contract: PATCH /order/:id/cancel { reason } (required)
// and PATCH /order/:id/reassign { reason? } (optional).

export const cancelReasonSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(3, { message: "Please give at least a brief reason (min 3 characters)." })
    .max(1000, { message: "Reason must be 1000 characters or fewer." }),
});

export type CancelReasonValues = z.infer<typeof cancelReasonSchema>;

export const reassignReasonSchema = z.object({
  reason: z
    .string()
    .trim()
    .max(1000, { message: "Reason must be 1000 characters or fewer." })
    .optional(),
});

export type ReassignReasonValues = z.infer<typeof reassignReasonSchema>;

export const createAdminOrderSchema = z
  .object({
    branchId: z.string().uuid({ message: "Branch is required" }),
    customerName: z.string().min(1, { message: "Customer name is required" }),
    customerPhone: pkMobile(),
    customerAddress: z.string().min(3, { message: "Address must be at least 3 characters" }),
    orderTotal: orderTotalField(),
    // The preprocess is load-bearing: an untouched <input> submits "", and
    // z.coerce turns "" into 0 — which the backend honours as an EXPLICIT
    // operator override, silently beating the vendor's area-rate card (and the
    // pricing package) with free delivery. Blank must mean "no override".
    deliveryCharge: z.preprocess(
      (v) => (v === "" || v === null || v === undefined ? undefined : v),
      z.coerce
        .number({ error: "Delivery charge must be a number" })
        .min(0, { message: "Delivery charge cannot be negative" })
        .optional()
    ),
    paymentType: z.enum(["cod", "online"]).optional().default("cod"),
    // Area-rate-card contract: optional customer area (display form). When it
    // matches an ACTIVE vendor_area_rates row (normalized server-side), the
    // SERVER prices the delivery from the vendor's card — the client's fare
    // display is a preview only. Max 160 mirrors orders.customerArea varchar(160).
    customerArea: z.string().trim().max(160).optional(),
    deliveryNotes: z.string().optional(),
    // #7 — optional vendor-supplied order number (their own POS/reference).
    vendorOrderNo: z.string().max(80).optional(),
    // Blank must be absent — z.coerce would turn "" into 0, and (0,0) is a real
    // coordinate in the Atlantic, not "no location".
    customerLat: z.preprocess(
      (v) => (v === "" || v === null || v === undefined ? undefined : v),
      z.coerce.number().optional()
    ),
    customerLng: z.preprocess(
      (v) => (v === "" || v === null || v === undefined ? undefined : v),
      z.coerce.number().optional()
    ),
  })
  .refine(orderTotalMatchesPayment, ORDER_TOTAL_COD_ISSUE);

export type CreateAdminOrderValues = z.infer<typeof createAdminOrderSchema>;
