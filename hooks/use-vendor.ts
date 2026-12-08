// Vendor-scoped React Query hooks.
// All requests go through axiosInstance (JWT + x-subdomain auto-attached).
// The backend resolves vendorId from the JWT claim — never passed in body/query.

import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { axiosInstance } from "@/lib/axios/axios-instance";
import { nextPageOf } from "@/lib/query/paged";
import type { CreateVendorOrderValues } from "@/validations/vendor";
import type { ActiveSettlementPin, SettlementType } from "@/hooks/use-foodgo";
import type { OrderPaymentLabel, OrderSettlementSource } from "@/lib/orders/order-display";

// ─── Response types ──────────────────────────────────────────────────────────

export type VendorOrder = {
  id: string;
  orderNumber: string;
  /** #7 optional vendor-supplied order number (their own POS ref). */
  vendorOrderNo?: string | null;
  /** Raw lifecycle status. Do NOT render it — see `displayStatus`. */
  status: string;
  /** VB#7 — the status to SHOW. Mirrors the admin Order contract. */
  displayStatus?: string | null;
  /** When the order entered its current display stage (ISO). */
  displayStatusSince?: string | null;
  vendorId: string;
  branchId: string;
  zoneId: string;
  riderId: string | null;
  // Assigned-rider snapshot the detail endpoint hydrates (getOrder → { rider }).
  // photoUrl: resolved rider photo (admin-uploaded, else application selfie).
  rider?: {
    id: string;
    name?: string | null;
    phone?: string | null;
    photoUrl?: string | null;
  } | null;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  /** Area-rate-card contract — the customer's area (display form), when given at create. */
  customerArea?: string | null;
  pickupName?: string | null;
  pickupAddress?: string | null;
  orderTotal: string;
  deliveryCharge: string;
  payableToVendor: string;
  currency: string;
  paymentType: "cod" | "online" | "wallet" | "hybrid";
  /** VB#7 — payment chip value, derived server-side from `paymentType` ONLY. */
  paymentLabel?: OrderPaymentLabel | null;
  /** VB#4 — who the rider settles the COD with. `pickup` == Pick & Pay. */
  settlementSource?: OrderSettlementSource | null;
  /** Wall-clock minutes from creation to completion. Null while in flight. */
  totalTimeMinutes?: number | null;
  vendorName?: string | null;
  // ── Lifecycle stamps ──────────────────────────────────────────────────────
  // Real `orders` columns written by order.service.js as the trip progresses.
  // `GET /vendor/orders/:id` declares no response schema and the service returns
  // `order.toJSON()`, so these are already on the wire — nothing strips them.
  // Null until the milestone is reached (and `arrivedAtVendorAt` can go back to
  // null on a rollback), so every consumer must handle the gap.
  arrivedAtVendorAt?: string | null;
  pickedUpAt?: string | null;
  arrivedAtCustomerAt?: string | null;
  deliveredAt?: string | null;
  createdAt: string;
  updatedAt: string;
  // ── Pick & Pay pickup PIN visible to vendor (the issuer) ─────────────────
  /** Present when a pick_and_pay pickup PIN is active; vendor shows it to the rider at handoff. */
  activePickupPin?: ActiveSettlementPin | null;
  // ── Delivery handover PIN visible to vendor ───────────────────────────────
  /** Present when a delivery handover PIN is active; informational for vendor/admin. */
  activeDeliveryPin?: ActiveSettlementPin | null;
  // ── COD settlement PIN visible to vendor ──────────────────────────────────
  /** Present when a COD settlement PIN is active for this order; informational for vendor. */
  activeSettlementPin?: ActiveSettlementPin | null;
  /** Settlement type (additive from Settlement v2). `pick_and_pay` = paid at the counter. */
  settlementType?: SettlementType | null;
  /** WS4b — scanned delivery invoice attached at order create (mediaUrl). */
  receiptUrl?: string | null;
};

export type VendorBranch = {
  id: string;
  name: string;
  address: string;
  zoneId: string;
  zoneName?: string | null;
};

