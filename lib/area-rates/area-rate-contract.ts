/**
 * ─── Vendor area-rate-card: shared normalization rule ─────────────────────────
 *
 * ONE owner per stack (cross-stack contract — change every peer in the same PR):
 *   • foodgo-admin      → THIS FILE
 *   • foodgo-backend    → src/helpers/area.helper.js
 *   • flutter-boiler…   → lib/services/area_normalization.dart
 *
 * The rule, verbatim from the contract:
 *   areaKey = area.trim().replace(/\s+/g, " ").toLowerCase()
 *   display = trimmed original with inner whitespace collapsed
 *
 * Why it exists: the real vendor CSVs write the SAME area three ways —
 * "Gulistane johor block 1 ", "Gulistane johor block 1", "gulistane  Johor
 * Block 1" — and `vendor_area_rates` is UNIQUE on (vendorId, areaKey). A
 * literal string match would silently miss the vendor's rate and fall through
 * to the flat fallback fare. Never re-declare this rule inline; import it.
 */

/** Display form: trimmed, inner whitespace collapsed, original casing kept. */
export function normalizeAreaDisplay(raw: string): string {
  return raw.replace(/\s+/g, " ").trim();
}

/** Matching key: the display form, lowercased. Peers must produce byte-identical keys. */
export function normalizeAreaKey(raw: string): string {
  return normalizeAreaDisplay(raw).toLowerCase();
}
