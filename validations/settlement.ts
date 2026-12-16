import { z } from "zod";

// ─── Conflict resolution ─────────────────────────────────────────────────────

export const conflictResolveSchema = z.object({
  resolution: z.enum(["admin_paid", "vendor_paid", "rider_paid"]),
  reason: z.string().max(500, "Reason cannot exceed 500 characters").optional(),
});

export type ConflictResolveFormValues = z.infer<typeof conflictResolveSchema>;

// ─── Reveal masked PIN (Settlement v2, admin only) ────────────────────────────

export const revealPinSchema = z.object({
  password: z.string().min(1, "Password is required"),
});

export type RevealPinFormValues = z.infer<typeof revealPinSchema>;

// ─── Wallet top-up approval / rejection ──────────────────────────────────────

export const topupApproveSchema = z.object({
  note: z.string().max(500, "Note cannot exceed 500 characters").optional(),
});

export const topupRejectSchema = z.object({
  reason: z.string().max(500, "Reason cannot exceed 500 characters").optional(),
});

export type TopupApproveFormValues = z.infer<typeof topupApproveSchema>;
export type TopupRejectFormValues = z.infer<typeof topupRejectSchema>;
