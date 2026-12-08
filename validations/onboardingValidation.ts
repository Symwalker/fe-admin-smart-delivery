import { z } from "zod";
import { riderZoneIdsSchema } from "./adminValidation";
import { pkMobile } from "./field-contracts";

// ─── Rider Onboarding / Verification (Phase-5 #9) ──────────────────────────────
// Schemas back the admin onboarding flow against the fixed cross-stack contract:
//   POST /api/v1/admin/onboarding/issue-pin   { phone }
//   POST /api/v1/admin/onboarding/:id/approve { password, category?, zoneIds?, email }
//   POST /api/v1/admin/onboarding/:id/reject  { reason }

// Issue an onboarding PIN for a phone number. The PIN is shown to the operator once.
export const issuePinSchema = z.object({
  phone: pkMobile(),
});

export type IssuePinFormValues = z.infer<typeof issuePinSchema>;

// Approve an onboarding application → provisions a rider login.
// password (operator confirmation) + email (rider login email) are REQUIRED;
// category is optional; zoneIds is COMPULSORY (riderZoneIdsSchema).
export const approveOnboardingSchema = z.object({
  password: z.string().min(6, "Password must be at least 6 characters"),
  email: z.string().email("Enter a valid login email for the rider"),
  category: z.string().optional(),
  zoneIds: riderZoneIdsSchema,
});

export type ApproveOnboardingFormValues = z.infer<typeof approveOnboardingSchema>;

// Reject an onboarding application. A reason is required so the applicant gets feedback.
export const rejectSchema = z.object({
  reason: z.string().min(3, "Please provide a reason (at least 3 characters)"),
});

export type RejectFormValues = z.infer<typeof rejectSchema>;
