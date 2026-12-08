import { z } from "zod";

/**
 * ─── Cross-stack field contracts ──────────────────────────────────────────────
 *
 * Shared shapes for fields that exist in MORE THAN ONE stack. A field defined
 * here must match its peers:
 *   • foodgo-backend    → src/helpers/phone.helper.js
 *   • flutter-boiler…   → lib/services/phone_validation.dart
 *
 * Changing a rule here means changing every peer in the same PR — see
 * field-contracts.md at the workspace root for the full registry.
 *
 * These used to be copy-pasted inline in eight different validation files, so
 * "update the phone rule" meant finding all eight and inevitably missing one.
 */

// ─── Order total ──────────────────────────────────────────────────────────────
// Peers: foodgo-backend → src/helpers/orderTotal.js,
//        flutter → lib/features/vendor/screens/add_order_screen.dart
//
// orderTotal is the cash the customer owes. COD needs a real amount; an online
// order is already paid, so its field is disabled and the total is 0.

export const orderTotalField = () =>
  // Blank must reach the COD rule as 0, so the vendor sees "greater than 0".
  z.preprocess(
    (v) => (v === "" || v === null || v === undefined ? 0 : v),
    z.coerce
      .number({ error: "Order total must be a number" })
      .min(0, { message: "Order total cannot be negative" })
  );

export const orderTotalMatchesPayment = (values: { orderTotal?: number; paymentType?: string }) =>
  values.paymentType === "online" || Number(values.orderTotal) > 0;

export const ORDER_TOTAL_COD_ISSUE = {
  path: ["orderTotal"],
  message: "Order total must be greater than 0",
  // `when` keeps this running while other fields are invalid; without it the
  // total's error would only appear after every other error is fixed.
  when: () => true,
};

// ─── Phone ────────────────────────────────────────────────────────────────────

/** Canonical stored format: local Pakistani MOBILE, `03XXXXXXXXX` (11 chars). */
export const PK_MOBILE_REGEX = /^03\d{9}$/;

export const PK_MOBILE_MESSAGE = "Enter a valid 11-digit number (03XXXXXXXXX)";

/**
 * Required Pakistani mobile field.
 *
 * NOTE this is deliberately mobile-only: landlines (021…, 042…) are rejected.
 * That is the agreed rule, but it means any record still holding a legacy
 * landline cannot be saved from an edit form until its number is replaced.
 */
export const pkMobile = () =>
  z.string().min(7, "Phone number is too short").regex(PK_MOBILE_REGEX, PK_MOBILE_MESSAGE);

/** Optional variant — accepts an empty string so a blank field doesn't block submit. */
export const pkMobileOptional = () =>
  z.string().regex(PK_MOBILE_REGEX, PK_MOBILE_MESSAGE).optional().or(z.literal(""));

/**
 * Strip a `+92` / `0092` / bare-`92` prefix down to the canonical local form.
 * Mirrors `normalizePhone` in the backend helper. Use when DISPLAYING or
 * pre-filling a legacy value so the user isn't forced to retype a valid number.
 */
export function toPkMobile(raw: string | null | undefined): string {
  if (raw == null) return "";
  let s = String(raw).replace(/[\s\-()]/g, "");
  if (!s) return "";
  if (s.startsWith("+92")) s = s.slice(3);
  else if (s.startsWith("0092")) s = s.slice(4);
  else if (s.startsWith("92") && s.length === 12) s = s.slice(2);
  else if (s.startsWith("+")) return s;
  if (s.startsWith("0")) return s;
  if (s.length === 10 && s.startsWith("3")) return `0${s}`;
  return s;
}

// ─── CNIC ─────────────────────────────────────────────────────────────────────
//
// Peers (change all three in one PR — see field-contracts.md):
//   • foodgo-backend    → src/helpers/cnic.helper.js  (CNIC_REGEX, CNIC_INPUT_PATTERN)
//   • flutter-boiler…   → lib/services/cnic_validation.dart
//
// A Pakistani CNIC is 13 digits, conventionally WRITTEN `12345-1234567-1`
// (13 digits + 2 dashes = 15 characters). Accept both written forms and store
// the bare digits, exactly as `toPkMobile` tolerates `+92…` and stores `03…`.
// A bare `maxLength: 13` on a dashed input would silently truncate.

/** The canonical STORED shape: exactly 13 digits, no separators. */
export const CNIC_REGEX = /^\d{13}$/;

export const CNIC_MESSAGE = "Enter a valid 13-digit CNIC (e.g. 12345-1234567-1)";

/** Strip separators, leaving bare digits. Mirrors `normalizeCnic` in the backend helper. */
export function toCnic(raw: string | null | undefined): string {
  if (raw == null) return "";
  return String(raw).replace(/[\s\-‐–—]/g, "");
}

/** Required CNIC field. Accepts bare or dashed input; validates the digits. */
export const cnic = () =>
  z
    .string()
    .min(1, "CNIC is required")
    .refine((v) => CNIC_REGEX.test(toCnic(v)), CNIC_MESSAGE);

