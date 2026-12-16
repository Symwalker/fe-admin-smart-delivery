// hooks/use-vendor-fee-settlement.ts
//
// THE VENDOR PAYING A RIDER THEIR ONLINE DELIVERY FEES.
//
// This repo has only ever READ settlements (GET /settlement, /settlement/:id,
// POST /:id/reveal-pin). This is its FIRST settlement write — flag it in review.
//
// ─── WHY THE VENDOR MAY INITIATE AT ALL ──────────────────────────────────────
//
// The shipped doctrine was "the rider always initiates". It has been reversed
// for this one population, deliberately: a `vendor_direct` fee PIN is ALREADY
// issued `issuerType:'vendor' / verifierType:'rider'`, i.e. the vendor always
// read the code out and the rider always typed it. Nothing about the money or
// the direction changed — only who taps first.
//
// It is scoped to `online_prepaid`. The COD "the customer paid me by bank"
// population stays rider-initiated and the server answers
// `422 fee_population_not_vendor_initiable`, because its code is a PER-CUSTOMER
// attestation and a vendor self-attesting a transfer with no rider present has
// no counterparty.
//
// ─── ONE CODE, ONE RIDER ─────────────────────────────────────────────────────
//
// A PIN has exactly one `verifierId`, so a selection may never span riders — a
// shared code would let rider A close rider B's fees. The server enforces it
// with `400 mixed_riders`; the UI groups by rider and locks the selection so a
// vendor is never offered a submit that can only fail. A vendor owing two
// riders takes two codes, one at a time.
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { axiosInstance } from "@/lib/axios/axios-instance";

/** What POST /api/v1/vendor/cods/settle answers. The route is deliberately
 *  schemaless server-side, so these keys arrive untouched. */
export type VendorFeeSettlementTicket = {
  pinEventId: string;
  expiresAt: string | null;
  /** The batch SUM of riderFeeAmount — never payableToVendor. */
  total: number;
  orderCount: number;
  settleTo: "vendor";
  issuerType: "vendor";
  issuerId: string;
  verifierId: string;
  /** Who types the code in. Named so the vendor's dialog can address them. */
  riderId: string | null;
  riderName: string | null;
  settlementMode: "vendor_direct" | null;
  feeReason: "online_prepaid" | "customer_paid_vendor" | null;
  riderFeeAmount: number | null;
  /** Singular pair kept for older callers; plural is what a batch labels from. */
  orderId: string | null;
  orderNumber: string | null;
  orderIds: string[];
  orderNumbers: string[];
};

/**
 * Mint ONE code for a set of this vendor's unpaid online delivery fees.
 *
 * Always goes through axiosInstance (JWT + x-subdomain attached, vendor
 * resolved from the token — never from a body field). Never call axios/fetch
 * directly from a component.
 *
 * Errors worth mapping in the UI: `mixed_riders`,
 * `fee_settlement_in_flight` (a live code already covers some of these orders —
 * SHOW it, do not retry), `rider_fee_already_settled` (the rider collected it
 * seconds ago), `fee_population_not_vendor_initiable`.
 */
export type VendorSettleVars = {
  orderIds: string[];
  /** 'vendor_direct' = the vendor pays the rider their online delivery fees.
   *  'cash' = the rider hands the vendor the customer's COD. */
  mode?: "cash" | "vendor_direct";
  /**
   * ACKNOWLEDGES a live code this request replaces, and the only way the
   * server will mint over one.
   *
   * This is what makes "take 2 of the rider's 3" work. The rider asked to
   * settle three orders, so a live code already covers all three; a fresh code
   * over a subset is refused with `409 settlement_in_flight` unless the request
   * names the code it replaces. The server will not quietly expire a code the
   * rider has on screen — naming it is the vendor's acknowledgement that they
   * are looking at the request and choosing to take fewer.
   *
   * Harmless when the vendor takes the whole batch: exact-set reuse runs first
   * server-side and hands back the same code instead of replacing it.
   */
  supersedePinEventId?: string | null;
};

/**
 * The generalized write. `useInitiateVendorFeeSettlement` below is the
 * fee-flavoured wrapper that shipped first; both go through this one request so
 * cash and fee cannot drift into two different bodies.
 */
export function useInitiateVendorSettlement() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      orderIds,
      mode = "vendor_direct",
      supersedePinEventId,
    }: VendorSettleVars) => {
      const r = await axiosInstance.post<{
        success: boolean;
        data: VendorFeeSettlementTicket;
      }>("/api/v1/vendor/cods/settle", {
        orderIds,
        settleTo: "vendor",
        // The route defaults to cash, but send it explicitly — a silent default
        // on a money write is how the wrong postings get booked.
        mode,
        ...(supersedePinEventId ? { supersedePinEventId } : {}),
      });
      return r.data.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["vendor-pending-cods"] });
      // A cash settle changes the PIN-event list the Batch/History tabs read.
      void queryClient.invalidateQueries({ queryKey: ["settlements"] });
    },
    onError: (err: unknown) => {
      // Both in-flight codes mean "a live code already covers some of these
      // orders". If these rows predate it there is no card on screen, so the
      // advice to use it would be false — refetch makes it true.
      const code = (err as { response?: { data?: { code?: string } } })?.response?.data?.code;
      if (
        code === "fee_settlement_in_flight" ||
        code === "settlement_in_flight" ||
        code === "supersede_target_stale"
      ) {
        void queryClient.invalidateQueries({ queryKey: ["vendor-pending-cods"] });
        void queryClient.invalidateQueries({ queryKey: ["settlements"] });
      }
    },
  });
}

export function useInitiateVendorFeeSettlement() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (orderIds: string[]) => {
      const r = await axiosInstance.post<{
        success: boolean;
        data: VendorFeeSettlementTicket;
      }>("/api/v1/vendor/cods/settle", {
        orderIds,
        settleTo: "vendor",
        mode: "vendor_direct",
      });
      return r.data.data;
    },
    onSuccess: () => {
      // The rows now carry a live pinEventId, which is what the grouped
      // collecting card renders from.
      void queryClient.invalidateQueries({ queryKey: ["vendor-pending-cods"] });
    },
    onError: (err: unknown) => {
      // `fee_settlement_in_flight` means a live code ALREADY covers some of
      // these orders, and the page's answer is "use the one on screen". But if
      // these rows were fetched before that code was issued, there IS no card
      // on screen — the vendor gets told to use something they cannot see.
      // Refetching puts the CollectingGroupCard there, so the instruction is
      // true by the time the toast lands.
      const code = (err as { response?: { data?: { code?: string } } })?.response?.data?.code;
      if (code === "fee_settlement_in_flight") {
        void queryClient.invalidateQueries({ queryKey: ["vendor-pending-cods"] });
      }
    },
  });
}
