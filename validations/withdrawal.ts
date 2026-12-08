import { z } from "zod";

// ─── Vendor withdrawal request schema ────────────────────────────────────────
// Matches the POST /api/v1/wallet/withdrawal-requests body contract.
// The backend scopes ownerType/ownerId from the JWT — only amount + the payout
// bank account are sent. The API keeps the bank fields optional (the rider app
// sends none); the vendor portal requires them because the admin pays out to
// exactly this account.

// IBAN or bare account number: 6–34 letters/digits once spaces are stripped.
// Mirrors the backend owner (helpers/payoutAccount.js) — the vendor's saved
// payout account (Add-Vendor form) pre-fills this form, so both use this rule.
export const PAYOUT_IBAN_RE = /^[A-Z0-9]{6,34}$/;

/** Spaces stripped and upper-cased so the check matches what the server stores. */
export const payoutIbanSchema = z
  .string()
  .transform((v) => v.replace(/\s+/g, "").toUpperCase())
  .pipe(
    z
      .string()
      .regex(PAYOUT_IBAN_RE, "Enter a valid IBAN or account number (6–34 letters or digits)")
  );

export const createWithdrawalSchema = z.object({
  amount: z.coerce
    .number({ error: "Amount must be a number" })
    .positive({ message: "Amount must be greater than 0" }),
  bankName: z.string().trim().min(2).max(120),
  accountTitle: z.string().trim().min(2).max(120),
  iban: payoutIbanSchema,
});

/** Raw form-field shape (what react-hook-form holds before Zod coercion). */
export type CreateWithdrawalInput = z.input<typeof createWithdrawalSchema>;
/** Parsed values handed to the submit handler (amount coerced to number). */
export type CreateWithdrawalValues = z.output<typeof createWithdrawalSchema>;
