// hooks/use-admin-wallet.ts
//
// ─── ADMIN reads of SOMEONE ELSE'S wallet ────────────────────────────────────
//
// Distinct from `hooks/use-vendor-wallet.ts`, which is the VENDOR reading its
// OWN wallet (GET /vendor/wallet, resolved from the JWT). These two endpoints
// are the admin-side reads, addressed by id and guarded by `riderSelfOrAdmin` /
// `vendorOwnerOrAdmin` in `wallet.routes.js`.
//
// WHY THIS FILE EXISTS (wallet-issues #16, #17 and the 3F alignment)
//
// Three admin surfaces need a rider's real money and every one of them used to
// invent it locally:
//   • the rider-detail E-Wallet card printed a hardcoded "No transactions"
//     while the endpoint below was already returning the last 50 ledger rows;
//   • the top-up / withdrawal decision modals asked an admin to approve money
//     movements with no current balance anywhere on screen;
//   • the rider-detail "Pending COD" tile SUMmed `orderTotal` over
//     `delivered && !codSettledAt` in TypeScript — a definition that counted
//     ONLINE orders and vendor-direct rows the rider never held cash for.
//
// That last one is why the COD number is read from here rather than computed.
//
// ─── THE 3F RULE: `cod_float` IS THE ONE PENDING-COD DEFINITION ──────────────
//
// `cod_float` on this response is the registered field-contract rule, derived
// SERVER-SIDE from orders by `deriveRiderCodFloat` (wallet.controller.js):
//
//     Σ codAmount  over  delivered + paymentType cod + subflow A/C
//                        + codSettledAt NULL + codCollectedAt NOT NULL
//
// The admin renders that number and NEVER re-derives it. Five divergent
// pending-COD definitions already coexisted across screens; a sixth written in
// TypeScript here would be the one an operator sees first, right next to the
// list column and the dashboard tile that disagree with it.
//
// It is NOT the `rider:<id>:cod_float` LEDGER account. Since ledger v2 that
// account is an internal counterparty which runs negative by design and must
// never reach a screen (see field-contracts.md and ledger.service.js).

import { useQuery } from "@tanstack/react-query";
import { axiosInstance } from "@/lib/axios/axios-instance";

/** Direction of a ledger row from the RIDER's point of view. */
export type RiderWalletDirection = "credit" | "debit";

/** One serialized row of the rider's wallet ledger. */
export type RiderWalletEntry = {
  id: string;
  occurredAt: string;
  /** Money as a 2dp string, per the backend money contract. */
  amount: string;
  /** 'debit' = money LEFT the rider's wallet. */
  direction: RiderWalletDirection;
  /** Server-authored English text. Only rendered when no i18n key matches. */
  reason: string | null;
  /** Stable machine key — the label lookup key. */
  eventKey: string | null;
  orderId: string | null;
};

export type RiderWallet = {
  rider_id: string;
  /** Ledger balance of `rider:<id>:wallet`. THE authoritative wallet figure. */
  balance: number;
  /**
   * Pending COD — the registered 3F rule, orders-derived server-side.
   * Cash the rider is physically holding; NOT part of `balance`, and never the
   * internal `rider:<id>:cod_float` ledger account.
   */
  cod_float: number;
  currency: string;
  entries: RiderWalletEntry[];
};

/**
 * A rider's wallet as the admin sees it — GET /api/v1/wallet/rider/:riderId.
 *
 * The route is deliberately schema-less on the backend, so `cod_float` and
 * `entries` arrive intact (Fastify strips undeclared response fields, which is
 * how additive wallet fields have gone missing before).
 *
 * 403/404 are legitimate final answers here (a rider id that no longer exists,
 * a non-admin token), not transient failures — they are never retried.
 */
export function useAdminRiderWallet(
  riderId: string | null | undefined,
  options: { enabled?: boolean } = {}
) {
  const { enabled = true } = options;
  return useQuery({
    queryKey: ["admin-rider-wallet", riderId ?? null],
    queryFn: async () => {
      const r = await axiosInstance.get<RiderWallet>(`/api/v1/wallet/rider/${riderId}`);
      return r.data;
    },
    enabled: enabled && !!riderId,
    staleTime: 10_000,
    retry: (failureCount, error: unknown) => {
      const status = (error as { response?: { status?: number } })?.response?.status;
      if (status === 403 || status === 404) return false;
      return failureCount < 2;
    },
  });
}

/**
 * A vendor's ledger payable as the admin sees it — GET /api/v1/wallet/vendor/:vendorId.
 *
 * ONLY `payable` is typed and consumed. The endpoint also returns `entries`, but
 * as RAW Sequelize model rows (wallet-issues #20 — idempotencyKey, metadata,
 * tenantId, raw account ids, no vendor-POV direction mapping). Rendering those
 * here would bake the unserialized shape into the admin; the vendor-facing
 * transaction list has a properly serialized owner (`GET /vendor/wallet`).
 *
 * `payable` is the tier a withdrawal actually draws from, so it is the number
 * the mark-done gate will check — which is precisely what the decision modal
 * needs to show.
 */
export type VendorPayable = {
  vendor_id: string;
  payable: number;
  currency: string;
};

export function useAdminVendorWallet(
  vendorId: string | null | undefined,
  options: { enabled?: boolean } = {}
) {
  const { enabled = true } = options;
  return useQuery({
    queryKey: ["admin-vendor-wallet", vendorId ?? null],
    queryFn: async () => {
      const r = await axiosInstance.get<VendorPayable>(`/api/v1/wallet/vendor/${vendorId}`);
      return r.data;
    },
    enabled: enabled && !!vendorId,
    staleTime: 10_000,
    retry: (failureCount, error: unknown) => {
      const status = (error as { response?: { status?: number } })?.response?.status;
      if (status === 403 || status === 404) return false;
      return failureCount < 2;
    },
  });
}
