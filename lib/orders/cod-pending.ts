// lib/orders/cod-pending.ts
//
// ─── THE ADMIN'S PENDING-COD DISPLAY FILTER (3F) ─────────────────────────────
//
// This module answers exactly one question: WHICH of a rider's orders make up
// the pending-COD figure. It does NOT compute the figure.
//
// The amount is always the server's — `cod_float` on GET /wallet/rider/:id,
// derived by `deriveRiderCodFloat` from the registered field-contract rule.
// Peers that own the same rule (change together, see field-contracts.md):
//   • foodgo-backend → src/edge/http/controllers/wallet.controller.js
//     (`deriveRiderCodFloat`) and the batched list aggregates
//   • foodgo-backend → src/helpers/codLedger.js (`codAmountSql`) — the amount
//   • flutter-boiler-plate → the rider loadboard's pending-COD header
//
// WHY A FILTER STILL EXISTS HERE
//
// The rider-detail page shows the number AND, one tab away, the orders behind
// it. If the tab used a looser test than the number, the rows would not add up
// to the total printed above them — which is how "pending COD" came to mean
// five different things across the app in the first place. So the predicate is
// written ONCE, here, and mirrors the server rule field for field.
//
// WHAT IT MUST NEVER BECOME
//
// A place to sum money. The moment this file reduces `payableToVendor` (or
// `orderTotal`) into a total, the admin owns a sixth definition — and it would
// be the wrong one, because the amount per order depends on the vendor's wallet
// type (`wallet_billing` accrues `orderTotal`, everything else
// `payableToVendor`), which is resolved server-side by `codAmountSql`.

import type { Order } from "@/hooks/use-foodgo";

/**
 * Is this order part of the rider's pending COD?
 *
 * Mirrors the registered rule exactly:
 *   delivered + paymentType cod + subflow A/C + codSettledAt NULL
 *   + codCollectedAt NOT NULL
 *
 * Each clause earns its place:
 *   • `paymentType === 'cod'` — an ONLINE-paid order carries no cash. Omitting
 *     this is what put prepaid orders in the rider's COD tile.
 *   • subflow A/C only — B settles at the vendor counter, not with the rider.
 *   • `codCollectedAt != null` — a delivered COD order with NULL here is
 *     *vendor-direct-pending*: the customer paid the vendor directly and the
 *     rider never held the cash (field-contracts.md, 2026-08-06).
 *   • `codSettledAt == null` — already handed over is not pending.
 */
export function isPendingCodOrder(order: Order): boolean {
  return (
    order.status === "delivered" &&
    order.paymentType === "cod" &&
    (order.paymentSubflow === "A" || order.paymentSubflow === "C") &&
    !order.codSettledAt &&
    !!order.codCollectedAt
  );
}