/** Optional variant — a blank field must never block submit. */
export const cnicOptional = () =>
  z
    .string()
    .optional()
    .refine((v) => !v || !v.trim() || CNIC_REGEX.test(toCnic(v)), CNIC_MESSAGE);

/**
 * EDIT-form variant: strict on anything the operator types, but never on a value
 * that was already in the database.
 *
 * This exists because of the rule in field-contracts.md — *"a stricter format
 * silently locks admins out of editing every legacy row that violates it"*.
 * `riders.cnic` is `STRING(50)` with zero validation and has accepted anything
 * since day one. Without this tolerance, tightening the rule would make the one
 * record that most needs correcting the one record nobody can save — including
 * its name, its phone and its password, none of which are the offending field.
 *
 * The backend reaches the same conclusion from the other side: the pattern is on
 * `POST /admin/riders/full` and `POST /onboarding/submit` (create paths, where
 * no legacy row can exist) and deliberately NOT on `PATCH /admin/riders/:id`.
 *
 * Pass the value as loaded from the API. Legacy rows still belong on an ops
 * cleanup list — this only stops them being un-editable in the meantime.
 */
export const cnicEditable = (stored: string | null | undefined) => {
  const asLoaded = new Set(
    [String(stored ?? "").trim(), toCnic(stored)].filter((v) => v.length > 0)
  );
  return z
    .string()
    .optional()
    .refine((v) => {
      const s = (v ?? "").trim();
      if (!s) return true;
      if (asLoaded.has(s)) return true; // untouched legacy value
      return CNIC_REGEX.test(toCnic(s));
    }, CNIC_MESSAGE);
};

// ─── Media / images ───────────────────────────────────────────────────────────

/**
 * Hosts that can only ever be reachable from the machine that WROTE the URL.
 * The backend builds an absolute media URL from `PUBLIC_BASE_URL`
 * (`fileUploader.service.js`), so when that env var is unset on a server the
 * stored value is `http://localhost:7001/uploads/…` — a URL the admin's browser
 * cannot resolve, which renders as "photo unavailable" with no error anywhere.
 */
const UNREACHABLE_HOST =
  /^(localhost|127\.\d+\.\d+\.\d+|0\.0\.0\.0|\[?::1\]?|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)$/i;

/**
 * Turn a stored media path into a loadable URL.
 *
 * VERIFIED ON PROD 2026-08-01: the backend stores ABSOLUTE URLs on the API host
 * (`https://api-foodgo.360xpertsolutions.com/uploads/<uuid>/<ts>-*.jpg`) — NOT
 * relative, and NOT S3 (the bucket env var is set but unused for these). An
 * earlier comment here claimed "relative in dev, absolute S3 in prod"; that was
 * wrong in both halves. The resolver below already handles the real shape —
 * absolute non-loopback hosts pass through untouched — so only the note was
 * stale. Kept tolerant of a relative path anyway; see field-contracts.md.
 *
 * Components used to do their own ad-hoc concatenation, which is why some images
 * 404'd on one screen and loaded on another.
 *
 * Three cases, in order:
 *   1. `data:` / `blob:`               → untouched.
 *   2. relative (`/uploads/…`)         → prefixed with NEXT_PUBLIC_API_BASE_URL.
 *   3. absolute, host unreachable from
 *      the browser (localhost / RFC1918) → path re-pointed at the API base.
 *      A real CDN / S3 URL is left exactly as-is.
 *
 * Case 3 is deliberate and load-bearing: without it a misconfigured
 * `PUBLIC_BASE_URL` bakes a dead origin into every row already in the database,
 * and the only visible symptom is a placeholder that blames the uploader.
 *
 * Peer: Flutter resolves the same way against its own base URL.
 */
export function resolveMediaUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  const p = String(path).trim();
  if (!p) return null;
  if (p.startsWith("data:") || p.startsWith("blob:")) return p;

  const base = (process.env.NEXT_PUBLIC_API_BASE_URL ?? "").replace(/\/+$/, "");

  if (!/^(https?:)?\/\//i.test(p)) {
    return `${base}${p.startsWith("/") ? "" : "/"}${p}`;
  }

  // Absolute. Re-point it only when its host is one the browser cannot reach.
  if (!base) return p;
  try {
    const stored = new URL(p.startsWith("//") ? `https:${p}` : p);
    // Dev override: if the backend saved a production URL (due to env config) but we are in dev, rewrite it to localhost
    if (
      base.includes("localhost") &&
      stored.hostname.includes("api-foodgo.360xpertsolutions.com")
    ) {
      return `${base}${stored.pathname}${stored.search}`;
    }
    if (!UNREACHABLE_HOST.test(stored.hostname)) return p;
    const target = new URL(base);
    if (UNREACHABLE_HOST.test(target.hostname)) return p; // dev → dev, leave it
    return `${base}${stored.pathname}${stored.search}`;
  } catch {
    return p;
  }
}