export type VendorDashboardStats = {
  totalOrders: number;
  pendingOrders: number;
  deliveredOrders: number;
  codPending: number;
  cancelledOrders: number;
  // #11 — daily tiles: returned orders + delivery charges collected today.
  returnOrdersToday: number;
  deliveryChargesToday: number;
};

export type VendorOrdersResponse = {
  success: boolean;
  count: number;
  items: VendorOrder[];
};

// ─── Queries ─────────────────────────────────────────────────────────────────

export function useVendorOrderById(id: string) {
  return useQuery({
    queryKey: ["vendor-order", id],
    queryFn: async () => {
      const r = await axiosInstance.get<{ success: boolean; data: VendorOrder }>(
        `/api/v1/vendor/orders/${id}`
      );
      return r.data.data;
    },
    enabled: !!id,
    staleTime: 10_000,
    refetchInterval: 15_000,
  });
}

/**
 * The vendor's orders.
 *
 * BRANCH SCOPE (spec §B): pass the header switcher's `branchId` to narrow the
 * board to one branch. The server is authoritative — it applies the caller's own
 * scope on top — and the route declares no querystring schema, so the param is
 * simply ignored by a backend that predates branch scoping. Because
 * `VendorOrder` carries `branchId`, the rows are ALSO narrowed client-side: the
 * same belt-and-braces idiom useVendorBranchesAdmin uses, so the board can never
 * show another branch's orders while a deploy is mid-flight.
 */
export function useVendorOrders(
  params: { status?: string; page?: number; limit?: number; branchId?: string | null } = {}
) {
  const { branchId, ...rest } = params;
  const query = { ...rest, ...(branchId ? { branchId } : {}) };
  return useQuery({
    queryKey: ["vendor-orders", query],
    queryFn: async () => {
      const r = await axiosInstance.get<VendorOrdersResponse>("/api/v1/vendor/orders", {
        params: query,
      });
      const data = r.data;
      if (!branchId) return data;
      return { ...data, items: (data.items ?? []).filter((o) => o.branchId === branchId) };
    },
    refetchInterval: 15_000,
  });
}

export const VENDOR_ORDERS_PAGE_SIZE = 30;

/**
 * The vendor's orders, paged for "Load more", with `q` searched SERVER-side over
 * every order (Trip ID, own order ref, customer name / phone). The Orders page
 * and the Order Chats "New chat" picker both use it.
 *
 * Why not useVendorOrders: that loads one page of 100 and filtered it in the
 * browser, so the 101st order could not be found even by its exact Trip ID.
 * Branch narrowing is the server's too — `branchId` goes over the wire and
 * resolveScope narrows (and 403s a branch outside the caller's scope). A
 * client-side branch filter here would make `count` disagree with the rows.
 */
export function useVendorOrdersPaged(
  params: { status?: string; q?: string; branchId?: string | null } = {},
  options: { enabled?: boolean } = {}
) {
  const { enabled = true } = options;
  const q = params.q?.trim() || undefined;
  const query = {
    ...(params.status ? { status: params.status } : {}),
    ...(q ? { q } : {}),
    ...(params.branchId ? { branchId: params.branchId } : {}),
  };
  return useInfiniteQuery({
    queryKey: ["vendor-orders-paged", query],
    initialPageParam: 1,
    queryFn: async ({ pageParam }) => {
      const r = await axiosInstance.get<VendorOrdersResponse>("/api/v1/vendor/orders", {
        params: { ...query, page: pageParam, limit: VENDOR_ORDERS_PAGE_SIZE },
      });
      return { count: r.data.count, items: r.data.items ?? [] };
    },
    getNextPageParam: nextPageOf,
    enabled,
    refetchInterval: 15_000,
  });
}

// ─── Pick & Pay pending list (#9) ─────────────────────────────────────────────
export type VendorPickAndPayItem = {
  id: string;
  orderNumber: string;
  status: string;
  payableToVendor: number;
  deliveryCharge: number;
  orderTotal: number;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  riderName: string | null;
  riderPhone: string | null;
  pickupPin: string; // the Pick & Pay code the vendor reads to the rider
  pinEventId: string | null;
  expiresAt: string | null;
};

