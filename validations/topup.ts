import { z } from "zod";

// ─── Top-up request schema ───────────────────────────────────────────────────
// Matches the POST /api/v1/wallet/topup-requests body contract. Deliberately
// the same shape as validations/withdrawal.ts: the two flows are inverses and a
// divergence in what the client considers a valid amount is a divergence in
// which requests the server rejects.
//
// The backend scopes ownerType/ownerId from the JWT, so they are NOT in this
// schema and must never be added — the body is additionalProperties:false
// precisely so "file a top-up for another vendor" is unreachable.

export const createTopupSchema = z.object({
  amount: z.coerce
    .number({ error: "Amount must be a number" })
    .positive({ message: "Amount must be greater than 0" }),
  note: z.string().max(500).optional(),
  /**
   * Vendor owners only — which branch balance to credit. Omitted resolves to
   * the vendor's single active branch server-side; a multi-branch vendor gets
   * 400 `branch_required`, which is why the form picks one before submitting.
   */
  branchId: z.string().uuid().nullable().optional(),
});

/** Raw form-field shape (what react-hook-form holds before Zod coercion). */
export type CreateTopupInput = z.input<typeof createTopupSchema>;
/** Parsed values handed to the submit handler (amount coerced to number). */
export type CreateTopupValues = z.output<typeof createTopupSchema>;
