// Vendor wallet hooks — GET /api/v1/vendor/wallet (ledger v2, branch tier).
//
// Requests go through axiosInstance (JWT + x-subdomain auto-attached); the
// backend resolves the vendor from the JWT — never from a query param.
//
// ─── THE TWO NUMBERS THAT ARE NOT THE SAME THING ─────────────────────────────
//
//   available — branch:<id>:payable. A claim on the company after a
//               settle-with-admin. THE ONLY WITHDRAWABLE TIER.
//   pending   — money from delivered COD orders whose cash a RIDER still
//               physically holds. Not the vendor's to withdraw, not in the
//               ledger's payable, and it may never arrive as company cash at all
//               (a settle-with-vendor hands it over at the counter instead).
//   reserved  — branch:<id>:wallet. Amounts parked by a PENDING withdrawal
//               request (`wallet.withdrawal.reserved`) until an admin marks it
//               done or rejects it. Already deducted from `available`, so it is
//               shown as its own figure and never added back (wallet-issues #10).
//
// Merging them into one "balance" is wallet-issues #1 — a vendor was shown cash
// the riders were holding as their withdrawable balance, and every request the
// server could not honour came back as a generic toast. They stay three fields
// here and three tiles on screen.
//
// `pending` is ORDERS-derived server-side — the registered field-contract rule
// (payableToVendor, delivered, COD, subflow A/C, unsettled, codCollectedAt NOT
// NULL) grouped by branch, NOT the internal branch:<id>:cod_float account. The
// 3F guard holds: one user-facing pending-COD definition. The rider-level float
// account is internal and is never surfaced by this hook.

import { useQuery } from "@tanstack/react-query";
import { axiosInstance } from "@/lib/axios/axios-instance";
import type { WalletType } from "@/validations/adminValidation";

/** Ledger direction from the VENDOR's point of view. */
export type VendorWalletDirection = "credit" | "debit" | "other";

/** One branch's money, as GET /vendor/wallet serialises it. */
export type VendorWalletBranch = {
  branchId: string;
  name: string;
  /** Cash riders still hold for delivered COD orders. NOT withdrawable. */
  pending: number;
  /** branch:<id>:payable — the withdrawable tier. */
  available: number;
  /** branch:<id>:wallet — parked by pending withdrawal requests. */
  reserved: number;
};

/** One ledger row in the vendor's transaction list. */
export type VendorWalletTransaction = {
  id: string;
  /** Stable machine key — the label comes from vendor.wallet.events.<eventKey>. */
  eventKey: string;
  amount: number;
  direction: VendorWalletDirection;
  currency: string;
  occurredAt: string;
  orderId: string | null;
  /** Server-authored English fallback. Only rendered when no i18n key exists. */
  reason: string | null;
  /** Present once the backend tags rows per branch; absent on older deploys. */
  branchId?: string | null;
};

export type VendorWallet = {
  vendorId: string;
  /**
   * Which wallet type governs this vendor's money — the rules the rest of this
   * screen's numbers follow. Under `normal_wallet` the rider hands over the
   * FULL order total and the fee is withheld from the vendor's inbound money,
   * so the same balances mean different things per type.
   *
   * Optional: absent on a backend that has not shipped it yet, and every
   * consumer falls back to `cash_wallet` — the backend column default, and the
   * same fold `vendor.service.getWallet` and codLedger.orderWalletType apply.
   */
  walletType?: WalletType;
  /** VENDOR-TIER payable (owner-only view; branch money lives in `branches`). */
  payable: number;
  /** VENDOR-TIER reserve account. */
  wallet: number;
  currency: string;
  branches: VendorWalletBranch[];
  totals: {
    pending: number;
    available: number;
    /** Reserve, surfaced separately — never subtracted from `available`. */
    reserved?: number;
    /**
     * The ENTITY roll-up the order-placement gate reads: vendor payable + every
     * branch payable. Computed by the same server function the gate calls
     * (vendor.service.getEntityAvailable), so the screen and a refusal can
     * never disagree about this vendor's balance.
     */
    entityAvailable?: number;
  };
  /**
   * Whether this vendor is currently below the order-placement floor, and by
   * how much. Informational — the gate re-reads live on every create — and
   * here so the portal can WARN before the floor is hit instead of only
   * explaining a 422 afterwards.
   */
  placement?: {
    blocked: boolean;
    available: number;
    limit: number;
    shortfall: number;
    currency: string;
    /** False when ops has the gate switched off entirely. */
    gateEnabled: boolean;
  };
  transactions: VendorWalletTransaction[];
};

