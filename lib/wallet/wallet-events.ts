// lib/wallet/wallet-events.ts
//
// The vendor-visible LEDGER EVENT VOCABULARY (wallet-issues #9).
//
// `ledger_entries.eventKey` is a machine key — 'cod.settled.admin',
// 'wallet.withdrawal.reserved'. Until now the vendor wallet rendered whatever
// the server wrote in `reason` (English, sometimes with a request UUID inline)
// or the raw key itself, because `vendor.wallet.events` was an EMPTY object in
// every locale. This file pins the set of keys the portal knows how to name, so
// a missing translation is a TEST failure (see
// __tests__/unit/vendor-wallet-i18n-parity.test.ts) instead of a raw
// 'fee.recovered.on_add' on a vendor's screen.
//
// The keys mirror foodgo-backend/src/services/ledger.service.js exactly. Adding
// one there without adding it here is safe — the row falls back to the server
// `reason` rather than breaking — but it leaves that row untranslated, which is
// what the parity test is there to catch.

/** Every eventKey a vendor/branch account can appear on. Order is display-agnostic. */
export const VENDOR_WALLET_EVENT_KEYS = [
  // ── COD lifecycle (branch tier) ───────────────────────────────────────────
  "cod.accrued",
  "cod.settled.vendor",
  "cod.settled.admin",
  // Admin approved the vendor's COD claim: FoodGo paid this branch (or the
  // vendor payable when the order has no branch) and debited the rider's
  // wallet. Shares the per-order idempotency key with the two above, so an
  // order shows exactly one of the three.
  "cod.settled.rider_wallet",
  "cod.reversed",
  // ── Delivery-fee billing (wallet types) ───────────────────────────────────
  "fee.invoice.accrued",
  "fee.recovered.on_add",
  "settlement.fee.from_branch_payable",
  "settlement.vendor_direct_fee",
  // ── Withdrawals ───────────────────────────────────────────────────────────
  "wallet.withdrawal",
  "wallet.withdrawal.reserved",
  "wallet.withdrawal.released",
  // ── Platform revenue tagged with a vendorId but moving no vendor account.
  // The server drops these from the vendor list (direction 'other'); the label
  // exists so that if one ever reaches the client it reads as information and
  // not as the vendor being charged (wallet-issues #5).
  "delivery.markup",
] as const;

export type VendorWalletEventKey = (typeof VENDOR_WALLET_EVENT_KEYS)[number];

const KNOWN = new Set<string>(VENDOR_WALLET_EVENT_KEYS);

/** Does the portal have a translated label for this eventKey? */
export function isKnownWalletEvent(eventKey: string | null | undefined): boolean {
  return !!eventKey && KNOWN.has(eventKey);
}

/**
 * The message key under `vendor.wallet.events` for an eventKey.
 *
 * next-intl treats "." as the PATH separator, so 'cod.settled.vendor' cannot be
 * a literal key — and it cannot be nested either, because 'wallet.withdrawal' is
 * both a leaf ("paid out") and a prefix of 'wallet.withdrawal.reserved'. One
 * catalogue entry per event, dots flattened to underscores, resolves both.
 */
export function walletEventMessageKey(eventKey: string): string {
  return eventKey.replace(/\./g, "_");
}

/** Every catalogue key that must exist under `vendor.wallet.events`. */
export const VENDOR_WALLET_EVENT_MESSAGE_KEYS = VENDOR_WALLET_EVENT_KEYS.map(walletEventMessageKey);