/** Orders awaiting Pick & Pay (arrived_at_vendor) with the vendor code. */
export function useVendorPendingPickAndPay() {
  return useQuery({
    queryKey: ["vendor-pick-and-pay"],
    queryFn: async () => {
      const r = await axiosInstance.get<{
        success: boolean;
        count: number;
        items: VendorPickAndPayItem[];
      }>("/api/v1/vendor/cods/pick-and-pay");
      return r.data.items ?? [];
    },
    refetchInterval: 15_000,
  });
}

// ─── Pending COD list (classified rows, "Pay Riders" tab) ─────────────────────
// GET /api/v1/vendor/cods/pending serializes TWO kinds of pending row and tags
// each via `settlementMode` (same vocabulary as PinEvent.metadata):
//   • cash rows      (`settlementMode: null`)          — the rider holds the
//     customer's cash and owes the vendor; `direction: 'rider_to_vendor'`.
//   • vendor-direct  (`settlementMode: 'vendor_direct'`) — the customer paid the
//     vendor directly, so the money flows the OTHER way: the vendor owes the
//     rider the delivery fee; `direction: 'vendor_to_rider'`, `codAmount: 0`.
// Fold cash totals over `codAmount` ONLY; read `amountDue` for the per-row card.

export type VendorPendingCodItem = {
  id: string;
  orderNumber: string;
  /** #7 optional vendor-supplied order number (their own POS ref). */
  vendorOrderNo: string | null;
  /** VA9 — orders sharing batchId + rider settle as one. */
  batchId: string | null;
  riderId: string | null;
  /** Raw lifecycle status (always `delivered` here). Do NOT render it. */
  status: string;
  deliveredAt: string | null;
  /** Vendor-direct classification tag clients branch on. Covers BOTH
   *  vendor-direct populations — see `feeReason` for which one. */
  settlementMode: "cash" | "vendor_direct" | null;
  /**
   * How the CUSTOMER paid. Load-bearing for copy, not just display: the
   * Pay-Riders card's "{name} paid you by bank" line is factually WRONG for an
   * online order — that customer paid the GATEWAY, which settles to the vendor,
   * and the vendor owes the rider a cash fee out of it. Telling a vendor a bank
   * transfer exists when none does starts a reconciliation dispute.
   */
  paymentType: "cod" | "online" | "hybrid";
  /**
   * WHY the vendor owes the rider cash.
   *   'customer_paid_vendor' — a COD order the customer paid this vendor directly
   *   'online_prepaid'       — an ONLINE order; the gateway settled to the vendor
   * Null on a cash row, and null on older backends (fall back to `paymentType`).
   */
  feeReason: "online_prepaid" | "customer_paid_vendor" | null;
  /** The vendor still owes this rider their online delivery fee. */
  riderFeeOwed: boolean;
  /** `deliveryCharge + surgeAmount` — the rider's full earning, surge included. */
  riderFeeAmount: number;
  /** When the fee was handed over; null while still owed. */
  riderFeeSettledAt: string | null;
  /** Which way the money flows for THIS row. */
  direction: "vendor_to_rider" | "rider_to_vendor";
  codCollectedAt: string | null;
  /** Cash the RIDER holds — 0 on vendor-direct rows so cash totals stay honest. */
  codAmount: number;
  /** What is actually owed for this row, whichever way it flows (card value). */
  amountDue: number;
  payableToVendor: number;
  /** The rider's earning — what the vendor owes on a vendor-direct row. */
  deliveryCharge: number;
  orderTotal: number;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  riderName: string | null;
  riderPhone: string | null;
  // ── VA10 settlement-request overlay ───────────────────────────────────────
  /** True when the rider has started collection (an unverified PIN covers the order). */
  settlementRequested: boolean;
  /** The live code — vendor-issued PINs only; null when the PIN belongs to admin. */
  settlementPin: string | null;
  /**
   * When that code dies. The backend has always sent it; the type omitted it,
   * so a countdown on this row had nothing to read. A 2-minute code with no
   * visible clock is a code the vendor reads out after it has expired.
   */
  settlementPinExpiresAt: string | null;
  pinEventId: string | null;
  settlementType: SettlementType | null;
  // ── COD settlement claim overlay ──────────────────────────────────────────
  /**
   * An ACTIVE claim with admin covers this order (the vendor asked admin to
   * settle this rider's COD). Drives the "Claim with admin" badge. Null — or
   * absent on an older backend — when no active claim covers it; a cleared
   * claim needs no badge because its orders leave this list.
   */
  codClaim?: VendorPendingCodClaim | null;
};