/**
 * The authenticated vendor's wallet.
 *
 * @param branchId when set, asks the server to scope the read to one branch.
 *                 null/undefined = the whole picture (owner roll-up).
 *
 * A sub-user may read a branch they are assigned to; the vendor tier, the
 * cross-branch roll-up and every withdrawal endpoint stay owner-only and answer
 * 403 — which is a legitimate answer here, not a transient failure, so it is
 * never retried.
 */
export function useVendorWallet(branchId?: string | null, options: { enabled?: boolean } = {}) {
  const { enabled = true } = options;
  return useQuery({
    queryKey: ["vendor-wallet", { branchId: branchId ?? null }],
    queryFn: async () => {
      const r = await axiosInstance.get<{ success: boolean; data: VendorWallet }>(
        "/api/v1/vendor/wallet",
        { params: { limit: 50, ...(branchId ? { branchId } : {}) } }
      );
      return r.data.data;
    },
    enabled,
    staleTime: 10_000,
    refetchInterval: 30_000,
    retry: (failureCount, error: unknown) => {
      const status = (error as { response?: { status?: number } })?.response?.status;
      if (status === 403 || status === 404) return false;
      return failureCount < 2;
    },
  });
}

/**
 * The branch slice to render, given the active scope.
 *
 * Kept here (not in the page) because both the wallet screen and the withdrawal
 * form need the SAME answer to "what is available right now" — the withdrawal
 * ceiling and the tile disagreeing is precisely wallet-issues #1.
 *
 * Roll-up (branchId null) returns null: the roll-up is a total, not a branch,
 * and a withdrawal must always name the branch its money comes from.
 */
export function selectWalletBranch(
  wallet: VendorWallet | undefined,
  branchId: string | null
): VendorWalletBranch | null {
  if (!wallet || !branchId) return null;
  return wallet.branches.find((b) => b.branchId === branchId) ?? null;
}

export type VendorWalletFlow = { amount: number; orders: number };
export type VendorWalletFlows = {
  from: string | null;
  to: string | null;
  currency: string;
  /** Settled COD the company credited INTO the branch wallet. */
  codIn: VendorWalletFlow;
  /** Delivery fees the branch wallet paid OUT to riders. */
  feesOut: VendorWalletFlow;
};

/**
 * Totals for the wallet's flow cards over a tenant-local, inclusive date range
 * (null ends = all time). Each card calls this with ITS OWN range, so the two
 * filters never move each other. Scoped exactly like useVendorWallet.
 */
export function useVendorWalletFlows(
  branchId: string | null | undefined,
  range: { from: string | null; to: string | null },
  options: { enabled?: boolean } = {}
) {
  const { enabled = true } = options;
  return useQuery({
    queryKey: ["vendor-wallet-flows", { branchId: branchId ?? null, ...range }],
    queryFn: async () => {
      const r = await axiosInstance.get<{ success: boolean; data: VendorWalletFlows }>(
        "/api/v1/vendor/wallet/flows",
        {
          params: {
            ...(branchId ? { branchId } : {}),
            ...(range.from ? { from: range.from } : {}),
            ...(range.to ? { to: range.to } : {}),
          },
        }
      );
      return r.data.data;
    },
    enabled,
    staleTime: 10_000,
    refetchInterval: 30_000,
    retry: (failureCount, error: unknown) => {
      const status = (error as { response?: { status?: number } })?.response?.status;
      if (status === 403 || status === 404) return false;
      return failureCount < 2;
    },
  });
}
