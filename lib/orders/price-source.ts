// Was this order's delivery fee a FALLBACK rather than its branch's own price?
//
// THE SINGLE OWNER of that question. The All Orders row tint, its badge and the
// order-detail note all ask it — the backend twin is
// src/helpers/areaRatePricing.js (isFallbackPriced); keep the two in step.
//
// WHY THE STATE EXISTS: every branch carries its own delivery rate card, so the
// normal case is that an order is priced from a row on it. To avoid refusing
// orders, the backend falls back when that row does not exist:
//
//   "vendor_card"      — the vendor-wide card had a row for the area; this
//                        branch's card did not.
//   "area_base_price"  — no card row anywhere; the area's own base price (set
//                        when its polygon was drawn) was used.
//
// Either way the fee is a number nobody chose FOR THIS BRANCH, so the operator
// is shown which rule set it and can check it before anything is settled. It
// is information, not a block: the order dispatches normally.
//
// Read from `metadata.pricing`, the trace the backend writes at pricing time.
// Null when the branch's own row priced it, when no card was involved at all
// (package / flat pricing), or when the order predates the `areaTier` field.

import type { Order } from "@/hooks/use-foodgo";

export type FallbackPriceSource = "vendor_card" | "area_base_price";

type MetaOnly = Pick<Order, "metadata"> | null | undefined;

export function fallbackPriceSource(order: MetaOnly): FallbackPriceSource | null {
  const p = order?.metadata?.pricing;
  if (!p || p.mode !== "area_rate") return null;
  if (p.areaTier === "vendor") return "vendor_card";
  if (p.areaTier === "basePrice") return "area_base_price";
  return null;
}

/** True when the fee needs an operator's eye — see the header. */
export function isFallbackPriced(order: MetaOnly): boolean {
  return fallbackPriceSource(order) !== null;
}

/** The area the fallback priced, for the note. Null when the trace lacks it. */
export function pricedAreaOf(order: MetaOnly): string | null {
  const area = order?.metadata?.pricing?.customerArea;
  return typeof area === "string" && area.trim() ? area : null;
}
