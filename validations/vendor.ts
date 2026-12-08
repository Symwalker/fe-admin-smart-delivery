import { z } from "zod";
import {
  ORDER_TOTAL_COD_ISSUE,
  orderTotalField,
  orderTotalMatchesPayment,
  pkMobile,
} from "./field-contracts";

// ─── Vendor order create schema ──────────────────────────────────────────────
// Matches the POST /api/v1/vendor/orders body contract.

export const createVendorOrderSchema = z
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
    // Area-rate-card contract: optional customer area (display form). Server
    // recomputes the fare from the vendor's card; client shows a preview only.
    customerArea: z.string().trim().max(160).optional(),
    deliveryNotes: z.string().optional(),
    // #7 — optional vendor-supplied order number (their own POS/reference).
    vendorOrderNo: z.string().max(80).optional(),
    // WS4b — scanned delivery invoice (uploaded mediaUrl). POST /vendor/orders
    // whitelists receiptUrl; the page uploads via the existing /chat/upload and
    // attaches the returned URL here. Optional — a no-invoice order stays valid.
    receiptUrl: z.string().optional(),
    customerLat: z.coerce.number().optional(),
    customerLng: z.coerce.number().optional(),
  })
  .refine(orderTotalMatchesPayment, ORDER_TOTAL_COD_ISSUE);

export type CreateVendorOrderValues = z.infer<typeof createVendorOrderSchema>;
