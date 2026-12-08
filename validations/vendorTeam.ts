import { z } from "zod";
import { pkMobileOptional } from "./field-contracts";

// ─── Vendor sub-user (team member) schema ────────────────────────────────────
// Matches the POST/PATCH /api/v1/vendor/sub-users body contract:
//   { fullName, email, phone?, password, role, branchIds:[uuid],
//     zoneIds:[uuid], shiftIds:[uuid] }
// A sub-user is a vendor staff login (role `vendor_sub`) scoped to branches
// and/or delivery zones and shifts. Owners manage them from /vendor/team —
// NOBODY else may create or manage team members, not even an Area Manager.

/**
 * The team roles (spec §A / §11). Staff and Manager carry the SAME ten screens
 * scoped to their branches; Area Manager gets the same operational access across
 * several branches. The two identical roles are kept DISTINCT on purpose so a
 * capability can diverge later without a migration.
 */
export const VENDOR_SUB_USER_ROLES = ["staff", "manager", "area_manager"] as const;
export type VendorSubUserRole = (typeof VENDOR_SUB_USER_ROLES)[number];
export const DEFAULT_VENDOR_SUB_USER_ROLE: VendorSubUserRole = "staff";

const vendorSubUserBase = z.object({
  fullName: z.string().min(1, { message: "Full name is required" }),
  email: z.string().email({ message: "Enter a valid email" }),
  phone: pkMobileOptional(),
  password: z.string().min(8, { message: "Password must be at least 8 characters" }),
  role: z.enum(VENDOR_SUB_USER_ROLES).default(DEFAULT_VENDOR_SUB_USER_ROLE),
  // BRANCH is the scope axis (spec §A). It COMPOSES with zones rather than
  // replacing them: a non-empty branchIds scopes by branch, an empty one falls
  // back to the zone(+shift) behaviour every existing sub-user already has. So
  // neither list is individually required — but a sub-user with NEITHER sees
  // nothing at all, which is never what an owner meant to create.
  branchIds: z.array(z.string().uuid({ message: "Invalid branch" })).default([]),
  zoneIds: z.array(z.string().uuid({ message: "Invalid zone" })).default([]),
  // Shifts are optional per the contract (a sub-user may be unconstrained by shift).
  shiftIds: z.array(z.string().uuid({ message: "Invalid shift" })).default([]),
});

/** A sub-user with no branch AND no zone can see nothing — reject it. */
const requireSomeScope = (
  value: { branchIds: string[]; zoneIds: string[] },
  ctx: z.RefinementCtx
) => {
  if (value.branchIds.length === 0 && value.zoneIds.length === 0) {
    ctx.addIssue({
      code: "custom",
      path: ["branchIds"],
      message: "Assign at least one branch or zone",
    });
  }
};

export const vendorSubUserSchema = vendorSubUserBase.superRefine(requireSomeScope);

export type VendorSubUserValues = z.infer<typeof vendorSubUserSchema>;

// EDIT deliberately drops email + password. PATCH /vendor/sub-users/:id is
// additionalProperties:false and its service never supported either field, so
// sending them (the dialog always did) 400'd every edit. Credential changes are
// deferred to the parked credential/RBAC work — the edit form shows email
// read-only and hides the password field entirely.
// NOTE: omit BEFORE refining — a refined schema has no `.omit()`.
export const vendorSubUserEditSchema = vendorSubUserBase
  .omit({ email: true, password: true })
  .superRefine(requireSomeScope);

export type VendorSubUserEditValues = z.infer<typeof vendorSubUserEditSchema>;

// ─── Vendor shift schema ──────────────────────────────────────────────────────
// Matches the POST/PATCH /api/v1/vendor/shifts body contract:
//   { name, startMinute, endMinute, isActive?, sortOrder? }
// startMinute / endMinute are INTEGER minutes-from-midnight (0–1439). When
// endMinute <= startMinute the shift wraps past midnight (overnight). The UI
// edits HH:MM and converts to/from minutes.

const MINUTE_MIN = 0;
const MINUTE_MAX = 1439;

const minuteOfDay = z
  .number({ message: "Time is required" })
  .int({ message: "Time must be a whole minute" })
  .min(MINUTE_MIN, { message: "Time is out of range" })
  .max(MINUTE_MAX, { message: "Time is out of range" });

export const vendorShiftSchema = z
  .object({
    name: z.string().min(1, { message: "Shift name is required" }),
    startMinute: minuteOfDay,
    endMinute: minuteOfDay,
    isActive: z.boolean().default(true),
    sortOrder: z.number().int().min(0).optional(),
  })
  // Equal start/end would be a zero-length (or full-day) shift — reject it.
  .refine((v) => v.startMinute !== v.endMinute, {
    message: "Start and end time cannot be the same",
    path: ["endMinute"],
  });

export type VendorShiftValues = z.infer<typeof vendorShiftSchema>;