/** `codClaim` on a pending row: the claim that covers it. */
export type VendorPendingCodClaim = {
  conflictId: string;
  status: string;
};

/**
 * Pending rows where money is still owed EITHER WAY, classified per row. Feeds
 * the "Pay Riders" tab on /vendor/settlements — filter `settlementMode ===
 * 'vendor_direct'` there, which covers both populations unchanged. Requested
 * rows float to the top server-side.
 *
 * THREE POPULATIONS now arrive here:
 *   • cash — the rider holds the vendor's COD
 *   • vendor-direct (COD) — the customer paid the vendor directly
 *   • vendor-direct (ONLINE) — the customer paid the gateway, which settles to
 *     the vendor, so the vendor owes the rider their delivery fee in cash.
 *     This one appears from PICKUP onward, not only after delivery: the rider
 *     may collect their fee while standing at the counter, so `status` on such
 *     a row can be `order_picked_up` / `on_the_way` and `deliveredAt` can be
 *     null. Do not assume a delivered row.
 */
export function useVendorPendingCods(branchId?: string | null) {
  return useQuery({
    queryKey: ["vendor-pending-cods", { branchId: branchId ?? null }],
    queryFn: async () => {
      const r = await axiosInstance.get<{
        success: boolean;
        count: number;
        items: VendorPendingCodItem[];
      }>("/api/v1/vendor/cods/pending", {
        // Branch scope (spec §B) — server-authoritative. The route declares no
        // querystring schema, so an older backend ignores the param instead of
        // 400ing. Unlike /vendor/orders the rows carry no branchId, so there is
        // no client-side narrowing to fall back on.
        params: branchId ? { branchId } : undefined,
      });
      return r.data.items ?? [];
    },
    refetchInterval: 15_000,
  });
}

/**
 * The branches this actor may act on. The SERVER scopes the list — a vendor
 * owner gets all of the vendor's branches, a sub-user only its assigned ones —
 * so it doubles as the option list for the header branch switcher (spec §B).
 *
 * `enabled` exists because the switcher lives in the shared AppShell header: an
 * admin/supervisor session must not fire a vendor-scoped request at all.
 */
export function useVendorBranches({ enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: ["vendor-branches"],
    queryFn: async () => {
      const r = await axiosInstance.get<{ success: boolean; data: VendorBranch[] }>(
        "/api/v1/vendor/branches"
      );
      return r.data.data;
    },
    enabled,
    staleTime: 60_000,
    retry: (failureCount, error: unknown) => {
      // If the endpoint 404s (still being deployed), don't retry endlessly.
      const status = (error as { response?: { status?: number } })?.response?.status;
      if (status === 404) return false;
      return failureCount < 2;
    },
  });
}

// ─── Area-rate card (vendor's own delivery areas) ─────────────────────────────
// GET /api/v1/vendor/area-rates[?branchId] — scoped to the JWT vendor (roles
// vendor + vendor_sub). Feeds BOTH the read-only "My delivery areas" page and
// the Area dropdown + fare preview on the vendor order-create form. The preview
// is display-only: the server recomputes the fare at order create.
//
// BRANCH TIER (stage 2b). `branchId` is a RESOLUTION target, not a filter:
// passing one asks for the card that branch's orders will actually price
// against — its own rows, plus the vendor-wide fallback rows for the areas it
// does not override. Omitting it returns the vendor-wide card, byte-identical
// to what this hook requested before branch tiers existed.

