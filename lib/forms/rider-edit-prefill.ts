// lib/forms/rider-edit-prefill.ts
// The two halves of the rider Edit form's data contract, pulled out of the page
// so they can be asserted directly.
//
// Both halves have already shipped a silent-data-loss bug, and neither was
// testable while it lived inline in a client component that needs a router, a
// QueryClient and an i18n provider to render:
//
//   1. LOAD  — `licensePlate` and `address` were prefilled with a hard `""`
//      even though GET /admin/riders/:id returns both, so an operator opening
//      Edit on a rider that has them saw two empty boxes. Read as data loss.
//
//   2. SAVE  — the submit sent a field only `if (values.field)`. That is what
//      accidentally protected the stored values from (1) — but it also made
//      CLEARING a field impossible: the request omitted the key, the backend
//      kept the old value, and the success toast said it had saved. Fixing (1)
//      without fixing (2) turns a cosmetic bug into a real one.
//
// So the save half diffs against the prefill (react-hook-form's `dirtyFields`)
// and sends changed keys INCLUDING empty ones. "Key absent" means untouched;
// "key present and empty" means deliberately cleared. They are different
// requests and they must stay different.

import type { AdminRider, RiderKyc } from "@/hooks/use-foodgo";
import type { EditRiderFormValues } from "@/validations/adminValidation";
import { toCnic, toPkMobile } from "@/validations/field-contracts";

/** Exactly the keys PUT /admin/riders/:id/kyc accepts (additionalProperties:false). */
export type RiderKycPatch = {
  billPhotoUrl?: string;
  selfieUrl?: string;
  cnicFrontUrl?: string;
  cnicBackUrl?: string;
  licenseUrl?: string;
  guarantors?: {
    name: string;
    contact: string;
    address: string;
    cnicFrontUrl: string;
    cnicBackUrl: string;
  }[];
};

export type RiderProfilePatch = Partial<AdminRider> & { email?: string };

/** react-hook-form's dirtyFields for this form — a sparse mirror of the values. */
export type RiderEditDirtyFields = {
  [K in keyof EditRiderFormValues]?: K extends "guarantors"
    ? { [G in keyof NonNullable<EditRiderFormValues["guarantors"]>[number]]?: boolean }[]
    : boolean;
};

/**
 * Every field the form owns, bound from the loaded rider + KYC.
 *
 * Values are NORMALISED, not raw: the phone schema is `/^03\d{9}$/`, so a rider
 * stored as `+923001234567` would prefill a value the resolver rejects on sight
 * — and an invalid form makes Save do nothing at all.
 *
 * The login email is taken as STORED and never recomputed from the phone. The
 * backend derives `<phone-digits>@foodgo.app` only when Add Rider omitted an
 * email, and legacy rows carry `923…@foodgo.app` while post-normalisation rows
 * carry `03…@foodgo.app`. A "helpfully" recomputed address points at a login
 * that does not exist.
 */
export function buildRiderEditDefaults(
  rider: AdminRider,
  kyc?: RiderKyc | null
): EditRiderFormValues {
  const gs = kyc?.guarantors ?? [];
  return {
    fullName: rider.fullName ?? "",
    phone: toPkMobile(rider.phone),
    email: rider.loginEmail ?? "",
    photoUrl: rider.photoUrl ?? "",
    cnic: toCnic(rider.cnic),
    vehicleType: rider.vehicleType ?? "",
    licensePlate: rider.licensePlate ?? "",
    address: rider.address ?? "",
    cnicFrontUrl: kyc?.cnicFrontUrl ?? "",
    cnicBackUrl: kyc?.cnicBackUrl ?? "",
    licenseUrl: kyc?.licenseUrl ?? "",
    billPhotoUrl: kyc?.billPhotoUrl ?? "",
    selfieUrl: kyc?.selfieUrl ?? "",
    // Compulsory — a rider created before zones were required prefills [] and
    // the form refuses to save until one is picked.
    zoneIds: Array.isArray(rider.zoneIds) ? rider.zoneIds : [],
    guarantors: [0, 1].map((i) => ({
      name: gs[i]?.name ?? "",
      contact: gs[i]?.contact ?? "",
      address: gs[i]?.address ?? "",
      cnicFrontUrl: gs[i]?.cnicFrontUrl ?? "",
      cnicBackUrl: gs[i]?.cnicBackUrl ?? "",
    })),
  };
}

