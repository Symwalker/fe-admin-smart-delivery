// Is this order waiting for an operator to choose its delivery area?
//
// THE SINGLE OWNER of that question. Three surfaces ask it — the All Orders
// table badge, the order-detail assign panel, and the picker itself — and each
// of them reaching into `metadata.indolj.awaitingArea` on its own is how one
// screen ends up disagreeing with another after a backend field rename.
//
// WHY THE STATE EXISTS: orders that arrive from the Indolj partner edge may
// carry no map pin — a phone order, a WhatsApp order, a customer who typed an
// address and never dropped a marker. The backend accepts them rather than lose
// them, but with no coordinates there is no polygon to resolve and so no
// delivery fee anyone agreed to. It parks them with `awaitingArea: true`, and
// `PATCH /order/:id/assign` answers 422 `delivery_area_required` until an
// operator prices the order from the vendor's rate card.
//
// The public vendor API (/public/v1) parks orders the same way — no pin, or a
// pin outside every drawn polygon, on a branch that has a rate card. Those
// carry the flag under `metadata.vendorApi` instead, because a vendor-API order
// is not an Indolj order and must not be shown as one. The backend's twin of
// this file is src/helpers/awaitingArea.js — keep the two in step.
//
// The flag only ever exists on orders that arrived through an API. A portal or
// CSV order has neither block, so every helper here answers false for them.

import type { Order } from "@/hooks/use-foodgo";

/** True while the order has no resolved delivery area and cannot be assigned. */
export function isAwaitingArea(order: Pick<Order, "metadata"> | null | undefined): boolean {
  return (
    order?.metadata?.indolj?.awaitingArea === true ||
    order?.metadata?.vendorApi?.awaitingArea === true
  );
}

/**
 * True for an order that came from a partner integration, priced or not.
 *
 * Distinct from isAwaitingArea on purpose: "where did this order come from" and
 * "can it be dispatched" are different questions, and only the second one gates
 * the assign button.
 */
export function isPartnerOrder(order: Pick<Order, "metadata"> | null | undefined): boolean {
  return Boolean(order?.metadata?.indolj);
}

/**
 * The fee the partner quoted the customer, when they sent one.
 *
 * Recorded for reconciliation only — we bill the vendor from OUR rate card, so
 * showing this next to the resolved charge is how an operator sees a drift
 * before it becomes an invoice dispute. Null when absent, never 0-as-unknown.
 */
export function partnerQuotedFee(order: Pick<Order, "metadata"> | null | undefined): number | null {
  const fee = order?.metadata?.indolj?.quotedDeliveryFee;
  return typeof fee === "number" && Number.isFinite(fee) ? fee : null;
}