export type VendorAreaRateItem = {
  id: string;
  /** Display form — trimmed, inner whitespace collapsed (see lib/area-rates). */
  area: string;
  price: number;
  /** Owning branch, or null for the vendor-wide fallback row. */
  branchId?: string | null;
  /** Server-declared tier. Derived from branchId when an older backend omits it. */
  tier?: "branch" | "vendor";
};

export function useMyAreaRates(branchId?: string | null) {
  return useQuery({
    queryKey: ["vendor-my-area-rates", branchId ?? null],
    queryFn: async () => {
      const r = await axiosInstance.get<{ items: VendorAreaRateItem[] }>(
        "/api/v1/vendor/area-rates"
      );
      // numeric(10,2) may serialize as a string — normalize once, here.
      let items = (r.data.items ?? []).map((item) => ({ ...item, price: Number(item.price) }));

      // Filter the rates to include the specific branch tier and the vendor fallback tier
      if (branchId) {
        items = items.filter(
          (item) => item.branchId === branchId || item.branchId === null || item.tier === "vendor"
        );
      }

      return items;
    },
    staleTime: 60_000,
    retry: (failureCount, error: unknown) => {
      // 404 = endpoint not deployed yet / no card — degrade to today's form.
      const status = (error as { response?: { status?: number } })?.response?.status;
      if (status === 404) return false;
      return failureCount < 2;
    },
  });
}

// ─── Area catalogue for the vendor's own branch zone ──────────────────────────
// GET /api/v1/vendor/branches/:branchId/areas → { items: [{id, zoneId, name, areaKey}] }
//
// The vendor mirror of useZoneAreas (hooks/use-foodgo.ts): the areas that exist
// under the ZONE of the given branch, so the order form offers real catalogue
// entities instead of the rate card's own strings. The branch is passed rather
// than the zone because the vendor JWT scopes what it may read — the server
// resolves branch → zone and checks the branch belongs to the caller.
//
// Degrades the same way as everything else here: a 404/400 leaves the list
// empty and the caller falls back to the card's area names (today's behaviour).

export type VendorAreaItem = {
  id: string;
  zoneId: string;
  name: string;
  areaKey: string;
  isActive?: boolean;
};

export function useMyBranchAreas(branchId?: string | null) {
  return useQuery({
    queryKey: ["vendor-branch-areas", branchId ?? null],
    queryFn: async () => {
      // Path param, NOT ?branchId= — the server resolves branch → zone and
      // checks vendor ownership from the JWT, so the branch belongs in the path.
      // This hook shipped pointing at /vendor/areas?branchId=, which 404s; the
      // query's retry deliberately skips 404, so the zone catalogue never loaded
      // and the picker silently fell back to card-derived strings.
      const r = await axiosInstance.get<{ items: VendorAreaItem[] }>(
        `/api/v1/vendor/branches/${branchId}/areas`
      );
      return r.data.items ?? [];
    },
    enabled: !!branchId,
    staleTime: 60_000,
    retry: (failureCount, error: unknown) => {
      const status = (error as { response?: { status?: number } })?.response?.status;
      if (status === 404 || status === 400) return false;
      return failureCount < 2;
    },
  });
}

export function useVendorDashboardStats() {
  return useQuery({
    queryKey: ["vendor-dashboard-stats"],
    queryFn: async () => {
      const r = await axiosInstance.get<{ success: boolean; data: VendorDashboardStats }>(
        "/api/v1/vendor/dashboard/stats"
      );
      return r.data.data;
    },
    refetchInterval: 30_000,
  });
}

// ─── Mutations ────────────────────────────────────────────────────────────────

export function useCreateVendorOrder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: CreateVendorOrderValues) => {
      const r = await axiosInstance.post<{ success: boolean; data: VendorOrder }>(
        "/api/v1/vendor/orders",
        payload
      );
      return r.data.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["vendor-orders"] });
      void queryClient.invalidateQueries({ queryKey: ["vendor-dashboard-stats"] });
    },
  });
}