/**
 * The PATCH body for the profile half.
 *
 * `loginIdentityKnown` gates the email: `loginEmail` lives on the linked User
 * row, so an API that has not shipped the serializer omits it. Sending `email`
 * to a backend that does not handle it lands in `row.update(body)` on a Rider,
 * which has no such column — Sequelize drops unknown keys and returns 200. That
 * is the same silent success this whole feature exists to eliminate, so the key
 * is withheld rather than gambled.
 *
 * Clearing the login email is deliberately impossible: it would strand the rider
 * at a login screen with an address that resolves to nothing.
 */
export function buildRiderProfilePatch(
  values: EditRiderFormValues,
  dirty: RiderEditDirtyFields,
  options: { loginIdentityKnown: boolean }
): RiderProfilePatch {
  const patch: RiderProfilePatch = {};
  if (dirty.fullName) patch.fullName = values.fullName;
  if (dirty.phone) patch.phone = values.phone;
  // Store the canonical 13 bare digits regardless of how it was typed.
  if (dirty.cnic) patch.cnic = values.cnic?.trim() ? toCnic(values.cnic) : "";
  if (dirty.vehicleType) patch.vehicleType = values.vehicleType ?? "";
  if (dirty.licensePlate) patch.licensePlate = values.licensePlate ?? "";
  if (dirty.address) patch.address = values.address ?? "";
  // null, not "": "remove the photo" is a real operation, and an empty string
  // would leave a resolvable-looking value on the rider-tracking payload.
  if (dirty.photoUrl) patch.photoUrl = values.photoUrl?.trim() ? values.photoUrl : null;
  if (dirty.email && options.loginIdentityKnown && values.email?.trim()) {
    patch.email = values.email.trim();
  }
  // react-hook-form marks an array field dirty per-index; any truthy entry
  // means the selection changed.
  const zonesDirty = Array.isArray(dirty.zoneIds)
    ? (dirty.zoneIds as unknown[]).some(Boolean)
    : !!dirty.zoneIds;
  if (zonesDirty) patch.zoneIds = values.zoneIds;
  return patch;
}

/**
 * The PUT body for the KYC half.
 *
 * A removed document sends an explicit `""`, which the backend reads as "clear
 * this slot" (`if (url !== undefined) setDoc(type, url || null)`). Omitting it
 * silently kept the old scan on file — a compliance problem, not a UI one.
 *
 * Guarantors stay all-or-nothing: the backend takes 0 or exactly 2 COMPLETE
 * rows, so a half-filled pair is a 400, not a partial save.
 */
export function buildRiderKycPatch(
  values: EditRiderFormValues,
  dirty: RiderEditDirtyFields
): RiderKycPatch {
  const patch: RiderKycPatch = {};
  if (dirty.billPhotoUrl) patch.billPhotoUrl = values.billPhotoUrl ?? "";
  if (dirty.cnicFrontUrl) patch.cnicFrontUrl = values.cnicFrontUrl ?? "";
  if (dirty.cnicBackUrl) patch.cnicBackUrl = values.cnicBackUrl ?? "";
  if (dirty.licenseUrl) patch.licenseUrl = values.licenseUrl ?? "";
  if (dirty.selfieUrl) patch.selfieUrl = values.selfieUrl ?? "";

  const gs = values.guarantors ?? [];
  const touched = Array.isArray(dirty.guarantors)
    ? dirty.guarantors.some((row) => row && Object.values(row).some(Boolean))
    : false;
  const bothComplete =
    gs.length === 2 &&
    gs.every((g) => g.name && g.contact && g.address && g.cnicFrontUrl && g.cnicBackUrl);
  if (touched && bothComplete) patch.guarantors = gs;

  return patch;
}
