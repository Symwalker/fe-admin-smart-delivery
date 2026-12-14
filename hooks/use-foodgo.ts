// FoodGo backend hooks — React Query against foodgo-backend /api/v1/*.
// All requests go through axiosInstance (which auto-attaches the subdomain header).

import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { axiosInstance } from "@/lib/axios/axios-instance";
import type { CreateAdminOrderValues } from "@/validations/order";
import type { PricingPackage, WalletType } from "@/validations/adminValidation";
import { useCurrentActor } from "@/hooks/use-current-actor";
import { serverErrorCode } from "@/lib/axios/server-error";
import type { OrderPaymentLabel, OrderSettlementSource } from "@/lib/orders/order-display";
import type { DeliveryStatus, WebhookEventType, WebhookState } from "@/validations/api-key-webhook";
import {
  buildAreaRatesTemplateCsv,
  parseAreaRatesCsv,
} from "@/lib/area-rates/parse-area-rates-csv";

// ─── Current actor (/me) ─────────────────────────────────────────────────────
/**
 * Resolved view of the signed-in actor from GET /api/v1/auth/me (rehydrated into
 * the login slice). This is the single accessor the vendor portal uses to gate
 * owner-only surfaces.
 *
 * Role derivation (shared contract):
 *   - owner login resolves to role `vendor` with isSubUser = false
 *   - sub-user login resolves to role `vendor_sub` with isSubUser = true
 *
 * `isVendorOwner` is true for a vendor actor that is NOT a sub-user — use it to
 * show/hide Team, Shifts and Analytics.
 */
export type FoodgoMe = {
  role: string | null;
  vendorId: string | null;
  vendorName: string | null;
  branchId: string | null;
  isOperator: boolean;
  isVendor: boolean;
  /** True when the actor is a vendor sub-user (role `vendor_sub`). */
  isSubUser: boolean;
  /** True when the actor is a vendor owner (vendor, not a sub-user). */
  isVendorOwner: boolean;
  /** False until the login slice has been populated. */
  isReady: boolean;
};

export function useFoodgoMe(): FoodgoMe {
  const actor = useCurrentActor();
  const isSubUser = actor.role === "vendor_sub" || actor.isSubUser;
  return {
    ...actor,
    isSubUser,
    isVendorOwner: actor.isVendor && !isSubUser,
  };
}

// ─── Types matching foodgo-backend serialization ────────────────────────
/** One stop within a multi-pick batch (PRD §8). Mirrors the backend contract. */
export type OrderBatchSibling = {
  id: string;
  orderNumber: string;
  sequence: number;
  status: string;
  vendorId: string;
  vendorName: string | null;
  customerName: string | null;
  customerArea: string | null;
  customerAddress: string | null;
  orderTotal: string;
  codAmount: number;
  currency: string;
  isCurrent: boolean;
};

export type OrderBatch = {
  batchId: string;
  case: "single_vendor" | "multi_vendor";
  orderCount: number;
  vendorCount: number;
  riderId: string | null;
  consolidatedOtpEligible: boolean;
  siblingOrderIds: string[];
  siblings: OrderBatchSibling[];
  codByVendor: {
    vendorId: string;
    vendorName: string | null;
    orderCount: number;
    codTotal: number;
    currency: string;
  }[];
};

export type ActiveSettlementPin = {
  pin: string | null;
  purpose: string;
  expiresAt: string;
  orderCount: number;
  total: string;
  /** When true the pin field is null (masked for admin on settle_per_order / settle_bulk). */
  pinMasked?: boolean;
  /** Present when pinMasked is true so the admin can call reveal-pin. */
  pinEventId?: string;
};

export type Order = {
  id: string;
  orderNumber: string;
  /** #7 optional vendor-supplied order number (their own POS ref). */
  vendorOrderNo?: string | null;
  /** Raw lifecycle status. Do NOT render it — see `displayStatus`. */
  status: string;
  /**
   * VB#7 — the status the UI must show. The backend derives it from `status`
   * PLUS the payment type, which is the only way an online-prepaid order that
   * reached `delivered` can correctly read as "Completed".
   * Optional because it may not be live on every environment yet; render it via
   * lib/orders/order-display.ts, which falls back to a mapped `status`.
   */
  displayStatus?: string | null;
  /** When the order entered its current display stage (ISO) — the stage clock. */
  displayStatusSince?: string | null;
  vendorId: string;
  branchId: string;
  zoneId: string;
  riderId: string | null;
  riderName?: string | null;
  vendorName?: string | null;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  /** Area-rate-card contract — the customer's area (display form), when given at create. */
  customerArea?: string | null;
  pickupName?: string;
  pickupAddress?: string;
  orderTotal: string;
  deliveryCharge: string;
  payableToVendor: string;
  currency: string;
  paymentType: "cod" | "online" | "hybrid";
  /**
   * WHERE the rider settles up (A/B/C), NOT how the customer paid. Reading it as
   * a payment method is what put a "Cash on Delivery" chip on online-paid orders
   * (VB#7) — never derive a payment label from it.
   */
  paymentSubflow: "A" | "B" | "C" | null;
  /** VB#7 — payment chip value, derived server-side from `paymentType` ONLY. */
  paymentLabel?: OrderPaymentLabel | null;
  /** VB#4 — who the rider hands the COD to. `pickup` == Pick & Pay (paid at the counter). */
  settlementSource?: OrderSettlementSource | null;
  /** Wall-clock minutes from order creation to completion. Null while in flight. */
  totalTimeMinutes?: number | null;
  assignedAt?: string | null;
  onTheWayAt?: string | null;
  arrivedAtVendorAt?: string | null;
  pickedUpAt?: string | null;
  arrivedAtCustomerAt?: string | null;
  deliveredAt: string | null;
  codCollectedAt: string | null;
  codSettledAt: string | null;
  zoneName?: string | null;
  codAmount?: number;
  /** Multi-pick / multi-drop (PRD §8). Null for single orders. */
  batchId?: string | null;
  batch?: OrderBatch | null;
  /** Settlement type for this order (additive from Settlement v2). */
  settlementType?: SettlementType | null;
  /** Vendor-attached receipt/invoice photo, uploaded at order create (optional). */
  receiptUrl?: string | null;
  /** Proof-of-delivery / return audit data, stored on the order's JSONB metadata. */
  metadata?: {
    proofPhotoUrl?: string;
    receivedBy?: string;
    rating?: number;
    comment?: string;
    returnReason?: string;
    returnNote?: string;
    /**
     * Partner-integration block, written by the backend's Indolj edge. Absent
     * on portal and CSV orders — read it through lib/orders/awaiting-area.ts
     * rather than poking at it directly, so the "can this be dispatched"
     * question has one owner.
     */
    indolj?: {
      merchantId?: string;
      /** Their order reference, mirrored into vendorOrderNo. */
      orderId?: string;
      /**
       * True while the order has NO resolved delivery area. The order arrived
       * without coordinates (a phone / WhatsApp order), so nothing priced it.
       * PATCH /order/:id/assign answers 422 delivery_area_required until an
       * operator picks the area from the vendor's rate card.
       */
      awaitingArea?: boolean;
      awaitingAreaReason?: string;
      /** What the partner quoted the customer. Reconciliation only — never billed on. */
      quotedDeliveryFee?: number | null;
      /** Set once an operator has priced it. */
      areaSelectedAt?: string;
      areaSelectedBy?: string | null;
      areaRateId?: string;
      areaTier?: "branch" | "vendor";
    } | null;
    /**
     * The pricing trace, written by the backend when the fee was resolved.
     * Only the fields the portal reads are typed; read them through
     * lib/orders/price-source.ts rather than directly.
     */
    pricing?: {
      /** 'area_rate' when a delivery-area price won; otherwise the package / flat rule. */
      mode?: string;
      /**
       * Which tier of the area rate card priced it. 'branch' is the normal
       * case. 'vendor' (vendor-wide fallback) and 'basePrice' (the area's own
       * price, no card row) mean the branch's card did not cover this area —
       * the portal flags those for an operator's check.
       */
      areaTier?: "branch" | "vendor" | "basePrice" | null;
      customerArea?: string | null;
    } | null;
    /**
     * Public vendor API block (/public/v1). Present only on an order that was
     * parked for want of a delivery area — same meaning and same lifecycle as
     * `indolj.awaitingArea` above. Read it through lib/orders/awaiting-area.ts.
     */
    vendorApi?: {
      awaitingArea?: boolean;
      /**
       * "no_coordinates" — no pin and no area sent. "no_coverage" — pin outside
       * every polygon. "area_not_on_card" — the vendor named an area the
       * branch's rate card does not carry (`requestedArea` holds the name).
       */
      awaitingAreaReason?: string;
      requestedArea?: string;
      receivedAt?: string;
      areaSelectedAt?: string;
      areaSelectedBy?: string | null;
      areaRateId?: string;
      areaTier?: "branch" | "vendor";
    } | null;
  } | null;
  // ── Conflict fields (SETTLEMENT.md §6) ──────────────────────────────────
  conflictReason?: string | null;
  conflictResolution?: "admin_paid" | "vendor_paid" | "rider_paid" | null;
  conflictResolvedAt?: string | null;
  conflictResolvedBy?: string | null;
  // ── Settlement PIN visible to admin (P0) ────────────────────────────────
  /** Present only when an issued+unexpired settlement PIN covers this order and the actor is admin. */
  activeSettlementPin?: ActiveSettlementPin | null;
  // ── Pick & Pay pickup PIN visible to admin ───────────────────────────────
  /** Present only when a pick_and_pay pickup PIN is active for this order (admin only). */
  activePickupPin?: ActiveSettlementPin | null;
  // ── Delivery handover PIN visible to admin ───────────────────────────────
  /** Present only when a delivery handover PIN is active for this order (admin only). */
  activeDeliveryPin?: ActiveSettlementPin | null;
  createdAt: string;
  updatedAt: string;
  version: number;
};

export type AdminVendor = {
  id: string;
  /** FK to the vendor's login User. Used as a notification/announcement target id. */
  userId?: string | null;
  name: string;
  code: string;
  status: string;
  isActive: boolean;
  /** Uploaded vendor logo (absolute URL). Null until a logo is uploaded. */
  logoUrl?: string | null;
  ownerName?: string;
  phone?: string;
  email?: string;
  address?: string;
  /** Owner's CNIC, 13 bare digits. New column — null on every pre-existing vendor. */
  cnic?: string | null;
  defaultSubflow?: string;
  billingModel?: string;
  commissionRate?: number;
  /**
   * Axis D — how the delivery fee and the COD cash move for this vendor's NEW
   * orders. Typed to the canonical tuple (not a bare string like the two fields
   * above) so an off-list value cannot reach the PATCH body through
   * useUpdateVendor's Partial<AdminVendor>. Absent on a backend that has not
   * shipped the column yet; every consumer falls back to `cash_wallet`, which is
   * the backend default and today's behaviour.
   */
  walletType?: WalletType;
  /**
   * Axis A delivery-pricing package (P1). Nullable — until set, the backend
   * prices orders with the legacy flat deliveryCharge fallback (backward-compat).
   * Carried automatically into useUpdateVendor's Partial<AdminVendor> PATCH body.
   */
  pricingPackage?: PricingPackage | null;
  /**
   * COD cash riders are currently holding FOR this vendor (3F).
   *
   * The registered pending-COD rule, aggregated server-side per vendor — see
   * `AdminRider.pendingCod` for the definition and the "never re-derive it"
   * rule. INBOUND ONLY: it is what riders owe this vendor, and it deliberately
   * does NOT net off vendor-direct rows where the vendor owes the rider. Those
   * point the other way, and subtracting them would silently blend two
   * different meanings into one number an operator reads as "cash owed to us".
   *
   * Optional: the vendor list is served by a raw factory row today, so the
   * column renders "—" until the batched aggregate ships.
   */
  pendingCod?: number | string | null;
};

/** The wallet type a vendor row resolves to when the column is absent/null. */
export const DEFAULT_WALLET_TYPE: WalletType = "cash_wallet";

export type AdminRider = {
  id: string;
  /** FK to the rider's login User. Used as a notification/announcement target id. */
  userId?: string | null;
  fullName: string;
  /** Zones the rider serves. Compulsory (min 1) on create and edit. */
  zoneIds?: string[];
  code: string;
  phone: string;
  /** Uploaded rider profile photo (absolute URL). Null until a photo is uploaded. */
  photoUrl?: string | null;
  /**
   * CNIC number, canonically 13 bare digits. Nullable and format-unvalidated for
   * legacy rows — `riders.cnic` is STRING(50) and accepted anything until the
   * create-path pattern landed. Edit forms must use `cnicEditable(rider.cnic)`.
   */
  cnic?: string | null;
  availabilityStatus: string;
  /** Admin on/off switch. When false the rider cannot go available or be assigned. */
  isActive?: boolean;
  /**
   * The rider's wallet is below 0 (e.g. admin cleared their COD to a vendor
   * from it), so the SERVER refuses go-online (403) and every assign path
   * (422 rider_wallet_negative) until a top-up brings it back to 0 or more.
   * Server-derived from the live ledger balance — never re-derive it from
   * `walletBalance` here. Undefined on a backend that has not shipped it.
   */
  walletLocked?: boolean;
  rating?: number;
  vehicleType?: string;
  walletBalance?: number | string;
  totalOrders?: number;
  /**
   * COD cash this rider is currently holding (3F) — THE registered
   * field-contract rule, aggregated server-side in one batched grouped query:
   *
   *   Σ codAmount over delivered + paymentType cod + subflow A/C
   *                    + codSettledAt NULL + codCollectedAt NOT NULL
   *
   * (`codAmount` is `orderTotal` for a wallet_billing rider and
   * `payableToVendor` otherwise — a bare SUM(payableToVendor) understates a
   * wallet_billing rider by the fee per order and disagrees with the ledger.)
   *
   * NEVER re-derive this in the admin. Five divergent definitions already
   * coexisted across screens; the whole point of 3F is that the list column,
   * the rider-detail tile and the dashboard tile read ONE server-side rule.
   * It is also NOT the internal `rider:<id>:cod_float` ledger account, which
   * runs negative by design and must never reach a screen.
   *
   * Optional: renders "—" on a backend that has not shipped the aggregate yet.
   */
  pendingCod?: number | string | null;
  joinedAt?: string;
  address?: string | null;
  licensePlate?: string | null;

  // ─── Login identity (from the linked User row, riders.userId → users) ───────
  //
  // NOT columns on `riders`. GET /admin/riders/:id serialises them alongside the
  // rider so an operator can see WHICH login they are about to reset — resetting
  // a password the operator cannot pair with a username is indistinguishable
  // from "the password change did not work", which is how a working endpoint got
  // reported as broken.
  //
  // Every key is optional: an API that has not shipped the serializer yet simply
  // omits them, and the UI must render "unavailable" rather than an empty box or
  // a guess. NEVER recompute the address from the phone — the backend derives
  // `<phone-digits>@foodgo.app` only when Add Rider omitted an email, and legacy
  // rows carry `923…@foodgo.app` while post-normalisation rows carry `03…`. A
  // recomputed address would send the operator to a login that does not exist.

  /** The address the rider signs in with, exactly as stored. */
  loginEmail?: string | null;
  loginUsername?: string | null;
  /** `users.status` — the LOGIN account (active/inactive/suspended). Distinct from
   *  `isActive` (admin suspend switch) and `availabilityStatus` (on duty). */
  userStatus?: string | null;
  lastLoginAt?: string | null;
  /** False when `riders.userId` points at nothing — the rider cannot log in at
   *  all, and a password reset would 409 `no_user`. Undefined = not served yet. */
  hasLoginAccount?: boolean;
};

export type AdminEmployee = {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: string;
  status: string;
  mobileNumber?: string | null;
  employeeType?: string | null;
  permissions?: string[] | null;
  createdAt?: string;
};

// ─── Queries ────────────────────────────────────────────────────────────
export function useOrdersList(
  // zoneId (WS3f) rides the already-working server filter (order.service.js
  // honours ?zoneId=; the list route declares no schema, so nothing strips it).
  params: {
    status?: string;
    limit?: number;
    riderId?: string;
    vendorId?: string;
    zoneId?: string;
    enabled?: boolean;
  } = {}
) {
  const { enabled = true, ...restParams } = params;
  return useQuery({
    queryKey: ["orders", restParams],
    enabled,
    queryFn: async () => {
      const r = await axiosInstance.get<{ count: number; orders: Order[] }>("/api/v1/order", {
        params,
      });
      return r.data;
    },
    refetchInterval: 10000, // Day-1: poll every 10s. Phase 1.5 replace with Socket.io live updates.
  });
}

export function useVendorsList() {
  return useQuery({
    queryKey: ["admin-vendors"],
    queryFn: async () => {
      const r = await axiosInstance.get<{ count: number; items: AdminVendor[] }>(
        "/api/v1/admin/vendors",
        { params: { limit: 100 } }
      );
      return r.data;
    },
  });
}

export function useRidersList() {
  return useQuery({
    queryKey: ["admin-riders"],
    queryFn: async () => {
      const r = await axiosInstance.get<{ count: number; items: AdminRider[] }>(
        "/api/v1/admin/riders",
        { params: { limit: 100 } }
      );
      return r.data;
    },
  });
}

export function useEmployeesList() {
  return useQuery({
    queryKey: ["admin-employees"],
    queryFn: async () => {
      const r = await axiosInstance.get<{ count: number; items: AdminEmployee[] }>(
        "/api/v1/admin/employees",
        { params: { limit: 100 } }
      );
      return r.data;
    },
  });
}

export function useTenantRevenue() {
  return useQuery({
    queryKey: ["tenant-revenue"],
    queryFn: async () => {
      const r = await axiosInstance.get<{
        tenant_id: string;
        revenue: number;
        penalty: number;
        currency: string;
      }>("/api/v1/wallet/tenant/revenue");
      return r.data;
    },
    refetchInterval: 30000,
  });
}

/**
 * One row of the system-wide `audit_log`.
 *
 * `beforeJsonb` / `afterJsonb` are the field-level detail — "what changed", not
 * just "something changed". They exist in two generations and BOTH must render:
 *   • historical rows carry a FULL row snapshot on each side (the generic admin
 *     PATCH handler wrote `row.toJSON()` twice);
 *   • newer rows carry only the changed keys.
 * Diffing the two sides collapses both to the same thing, which is why
 * <AuditFieldDiff> takes the pair rather than a pre-computed list.
 *
 * Deliberately untyped values (`unknown`): an audit row is a snapshot of an
 * arbitrary entity, so anything narrower would be a lie.
 */
export type AuditLogItem = {
  id: number;
  occurredAt: string;
  actorType: string;
  actorId?: string | null;
  /** Resolved operator name, when the API can supply it. */
  actorName?: string | null;
  /** Human-facing operator code (e.g. "A - 01"). NEVER invent one client-side. */
  actorCode?: string | null;
  action: string;
  entityType: string;
  entityId: string;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  beforeJsonb?: Record<string, unknown> | null;
  afterJsonb?: Record<string, unknown> | null;
  source?: string | null;
  reason?: string | null;
};

export type AuditLogParams = {
  entityType?: string;
  entityId?: string;
  actorType?: string;
  actorId?: string;
  action?: string;
  /** ISO date — inclusive lower bound on occurredAt. */
  from?: string;
  /** ISO date — inclusive upper bound on occurredAt. */
  to?: string;
  page?: number;
  limit?: number;
};

/**
 * `options.refetchInterval` is an explicit knob, not a nicety. The default 15 s
 * poll is sized for ONE global feed; the per-rider "recent changes" card on the
 * detail page would otherwise add a second 15 s poll against a table that only
 * ever grows and is not partitioned yet. Entity-scoped callers pass `false` and
 * refresh on demand.
 */
export function useAuditLog(
  params: AuditLogParams = {},
  options: { refetchInterval?: number | false; enabled?: boolean } = {}
) {
  return useQuery({
    queryKey: ["audit-log", params],
    queryFn: async () => {
      const r = await axiosInstance.get<{ count: number; items: AuditLogItem[] }>(
        "/api/v1/admin/audit/logs",
        { params: { limit: 50, ...params } }
      );
      return r.data;
    },
    enabled: options.enabled ?? true,
    refetchInterval: options.refetchInterval ?? 15000,
  });
}

// ─── Nearby Riders ────────────────────────────────────────────────────────────

/**
 * A rider returned by GET /order/:id/nearby-riders.
 * Only online (app open + reporting GPS) riders are returned by the backend.
 * The list is already sorted nearest-first (nulls last).
 */
export type NearbyRider = {
  riderId: string;
  userId: string;
  fullName: string;
  code: string;
  phone: string;
  vehicleType: string | null;
  /** Resolved rider photo (admin-uploaded, else application selfie) or null. */
  photoUrl?: string | null;
  rating: number | null;
  availabilityStatus: string;
  lat: number;
  lng: number;
  distanceKm: number | null;
  lastSeenAgoSec: number;
  /** In-progress rides assigned to this rider (load indicator for the admin). */
  activeRides: number;
  /** Unsettled delivered-COD cash the rider is currently holding. */
  pendingCod: number;
  /** Rider's maxCodFloat — green below it, red at/above it. */
  codLimit: number;
  /** True when the on-duty rider also has a live GPS fix (distance known). */
  online: boolean;
  /** Zones this rider serves + whether they cover this order's zone (#8 filter). */
  zoneIds: string[];
  inOrderZone: boolean;
};

export type NearbyRidersResponse = {
  count: number;
  /**
   * Online riders LEFT OUT of `riders` because their wallet is in minus. The
   * server excludes them (so auto-assign never picks one); this count tells the
   * dispatcher why a rider they can see on the map is not in the list.
   * Optional: an older backend does not send it.
   */
  walletLockedCount?: number;
  /** On-duty riders excluded because their app reported a mock (spoofed) location. */
  mockLocationCount?: number;
  pickup: { lat: number; lng: number } | null;
  riders: NearbyRider[];
};

/**
 * Fetches the online-only riders nearest to the order's pickup location.
 * Polls every 10 s so the list stays fresh while the admin is assigning.
 */
export function useNearbyRiders(orderId: string) {
  return useQuery<NearbyRidersResponse>({
    queryKey: ["nearby-riders", orderId],
    queryFn: async () => {
      const r = await axiosInstance.get<{ success: boolean; data: NearbyRidersResponse }>(
        `/api/v1/order/${orderId}/nearby-riders`
      );
      return r.data.data;
    },
    enabled: !!orderId,
    refetchInterval: 10_000,
  });
}

// ─── Trip events (Feature #2 — order lifecycle timeline) ──────────────────
// Fixed cross-stack contract:
//   GET /api/v1/order/:id/trip-events → { count, events: TripEvent[] }
// Each event captures a state transition (assign/unassign/reassign/cancel/etc.)
// with the actor, before/after status + rider, an optional reason, and the time
// taken since the previous event (durationMs). Events are ordered by `sequence`.

export type TripEventType =
  | "assigned"
  | "unassigned"
  | "reassigned"
  | "cancelled"
  | "created"
  // The rider tapped "start trip" (assigned → on_route_to_pickup). Recorded
  // since the stage-clock change; older orders simply have no such row.
  | "on_route"
  // In-flight rider transitions. The backend has always emitted these; the union
  // just didn't list them, so they fell through to a grey box and a raw
  // `replace(/_/g," ")` label in the timeline.
  | "arrived_at_vendor"
  | "picked_up"
  | "on_the_way"
  | "arrived_at_customer"
  | "delivered"
  // The row that closes the MONEY leg. Nothing wrote it before, which is why the
  // timeline dead-ended at `delivered` while the order header said Completed.
  | "completed"
  | "failed_delivery"
  | "returned"
  | "conflict_raised"
  | "conflict_resolved";

/** How the order's money leg closed. Only ever set on a `completed` event. */
export type TripCompletionMode =
  | "settled_with_vendor"
  | "settled_with_admin"
  | "vendor_direct"
  | "online_prepaid"
  | "pick_and_pay";

export type TripEvent = {
  id: string;
  orderId: string;
  eventType: TripEventType;
  actorType: string;
  actorId: string | null;
  actorName: string | null;
  fromStatus: string | null;
  toStatus: string | null;
  fromRiderId: string | null;
  toRiderId: string | null;
  fromRiderName: string | null;
  toRiderName: string | null;
  reason: string | null;
  durationMs: number | null;
  sequence: number;
  createdAt: string;
  /**
   * TRUE ⇒ this line was RECONSTRUCTED by the server from the order's own record
   * (its settlement timestamp), NOT read from a stored trip event. Set only on
   * the completion line, and only for orders that closed before the completion
   * event was being written.
   *
   * It MUST be rendered as visibly reconstructed. Showing it as an ordinary
   * recorded event would turn a gap in the history into a falsified history,
   * which is worse than the gap. Optional so the existing fixtures — and a
   * backend that hasn't shipped the field yet — still type-check; absent ⇒ a
   * genuine recorded event.
   */
  derived?: boolean;
  /**
   * How the money leg closed. A MODE, never a sentence — the server can't author
   * display text here because `reason` is rendered raw and would be stuck in
   * English (i18n rule #3). Localized through `tripEvents.completion.*`.
   */
  completionMode?: TripCompletionMode | string | null;
  /** Who confirmed the settlement. Both null for online-prepaid (the gateway
   * did) and for a reconstructed line (unknowable — never invented). */
  confirmedByType?: "vendor" | "admin" | string | null;
  confirmedByName?: string | null;
};

export type TripEventsResponse = {
  count: number;
  events: TripEvent[];
  /** Order-level context the endpoint already ships alongside the feed. */
  orderId?: string;
  status?: string;
  displayStatus?: string;
  paymentLabel?: string;
  settlementSource?: string | null;
  totalTimeMinutes?: number | null;
  /** When the order entered its current display stage (ISO). */
  displayStatusSince?: string | null;
};

/**
 * Fetch the trip-event feed for an order. Polls every 10 s so the timeline stays
 * fresh while the admin watches an active delivery.
 */
export function useTripEvents(orderId: string) {
  return useQuery<TripEventsResponse>({
    queryKey: ["trip-events", orderId],
    queryFn: async () => {
      const r = await axiosInstance.get<TripEventsResponse>(`/api/v1/order/${orderId}/trip-events`);
      return r.data;
    },
    enabled: !!orderId,
    refetchInterval: 10000,
  });
}

// ─── Detail queries ───────────────────────────────────────────────────────

export function useOrderById(id: string) {
  return useQuery({
    queryKey: ["order", id],
    queryFn: async () => {
      const r = await axiosInstance.get<Order>(`/api/v1/order/${id}`);
      return r.data;
    },
    enabled: !!id,
    refetchInterval: 10000,
  });
}

export function useRiderById(id: string) {
  return useQuery({
    queryKey: ["rider", id],
    queryFn: async () => {
      const r = await axiosInstance.get<AdminRider>(`/api/v1/admin/riders/${id}`);
      return r.data;
    },
    enabled: !!id,
  });
}

export type RiderEarningsPeriod = {
  gross: number;
  platformFees: number;
  net: number;
};

export type RiderEarningsSummary = {
  today: RiderEarningsPeriod;
  weekly: RiderEarningsPeriod;
  monthly: RiderEarningsPeriod;
  custom?: RiderEarningsPeriod;
};

export function useRiderEarnings(id: string, options?: { from?: string; to?: string }) {
  return useQuery({
    queryKey: ["rider-earnings", id, options?.from, options?.to],
    queryFn: async () => {
      const r = await axiosInstance.get<RiderEarningsSummary>(
        `/api/v1/admin/riders/${id}/earnings`,
        { params: { from: options?.from, to: options?.to } }
      );
      return r.data;
    },
    enabled: !!id,
  });
}

export function useVendorById(id: string) {
  return useQuery({
    queryKey: ["vendor", id],
    queryFn: async () => {
      const r = await axiosInstance.get<AdminVendor>(`/api/v1/admin/vendors/${id}`);
      return r.data;
    },
    enabled: !!id,
  });
}

/**
 * One vendor's `pendingCod` (3F), for the detail page.
 *
 * GET /admin/vendors/:id is the generic getById factory — a raw row with no
 * stats pipeline, so the figure the All Vendors column shows was simply absent
 * on the detail screen. The LIST route is the one that batches the aggregate,
 * and it spreads every query param into the SQL `where`, so `?id=<uuid>` narrows
 * it to exactly this vendor — same number, same rule, no second aggregate to
 * drift from the column.
 */
export function useVendorPendingCod(id: string) {
  return useQuery({
    queryKey: ["admin-vendors", { id, stat: "pendingCod" }],
    queryFn: async () => {
      const r = await axiosInstance.get<{ count: number; items: AdminVendor[] }>(
        "/api/v1/admin/vendors",
        { params: { id, limit: 1 } }
      );
      // Guard: if the backend ever ignores `id`, don't report another vendor's cash.
      const item = r.data.items.find((v) => v.id === id) ?? null;
      return item?.pendingCod ?? null;
    },
    enabled: !!id,
    staleTime: 10_000,
    refetchInterval: 30_000,
  });
}

// ─── Mutations ────────────────────────────────────────────────────────────

export function useCreateEmployee() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: {
      firstName: string;
      lastName: string;
      email: string;
      password?: string;
      mobileNumber?: string;
      employeeType?: string;
      permissions: string[];
    }) => {
      const r = await axiosInstance.post<AdminEmployee>("/api/v1/admin/employees", payload);
      return r.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin-employees"] });
    },
  });
}

export function useUpdateEmployee() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      ...payload
    }: { id: string } & Partial<{
      firstName: string;
      lastName: string;
      email: string;
      password?: string;
      status: string;
      mobileNumber?: string;
      employeeType?: string;
      permissions: string[];
    }>) => {
      const r = await axiosInstance.patch<AdminEmployee>(`/api/v1/admin/employees/${id}`, payload);
      return r.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin-employees"] });
    },
  });
}

export function useAssignRider() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ orderId, riderId }: { orderId: string; riderId: string }) => {
      const r = await axiosInstance.patch<Order>(`/api/v1/order/${orderId}/assign`, { riderId });
      return r.data;
    },
    onSuccess: (_data, { orderId }) => {
      // Invalidate both the individual order and the full orders list so the
      // page re-renders as the active variant and the load board badge updates.
      void queryClient.invalidateQueries({ queryKey: ["order", orderId] });
      void queryClient.invalidateQueries({ queryKey: ["orders"] });
    },
    onError: (err, { orderId }) => {
      // 422 rider_wallet_negative: the rider was locked after this list was
      // fetched. The next read excludes them, so re-read now rather than leave
      // a row on screen whose Assign button can only fail again.
      if (serverErrorCode(err) === "rider_wallet_negative") {
        void queryClient.invalidateQueries({ queryKey: ["nearby-riders", orderId] });
      }
    },
  });
}

/**
 * Price a partner order that arrived without a map pin, by picking a row from
 * the vendor's area rate card.
 *
 *   PATCH /api/v1/order/:id/delivery-area { areaRateId }
 *
 * `areaRateId` is a vendor_area_rates row id — NOT an area name. The row carries
 * the exact price and tier the operator saw on screen, so what the vendor is
 * billed is what was chosen; a name would be re-resolved server-side and could
 * land on a different tier.
 *
 * Succeeding clears `metadata.indolj.awaitingArea`, which is what unblocks
 * assignment — so the nearby-riders panel has to re-read too, not just the order.
 */
export function useSetOrderDeliveryArea() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ orderId, areaRateId }: { orderId: string; areaRateId: string }) => {
      const r = await axiosInstance.patch<{
        id: string;
        order_number: string | null;
        status: string;
        version: number;
        customerArea: string | null;
        deliveryCharge: number | null;
        customerDeliveryFee: number | null;
        payableToVendor: number | null;
        awaitingArea: boolean;
      }>(`/api/v1/order/${orderId}/delivery-area`, { areaRateId });
      return r.data;
    },
    onSuccess: (_data, { orderId }) => {
      void queryClient.invalidateQueries({ queryKey: ["order", orderId] });
      void queryClient.invalidateQueries({ queryKey: ["orders"] });
      // The assign panel renders off this list and is gated on the same flag —
      // without it the riders stay greyed out until the next 10s poll.
      void queryClient.invalidateQueries({ queryKey: ["nearby-riders", orderId] });
    },
  });
}

// The per-order auto-assign hook (useAutoAssignRider / AutoAssignResult) used to
// live here. Auto-assign is now a master toggle plus a bulk "assign pending now"
// action — both in hooks/use-auto-assign.ts — and the order detail page was this
// hook's only consumer, so keeping it would leave an exported hook nobody calls.
// The backend route PATCH /order/:id/auto-assign stays: it is a documented
// single-order API and orderService.autoAssignRider is what the sweep calls.

/**
 * Cancel an order (Feature #2). Reason is required by the contract:
 *   PATCH /api/v1/order/:id/cancel { reason }
 * Invalidates the order, its nearby-riders list, the trip-event feed and the
 * orders board so every surface reflects the cancellation immediately.
 */
export function useCancelOrder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ orderId, reason }: { orderId: string; reason: string }) => {
      const r = await axiosInstance.patch<Order>(`/api/v1/order/${orderId}/cancel`, { reason });
      return r.data;
    },
    onSuccess: (_data, { orderId }) => {
      void queryClient.invalidateQueries({ queryKey: ["order", orderId] });
      void queryClient.invalidateQueries({ queryKey: ["nearby-riders", orderId] });
      void queryClient.invalidateQueries({ queryKey: ["trip-events", orderId] });
      void queryClient.invalidateQueries({ queryKey: ["orders"] });
    },
  });
}

/**
 * Reassign an active order back to the unassigned pool (Feature #2). Reason is
 * optional:
 *   PATCH /api/v1/order/:id/reassign { reason? }
 * On success the order returns to pending_assignment, so the detail page flips
 * back to the unassigned / nearby-riders view. Invalidates the order, its
 * nearby-riders list, the trip-event feed and the orders board.
 */
export function useReassignOrder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ orderId, reason }: { orderId: string; reason?: string }) => {
      const r = await axiosInstance.patch<Order>(
        `/api/v1/order/${orderId}/reassign`,
        reason ? { reason } : {}
      );
      return r.data;
    },
    onSuccess: (_data, { orderId }) => {
      void queryClient.invalidateQueries({ queryKey: ["order", orderId] });
      void queryClient.invalidateQueries({ queryKey: ["nearby-riders", orderId] });
      void queryClient.invalidateQueries({ queryKey: ["trip-events", orderId] });
      void queryClient.invalidateQueries({ queryKey: ["orders"] });
    },
  });
}

export function useCreateRider() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: {
      fullName: string;
      phone: string;
      email: string;
      password: string;
      vehicleType: string;
      licensePlate: string;
      address: string;
      /**
       * CNIC number — 13 bare digits (`toCnic()` from validations/field-contracts).
       * POST /admin/riders/full carries an ajv `pattern`, so a wrong-length value
       * is a 400, not a silent drop. Optional: the route does not require it.
       */
      cnic?: string;
      category?: string;
      /** WS3d — optional zone assignment; POST /admin/riders/full whitelists it. */
      zoneIds?: string[];
      // Lane-G KYC (optional at the API; the Add Rider form sends them). When
      // `guarantors` is present the backend creates the rider via the onboarding
      // + approve path so the docs + guarantors reuse the #9 storage.
      cnicFrontUrl?: string;
      cnicBackUrl?: string;
      licenseUrl?: string;
      /** Profile picture → riders.photoUrl (POST /admin/riders/full whitelists it). */
      photoUrl?: string;
      billPhotoUrl?: string;
      /** Rider selfie — reaches kycDocuments as type 'selfie', the same slot the
       *  self-onboarding path writes. The body is additionalProperties:false. */
      selfieUrl?: string;
      guarantors?: {
        name: string;
        contact: string;
        address: string;
        cnicFrontUrl: string;
        cnicBackUrl: string;
      }[];
    }) => {
      const r = await axiosInstance.post<AdminRider>("/api/v1/admin/riders/full", payload);
      return r.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin-riders"] });
    },
  });
}

export function useCreateVendor() {
  const queryClient = useQueryClient();
  return useMutation({
    // Use /vendors/full — it creates a User + Vendor so the vendor can sign in.
    // Plain POST /vendors only inserts a Vendor row with NO login account, which
    // is why form-created vendors couldn't log in. That route has
    // additionalProperties:false, so send only the fields it accepts.
    mutationFn: async (payload: {
      name: string;
      ownerName?: string;
      phone?: string;
      email: string;
      password: string;
      // Axis A pricing package (P1). Optional — omitted requests behave exactly
      // as before (vendor stays on the flat fallback). The /vendors/full route
      // whitelists pricingPackage, so it is persisted atomically with the User.
      pricingPackage?: PricingPackage | null;
      // Vendor branding logo (uploaded mediaUrl). The /vendors/full route now
      // whitelists logoUrl, so it persists atomically with the User+Vendor.
      logoUrl?: string | null;
      /**
       * Owner's CNIC — 13 bare digits. Sent ONLY when non-empty: the route is
       * additionalProperties:false, so if the backend's `vendors.cnic` column +
       * VENDOR_BODY_PROPERTIES entry are not yet deployed this key is a 400.
       * Omitting it when blank keeps every existing create path working, and
       * makes the failure loud and attributable rather than silent when it isn't.
       */
      cnic?: string;
      // AP#11 location hierarchy + address. These were silently dropped before,
      // so the values typed on the Add-Vendor form never reached the server.
      address?: string;
      cityId?: string;
      area?: string;
      block?: string;
      // Commercial terms. The form collects all three and /vendors/full accepts
      // them, but this mutation used to omit them from the POST body — so an
      // admin could pick "Commission / 15%" and the vendor was created on the
      // default terms with no warning. commissionRate travels as a PERCENT
      // (15 = 15%); the backend stores the fraction (0.1500).
      defaultSubflow?: "A" | "B" | "C";
      billingModel?: string;
      commissionRate?: number;
      /**
       * Axis D wallet type. Sent ONLY when the form actually picked one: the
       * /vendors/full route is additionalProperties:false, so posting the key
       * against a backend that has not shipped `walletType` yet would 400 the
       * whole create. Omitting it leaves the vendor on the backend default
       * (`cash_wallet`) — today's behaviour — and keeps the failure loud and
       * attributable rather than silent when the column IS deployed.
       */
      walletType?: WalletType;
      /**
       * Indolj partner merchant id, mapped atomically with the vendor.
       *
       * MUST also be added to the POST body below — this mutation builds an
       * explicit allowlist rather than spreading `payload`, so a key that is
       * typed here but not forwarded there is collected by the form, validated,
       * and then silently dropped. That is exactly how address/cityId/area/block
       * were lost before, and how this field was lost when it first shipped:
       * the vendor was created with no mapping and no error anywhere.
       */
      indoljMerchantId?: string;
      /**
       * Saved payout bank account — what the vendor's withdrawal form
       * "Prefetch" fills in. Forwarded below only when non-blank (the route
       * declares minLength / a pattern, so "" would 400 the create).
       */
      payoutBankName?: string;
      payoutAccountTitle?: string;
      payoutIban?: string;
      /**
       * WS3e — optional first branch, created atomically with the vendor.
       * /vendors/full whitelists the nested object; the form's superRefine
       * guarantees name/address/zoneId are all present when branch is sent.
       */
      branch?: {
        name?: string;
        address?: string;
        zoneId?: string;
        lat?: number;
        lng?: number;
      };
    }) => {
      const r = await axiosInstance.post<AdminVendor>("/api/v1/admin/vendors/full", {
        name: payload.name,
        ownerName: payload.ownerName,
        phone: payload.phone,
        email: payload.email,
        password: payload.password,
        // Strip empty repeater arrays — they 400 the request (minItems:1).
        pricingPackage: prunePricingPackage(payload.pricingPackage),
        logoUrl: payload.logoUrl,
        cnic: payload.cnic || undefined,
        address: payload.address,
        // Empty select → omit rather than sending "" (the route expects a uuid).
        cityId: payload.cityId || undefined,
        area: payload.area || undefined,
        block: payload.block || undefined,
        defaultSubflow: payload.defaultSubflow || undefined,
        billingModel: payload.billingModel || undefined,
        walletType: payload.walletType || undefined,
        commissionRate:
          payload.commissionRate === undefined || Number.isNaN(payload.commissionRate)
            ? undefined
            : payload.commissionRate,
        // Omitted when blank: the route is additionalProperties:false and
        // declares minLength:1, so posting "" would 400 every ordinary vendor.
        indoljMerchantId: payload.indoljMerchantId || undefined,
        payoutBankName: payload.payoutBankName || undefined,
        payoutAccountTitle: payload.payoutAccountTitle || undefined,
        payoutIban: payload.payoutIban || undefined,
        // WS3e — omit entirely when the form's branch section was left empty.
        branch: payload.branch,
      });
      return r.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin-vendors"] });
    },
  });
}

// ─── Admin branches ───────────────────────────────────────────────────────────
// GET /api/v1/admin/branches — lists ALL branches across all vendors.
// The branch model exposes: id, vendorId, zoneId, name, address, phone, lat, lng,
// status, isActive, plus timestamps. The generic list handler returns raw DB rows
// so vendorName / zoneName are NOT joined — callers show vendor name separately if needed.
// We augment with the vendorName from the vendors list when rendering the picker.

export type AdminBranch = {
  id: string;
  vendorId: string;
  zoneId: string;
  name: string;
  address: string;
  phone?: string | null;
  lat?: number | null;
  lng?: number | null;
  status?: string;
  isActive?: boolean;
  createdAt?: string;
  updatedAt?: string;
};

export function useAdminBranches() {
  return useQuery({
    queryKey: ["admin-branches"],
    queryFn: async () => {
      const r = await axiosInstance.get<{ count: number; items: AdminBranch[] }>(
        "/api/v1/admin/branches",
        { params: { limit: 200 } }
      );
      return r.data.items;
    },
    staleTime: 60_000,
    retry: (failureCount, error: unknown) => {
      const status = (error as { response?: { status?: number } })?.response?.status;
      if (status === 404) return false;
      return failureCount < 2;
    },
  });
}

/**
 * Fetch branches scoped to a single vendor.
 * Prefers the server-side ?vendorId= filter; if the endpoint returns all branches
 * (i.e. the backend filter is not yet deployed) the results are still correct because
 * the query key includes vendorId and won't pollute other callers' caches.
 */
export function useVendorBranchesAdmin(vendorId: string) {
  return useQuery({
    queryKey: ["admin-branches", { vendorId }],
    queryFn: async () => {
      const r = await axiosInstance.get<{ count: number; items: AdminBranch[] }>(
        "/api/v1/admin/branches",
        { params: { vendorId, limit: 200 } }
      );
      // Guard: if the backend ignores the filter, apply it client-side.
      const items = r.data.items.filter((b) => b.vendorId === vendorId);
      return items;
    },
    enabled: !!vendorId,
    staleTime: 60_000,
    retry: (failureCount, error: unknown) => {
      const status = (error as { response?: { status?: number } })?.response?.status;
      if (status === 404) return false;
      return failureCount < 2;
    },
  });
}

export type CreateBranchPayload = {
  vendorId: string;
  zoneId: string;
  name: string;
  address: string;
  phone?: string;
  lat: number;
  lng: number;
  operatingHoursOpen?: string;
  operatingHoursClose?: string;
};

export function useCreateBranch() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: CreateBranchPayload) => {
      const r = await axiosInstance.post<AdminBranch>("/api/v1/admin/branches", payload);
      return r.data;
    },
    onSuccess: (_data, { vendorId }) => {
      // Invalidate both the vendor-scoped and the global branch lists.
      void queryClient.invalidateQueries({ queryKey: ["admin-branches", { vendorId }] });
      void queryClient.invalidateQueries({ queryKey: ["admin-branches"] });
    },
  });
}

/**
 * PATCH /api/v1/admin/branches/:id — edit an existing branch.
 *
 * The backend route has always existed (the generic update factory, audited);
 * there was simply no hook and no form, so a branch could be created and never
 * corrected. Mirrors useCreateBranch's invalidation so the vendor-scoped and
 * global lists both refresh.
 *
 * Admin-only server-side (requireRole('admin') on the route).
 */
export type UpdateBranchPayload = Partial<Omit<CreateBranchPayload, "vendorId">> & {
  id: string;
  /** Not sent — used to invalidate the vendor-scoped list. */
  vendorId: string;
};

export function useUpdateBranch() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, vendorId: _vendorId, ...patch }: UpdateBranchPayload) => {
      const r = await axiosInstance.patch<AdminBranch>(`/api/v1/admin/branches/${id}`, patch);
      return r.data;
    },
    onSuccess: (_data, { vendorId }) => {
      void queryClient.invalidateQueries({ queryKey: ["admin-branches", { vendorId }] });
      void queryClient.invalidateQueries({ queryKey: ["admin-branches"] });
    },
  });
}

/**
 * The vendor balance-limit override, ADMIN ONLY.
 *
 * Sending these only REQUESTS the override — the server decides from the JWT
 * role (vendor.service.assertOrderPlacementAllowed), never from the body, and
 * answers `403 force_override_not_allowed` to anyone else. So this is safe to
 * expose on the type: it cannot grant anything.
 */
export type CreateOrderOverride = {
  forceOverride?: boolean;
  /** Min 10 chars, enforced server-side (400 force_override_reason_required). */
  forceOverrideReason?: string;
};

export function useCreateOrder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: CreateAdminOrderValues & CreateOrderOverride) => {
      const r = await axiosInstance.post<{ success: boolean; data: Order }>(
        "/api/v1/order",
        payload
      );
      return r.data.data ?? r.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["orders"] });
    },
  });
}

// ─── Vendor area-rate cards (per-vendor delivery pricing by named area) ───────
// Cross-stack contract (admin web + Flutter vendor + backend build against it):
//   GET  /api/v1/admin/vendors/:id/area-rates[?branchId]  → { items: [{id, area, price, branchId, tier}] }
//   POST /api/v1/admin/vendors/:id/area-rates/import      { rows, replace, branchId? } → { imported, skipped }
//   GET  /api/v1/admin/vendors/area-rates/template        → text/csv
//   GET  /api/v1/vendor/area-rates (vendor-scoped)        → hooks/use-vendor.ts
// Fare resolution is SERVER-authoritative: the card feeds a client-side fare
// PREVIEW only; the backend recomputes deliveryCharge from normalize(customerArea).
//
// TIERS. A rate row is either BRANCH-tier (branchId set — applies to that branch's
// orders only) or VENDOR-tier (branchId null — the fallback for every branch that
// does not override the area). Resolution is branch → vendor → pricing package →
// legacy flat, and it happens on the server; `tier` is here so a management view
// can say WHICH row won without re-deriving the rule.
//
// The list request is the only place the distinction is expressible on the wire:
//   no branchId  → every tier, each row tagged (the admin management view)
//   branchId=X   → the RESOLVED card for branch X (branch rows + vendor rows for
//                  the areas X does not override), still tagged per row
// "Vendor-tier only" has no wire form, so the management view asks for every tier
// and filters client-side — see components/shared/vendor-area-rates-section.tsx.

/** Which tier a rate row belongs to. Absent on a backend that predates branch tiers. */
export type AreaRateTier = "branch" | "vendor";

export type VendorAreaRate = {
  id: string;
  /** Display form — trimmed, inner whitespace collapsed (see lib/area-rates). */
  area: string;
  price: number;
  /** Owning branch, or null for the vendor-wide fallback row. */
  branchId?: string | null;
  /** Server-declared tier. Derived from branchId when an older backend omits it. */
  tier?: AreaRateTier;
  /** The catalogue area this row prices. Absent on legacy rows matched by areaKey. */
  areaId?: string | null;
  /** Zone the priced area belongs to, when the row resolved to a catalogue area. */
  zoneId?: string | null;
  zoneName?: string | null;
};

/**
 * One row the import endpoint accepts. `area` is the DISPLAY form; the server
 * derives areaKey with the same normalizer this stack owns in
 * lib/area-rates/area-rate-contract.ts.
 *
 * `zone` is the 3-column CSV's first column, carried as the zone's DISPLAY NAME
 * rather than an id: the sheet is name-keyed, both stacks normalize names the
 * same way, and the server has to validate the name against its own `zones`
 * table regardless — a client-supplied id would still need the same lookup.
 * It is OMITTED (not sent as null) for a 2-column upload, because the import
 * route is additionalProperties:false and an unknown key against a backend that
 * has not shipped zone-aware import would 400 the entire card. Same rule the
 * `branchId` key follows below.
 */
export type AreaRateImportRow = {
  area: string;
  price: number;
  zone?: string;
};

export type AreaRateImportResult = {
  imported: number;
  skipped: { row: number; area: string; reason: string }[];
};

/**
 * A vendor's area-rate card (admin view). Disabled until a vendor is chosen; a
 * 404 (endpoint not deployed / vendor without a card route) is not retried so
 * the order form degrades to today's behavior instead of spinning.
 *
 * `branchId` is the RESOLUTION target, not a filter: passing one asks the server
 * for the card that branch's orders would actually price against. Omitting it
 * (the default, and what the order forms do) is byte-identical to the request
 * this hook made before branch tiers existed.
 */
export const INDOLJ_HANDOVER_KEY = "indolj-handover" as const;

export type IndoljHandoverBranch = {
  branchId: string;
  name: string;
  address: string | null;
  /** False when the branch is paused or closed. The id stays valid either way. */
  isActive: boolean;
};

export type IndoljHandoverVendor = {
  vendorId: string;
  vendorName: string | null;
  vendorCode: string | null;
  indoljMerchantId: string;
  isActive: boolean;
  branches: IndoljHandoverBranch[];
};

/**
 * Every Indolj-mapped vendor with the branch ids Indolj must send as
 * `?branch_id=…`. This is the configuration ops hands the partner at go-live and
 * whenever a branch is added — without it, an integrator cannot place a single
 * order, because our branch id is a UUID they have no way to guess.
 */
export function useIndoljHandover(options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: [INDOLJ_HANDOVER_KEY],
    queryFn: async () => {
      const r = await axiosInstance.get<{ success: boolean; items: IndoljHandoverVendor[] }>(
        "/api/v1/admin/indolj/merchants"
      );
      return r.data.items ?? [];
    },
    enabled: options.enabled !== false,
    staleTime: 30_000,
  });
}

/** Stable key — the section and its mutation must not guess at a literal. */
export const VENDOR_INDOLJ_KEY = "vendor-indolj-merchant" as const;

export type VendorIndoljMerchant = {
  vendorId: string;
  /** Their merchant id, or null when this vendor does not sell through Indolj. */
  indoljMerchantId: string | null;
};

/**
 * The vendor's Indolj merchant id.
 *
 * A null is the ANSWER for an ordinary vendor, not a missing value — most
 * vendors are not Indolj clients. So a 404 is not retried: it would mean the
 * vendor itself is gone, which retrying cannot fix.
 */
export function useVendorIndoljMerchant(vendorId: string) {
  return useQuery({
    queryKey: [VENDOR_INDOLJ_KEY, vendorId],
    queryFn: async () => {
      const r = await axiosInstance.get<{ success: boolean; data: VendorIndoljMerchant }>(
        `/api/v1/admin/vendors/${vendorId}/indolj-merchant`
      );
      return r.data.data;
    },
    enabled: !!vendorId,
    staleTime: 60_000,
    retry: (failureCount, error: unknown) => {
      const status = (error as { response?: { status?: number } })?.response?.status;
      if (status === 404) return false;
      return failureCount < 2;
    },
  });
}

/**
 * Map, re-map or UNMAP a vendor's Indolj merchant id.
 *
 * `null` unmaps — the vendor stops being reachable from Indolj and their orders
 * are refused again. That is a real operation (a restaurant leaves Indolj), so
 * it is an explicit null rather than something achieved by clearing a field and
 * hoping. A 409 means the id already belongs to another vendor; surface the
 * server's message rather than a generic failure, because the operator needs to
 * know WHICH vendor holds it.
 */
export function useSetVendorIndoljMerchant() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      vendorId,
      indoljMerchantId,
    }: {
      vendorId: string;
      indoljMerchantId: string | null;
    }) => {
      const r = await axiosInstance.patch<{ success: boolean; data: VendorIndoljMerchant }>(
        `/api/v1/admin/vendors/${vendorId}/indolj-merchant`,
        { indoljMerchantId }
      );
      return r.data.data;
    },
    onSuccess: (data, { vendorId }) => {
      // The response IS the new state — seed it rather than round-tripping.
      queryClient.setQueryData([VENDOR_INDOLJ_KEY, vendorId], data);
      // The vendor detail/list views may badge an Indolj vendor.
      void queryClient.invalidateQueries({ queryKey: ["vendor", vendorId] });
      // Mapping or unmapping adds/removes a vendor from the partner handover
      // sheet, so the sheet is stale the moment this resolves.
      void queryClient.invalidateQueries({ queryKey: [INDOLJ_HANDOVER_KEY] });
    },
  });
}

export function useVendorAreaRatesAdmin(vendorId: string, branchId?: string) {
  return useQuery({
    queryKey: ["vendor-area-rates", vendorId, branchId ?? null],
    queryFn: async () => {
      const r = await axiosInstance.get<{ items: VendorAreaRate[] }>(
        `/api/v1/admin/vendors/${vendorId}/area-rates`
      );
      // numeric(10,2) may serialize as a string — normalize once, here, so every
      // consumer works with numbers.
      let items = (r.data.items ?? []).map((item) => ({ ...item, price: Number(item.price) }));

      // Filter the rates to include the specific branch tier and the vendor fallback tier
      if (branchId) {
        items = items.filter(
          (item) => item.branchId === branchId || item.branchId === null || item.tier === "vendor"
        );
      }

      return items;
    },
    enabled: !!vendorId,
    staleTime: 60_000,
    retry: (failureCount, error: unknown) => {
      const status = (error as { response?: { status?: number } })?.response?.status;
      if (status === 404) return false;
      return failureCount < 2;
    },
  });
}

/**
 * Replace-import a vendor's area-rate card from client-parsed CSV rows.
 * `replace: true` wipes the TARGETED card first, which is what makes a re-upload
 * of the same sheet idempotent. The response surfaces per-row skips — show them;
 * never swallow.
 *
 * TARGET (and the reason replace is safe): `branchId` selects WHICH card is
 * replaced. With a branchId only that branch's rows are wiped and rewritten;
 * without one only the vendor-wide fallback rows are. A branch import can
 * therefore never destroy the fallback or a sibling branch's card.
 *
 * The key is omitted from the body when there is no branch target rather than
 * sent as `null`: the import route is additionalProperties:false, so an explicit
 * key against a backend that has not shipped branch tiers would 400 the whole
 * import. Omitting it lands on the server-side `branchId = null` default, which
 * is the vendor-wide card — exactly what this hook did before. Same rule the
 * `cnic` key follows on the vendor-create body above.
 */
export function useImportVendorAreaRates() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      vendorId,
      rows,
      replace = true,
      branchId = null,
    }: {
      vendorId: string;
      rows: AreaRateImportRow[];
      replace?: boolean;
      /** Branch to replace the card of; null/omitted targets the vendor-wide fallback. */
      branchId?: string | null;
    }) => {
      const r = await axiosInstance.post<
        { success?: boolean; data?: AreaRateImportResult } & AreaRateImportResult
      >(`/api/v1/admin/vendors/${vendorId}/area-rates/import`, {
        // Drop a `zone: undefined` key rather than serializing it — see the
        // AreaRateImportRow doc: an unknown key is a 400 on the whole card.
        rows: rows.map(({ area, price, zone }) => (zone ? { area, price, zone } : { area, price })),
        replace,
        ...(branchId ? { branchId } : {}),
      });
      // Tolerate both envelope styles used across this backend ({success,data} vs bare).
      return r.data.data ?? { imported: r.data.imported, skipped: r.data.skipped ?? [] };
    },
    onSuccess: (_data, { vendorId }) => {
      // Prefix match — invalidates every branch target's cache entry for this
      // vendor, not just the one that was imported. A branch import shifts what
      // the "all tiers" management list shows, so a narrower key would leave a
      // stale table on screen.
      void queryClient.invalidateQueries({ queryKey: ["vendor-area-rates", vendorId] });
      // The import auto-creates areas under the named zones, so the catalogue
      // the order forms read is stale the moment a card lands.
      void queryClient.invalidateQueries({ queryKey: ["admin-zone-areas"] });
    },
  });
}

/**
 * Download the canonical "Zone, Area, Delivery Charges" CSV template.
 * Goes through axiosInstance (a bare <a href> would not carry the JWT /
 * x-subdomain headers) and hands the bytes to the browser as a file download.
 *
 * The template BYTES are the same for every BRANCH — the branch is chosen in the
 * UI, not in the file, so a branch column in the CSV would be a second, silently
 * conflicting source of truth. The ZONE is different: it varies per ROW (one
 * upload can price several zones), which is exactly why it lives in the file.
 * Only the saved FILENAME varies by branch, and it is built here rather than
 * requested from the server: `a.download` already overrides any
 * Content-Disposition the server sends, so a `?branchId=` param would buy
 * nothing while risking a 400 on a backend that has not shipped the querystring.
 *
 * THE SHAPE GUARD. The server owns the template endpoint, so we keep asking it —
 * but the admin's own parser is what has to READ the filled-in sheet back, and a
 * legacy 2-column template hands the operator a file whose every row comes back
 * as `unknownZone`. So the fetched bytes are checked with that same parser, and
 * a template that predates the zone column is replaced with the canonical one
 * (seeded with real zone names, so the sample rows import as-is). When the
 * backend ships the 3-column template this guard becomes a no-op; if the
 * endpoint is missing entirely we still hand over a correct file.
 */
export function useAreaRateTemplateDownload() {
  return useMutation({
    mutationFn: async (target?: { branchName?: string | null; zoneNames?: string[] }) => {
      const fallback = buildAreaRatesTemplateCsv(target?.zoneNames ?? []);
      try {
        const r = await axiosInstance.get<string>("/api/v1/admin/vendors/area-rates/template", {
          responseType: "text",
          // axios still tries JSON.parse on text/csv without this hint in some
          // adapters — transformResponse identity keeps the body verbatim.
          transformResponse: [(data: string) => data],
        });
        const csv = typeof r.data === "string" ? r.data : "";
        return parseAreaRatesCsv(csv).hasZoneColumn ? csv : fallback;
      } catch {
        return fallback;
      }
    },
    onSuccess: (csv, target) => {
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = areaRateTemplateFilename(target?.branchName);
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    },
  });
}

/**
 * `area-rates-template.csv`, or `area-rates-template-<branch>.csv` when the
 * upload is targeted at a branch — so three downloaded templates for three
 * branches do not land in ~/Downloads as template(1).csv, template(2).csv.
 * The branch name is slugged because it is operator-typed free text and goes
 * straight into a filename.
 */
export function areaRateTemplateFilename(branchName?: string | null): string {
  const slug = (branchName ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return slug ? `area-rates-template-${slug}.csv` : "area-rates-template.csv";
}

// ─── Zones ────────────────────────────────────────────────────────────────────

// GET /api/v1/admin/zones declares no Fastify response schema, so it serializes
// the FULL Zone row. Everything past `name` is optional: every existing consumer
// reads only id/name, and the extras let the areas map show a zone's city, slug
// and active state without a second request.
export type AdminZone = {
  id: string;
  name: string;
  code?: string;
  slug?: string;
  cityId?: string | null;
  description?: string | null;
  centerLat?: number | null;
  centerLng?: number | null;
  isActive?: boolean;
};

export type MapArea = {
  id: string;
  name: string;
  areaKey: string;
  zoneId: string;
  polygon: any;
  basePrice: number | null;
  isActive: boolean;
};

export function usePolygonsList() {
  return useQuery({
    queryKey: ["areas-polygons"],
    queryFn: async () => {
      const r = await axiosInstance.get<{ success: boolean; items: MapArea[] }>(
        "/api/v1/admin/areas/polygons"
      );
      return r.data.items;
    },
  });
}

export function useCreatePolygon() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: {
      zoneId: string;
      name: string;
      polygon?: any;
      basePrice?: number;
    }) => {
      const r = await axiosInstance.post<{ success: boolean; item: MapArea }>(
        "/api/v1/admin/areas",
        payload
      );
      return r.data.item;
    },
    // RETURNED, not `void`ed. React Query awaits a promise returned from
    // onSuccess before flipping the mutation out of `isPending`, so "saving"
    // spans the refetch as well as the write. Until that refetch lands the map
    // is still drawing the PREVIOUS geometry, and letting the UI go
    // interactive there is what allowed a click to land mid-save.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["areas-polygons"] }),
  });
}

export function useUpdatePolygon() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      ...payload
    }: {
      id: string;
      name?: string;
      polygon?: any;
      basePrice?: number;
      isActive?: boolean;
    }) => {
      const r = await axiosInstance.put<{ success: boolean; item: MapArea }>(
        `/api/v1/admin/areas/${id}`,
        payload
      );
      return r.data.item;
    },
    // RETURNED, not `void`ed. React Query awaits a promise returned from
    // onSuccess before flipping the mutation out of `isPending`, so "saving"
    // spans the refetch as well as the write. Until that refetch lands the map
    // is still drawing the PREVIOUS geometry, and letting the UI go
    // interactive there is what allowed a click to land mid-save.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["areas-polygons"] }),
  });
}

export function useDeletePolygon() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const r = await axiosInstance.delete<{ success: boolean; id: string }>(
        `/api/v1/admin/areas/${id}`
      );
      return r.data;
    },
    // RETURNED, not `void`ed. React Query awaits a promise returned from
    // onSuccess before flipping the mutation out of `isPending`, so "saving"
    // spans the refetch as well as the write. Until that refetch lands the map
    // is still drawing the PREVIOUS geometry, and letting the UI go
    // interactive there is what allowed a click to land mid-save.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["areas-polygons"] }),
  });
}
export function useCreateZone() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: { name: string; slug: string; cityId: string }) => {
      const r = await axiosInstance.post<{ id: string }>("/api/v1/admin/zones", payload);
      return r.data;
    },
    // Returned, so the mutation stays pending until the zone list has actually
    // reloaded — the new zone must be selectable the moment the dialog closes.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin-zones"] }),
  });
}

export function useZonesList() {
  return useQuery({
    queryKey: ["admin-zones"],
    queryFn: async () => {
      const r = await axiosInstance.get<{ count: number; items: AdminZone[] }>(
        "/api/v1/admin/zones",
        { params: { limit: 100 } }
      );
      return r.data;
    },
    staleTime: 60_000,
  });
}

// ─── Areas (catalogue entities under a zone) ──────────────────────────────────
//
// An "area" used to be free text in two disconnected places — `area` on the
// vendor's rate card and `customerArea` on the order — matched by string. A
// punctuation difference between the two silently fell through to the flat
// fallback fare. Stage 2b makes areas REAL rows under a zone, and the order
// form picks from them instead of accepting free text.
//
// Contract:
//   GET /api/v1/admin/zones/:zoneId/areas → { items: [{id, zoneId, name, areaKey, isActive}] }
// The catalogue is SEEDED by the 3-column CSV import (areas are auto-created
// under a matched zone), so there is no separate "create area" step to do first.

export type AdminArea = {
  id: string;
  zoneId: string;
  /** Display form — trimmed, inner whitespace collapsed. */
  name: string;
  /** Normalized match key. Same normalizer as lib/area-rates/area-rate-contract. */
  areaKey: string;
  isActive?: boolean;
};

/**
 * The areas of ONE zone — the branch zone whose orders are being created or
 * priced. Disabled until a zone is known.
 *
 * A 404/400 (endpoint not deployed yet) is NOT retried and leaves the list
 * empty, which every caller reads as "no catalogue" and falls back to the rate
 * card's own area names — today's behaviour. The same degradation rule the
 * branch-tier query params follow.
 */
export function useZoneAreas(zoneId?: string | null) {
  return useQuery({
    queryKey: ["admin-zone-areas", zoneId ?? null],
    queryFn: async () => {
      const r = await axiosInstance.get<{ count?: number; items: AdminArea[] }>(
        `/api/v1/admin/zones/${zoneId}/areas`
      );
      return r.data.items ?? [];
    },
    enabled: !!zoneId,
    staleTime: 60_000,
    retry: (failureCount, error: unknown) => {
      const status = (error as { response?: { status?: number } })?.response?.status;
      if (status === 404 || status === 400) return false;
      return failureCount < 2;
    },
  });
}

// AP#11 — cities for the location-hierarchy dropdowns (vendor/rider creation).
export type AdminCity = {
  id: string;
  name: string;
  code: string;
  sortOrder?: number;
  isActive?: boolean;
};

export function useCitiesList() {
  return useQuery({
    queryKey: ["admin-cities"],
    queryFn: async () => {
      const r = await axiosInstance.get<{ count: number; items: AdminCity[] }>(
        "/api/v1/admin/cities",
        { params: { limit: 100 } }
      );
      return r.data;
    },
    staleTime: 300_000,
  });
}

/**
 * The pricing section registers four useFieldArray repeaters (slabs, tiers,
 * surge.windows, components) under `pricingPackage.*`, so RHF serializes the
 * UNUSED ones as empty arrays. The backend schema declares minItems:1 on
 * slabs/tiers/components, so an empty array 400s the whole request
 * ("must NOT have fewer than 1 items") — which is what made Save Vendor fail.
 * Drop empty arrays (and an empty surge object) before sending.
 */
export function prunePricingPackage(
  pkg: PricingPackage | null | undefined
): PricingPackage | null | undefined {
  if (!pkg || typeof pkg !== "object") return pkg;
  const out = { ...pkg } as Record<string, unknown>;
  for (const key of ["slabs", "tiers", "components"]) {
    const v = out[key];
    if (Array.isArray(v) && v.length === 0) delete out[key];
  }
  const surge = out.surge as { windows?: unknown[]; manualMultiplier?: number } | undefined;
  if (surge && typeof surge === "object") {
    const s = { ...surge } as Record<string, unknown>;
    if (Array.isArray(s.windows) && s.windows.length === 0) delete s.windows;
    if (Object.keys(s).length === 0) delete out.surge;
    else out.surge = s;
  }
  // No mode → nothing meaningful to persist; send null so the vendor keeps the
  // legacy flat fallback instead of tripping the schema's required:['mode'].
  if (!out.mode) return null;
  return out as PricingPackage;
}

export function useUpdateVendor() {
  const queryClient = useQueryClient();
  return useMutation({
    // forcePricingChange (P2.4) is a SIBLING flag, not inside pricingPackage: when
    // true it bypasses the backend once-per-calendar-month pricing rate-limit (audited
    // as a forced override). The widened PricingPackage type already carries the P2
    // pricingPackage fields (tiers/vehicleOverrides/markupPercent) inside the object.
    mutationFn: async ({
      id,
      ...payload
    }: Partial<AdminVendor> & { id: string; forcePricingChange?: boolean }) => {
      const r = await axiosInstance.patch<AdminVendor>(`/api/v1/admin/vendors/${id}`, {
        ...payload,
        ...("pricingPackage" in payload
          ? { pricingPackage: prunePricingPackage(payload.pricingPackage) }
          : {}),
      });
      return r.data;
    },
    onSuccess: (_data, { id }) => {
      void queryClient.invalidateQueries({ queryKey: ["vendor", id] });
      void queryClient.invalidateQueries({ queryKey: ["admin-vendors"] });
    },
  });
}

export function useUpdateRider() {
  const queryClient = useQueryClient();
  return useMutation({
    // `email` is a SIBLING key, not a rider column: it is the login address on the
    // linked User row. It is spelled `email` (not `loginEmail`) because that is
    // what the backend accepts; `loginEmail` is the read-side name.
    //
    // Callers must send a key ONLY when it actually changed, and must send it
    // even when the new value is empty — "omit anything falsy" is what made
    // clearing a licence plate or an address impossible while looking like it
    // had worked.
    mutationFn: async ({
      id,
      ...payload
    }: Partial<AdminRider> & { id: string; email?: string }) => {
      const r = await axiosInstance.patch<AdminRider>(`/api/v1/admin/riders/${id}`, payload);
      return r.data;
    },
    onSuccess: (_data, { id }) => {
      // useRiderById caches under ["rider", id] (matches useUpdateVendor → ["vendor", id]).
      void queryClient.invalidateQueries({ queryKey: ["rider", id] });
      void queryClient.invalidateQueries({ queryKey: ["admin-riders"] });
      // An admin edit is an audited state change, so the Activity Log and the
      // per-rider "recent changes" card are both stale the moment this returns.
      void queryClient.invalidateQueries({ queryKey: ["audit-log"] });
    },
  });
}

// ─── Admin password set (item 5) ──────────────────────────────────────────────
//   PATCH /api/v1/admin/riders/:id/password   { password }
//   PATCH /api/v1/admin/vendors/:id/password  { password }
//
// A DEDICATED endpoint, not a key on the profile PATCH. Sending `password` in
// the generic PATCH body returned 200 and changed nothing: the handler's only
// persist step is `row.update(body)` where `row` is a Rider, `riders` has no
// password column, and Sequelize silently ignores keys that are not model
// attributes. The credential was dropped on the floor behind a success toast.
// The real column lives on the linked User, where the bcrypt hook fires.
//
// Both routes are requireRole('admin') and the 200 body never carries the
// password or the hash — only the identity and the outcome. Errors: 404
// no_rider / no_vendor, 409 no_user (a row whose userId points at nothing).

/**
 * The 200 body of both password endpoints.
 *
 * ⚠️ THIS TYPE MUST DECLARE EVERY FIELD THE ROUTE SCHEMA DECLARES. Its peer is
 * foodgo-backend/src/edge/http/routes/admin.routes.js — the rider 200 at
 * :826-844 and the vendor 200 at :868-886, both `additionalProperties: false`,
 * so the two lists are already a contract in the other direction (a field the
 * service returns but the schema omits is deleted by fast-json-stringify).
 *
 * The failure this fixes is the mirror image, and it is quieter: the backend
 * shipped `sessionsRevoked` / `sessionsRevocationComplete` all the way to the
 * browser, but this type stopped at `{ riderId, vendorId, userId }`, so
 * TypeScript's structural typing meant no call site could SEE them. Both
 * callers fired an unconditional "Password updated." even when session
 * revocation had failed — i.e. the admin was told the person was locked out
 * when they were still signed in on their phone.
 *
 * The four newer fields are OPTIONAL on purpose: an admin build pointed at an
 * older backend must degrade (no warning shown) rather than crash. Same
 * reasoning as `selfieUrl?` on RiderKyc below.
 */
export type PasswordSetResult = {
  riderId?: string;
  vendorId?: string;
  userId: string;
  /** The username half of the credential — an operator cannot use a password alone. */
  loginEmail?: string | null;
  passwordChangedAt?: string;
  /** How many refresh sessions were actually killed. */
  sessionsRevoked?: number;
  /** `false` ⇒ the session store was unreachable; existing logins may survive. */
  sessionsRevocationComplete?: boolean;
};

export function useSetRiderPassword() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, password }: { id: string; password: string }) => {
      const r = await axiosInstance.patch<{ success: boolean; data: PasswordSetResult }>(
        `/api/v1/admin/riders/${id}/password`,
        { password }
      );
      return r.data.data;
    },
    // This DID deliberately invalidate nothing, which was correct while the
    // password rode the same form as the profile: a refetch mid-edit would have
    // reset the operator's in-progress fields. Now the credential is its own
    // form with its own submit, and a reset is a real audited event — it stamps
    // the rider's login state and writes a `rider.password_reset` row. Leaving
    // the caches alone means the "recent changes" card the operator is looking
    // at does not show the reset they just performed.
    //
    // The profile form is a SEPARATE form component with its own prefill cycle,
    // so re-reading ["rider", id] here cannot clobber an in-progress edit.
    onSuccess: (_data, { id }) => {
      void queryClient.invalidateQueries({ queryKey: ["rider", id] });
      void queryClient.invalidateQueries({ queryKey: ["audit-log"] });
    },
  });
}

export function useSetVendorPassword() {
  return useMutation({
    mutationFn: async ({ id, password }: { id: string; password: string }) => {
      const r = await axiosInstance.patch<{ success: boolean; data: PasswordSetResult }>(
        `/api/v1/admin/vendors/${id}/password`,
        { password }
      );
      return r.data.data;
    },
  });
}

// ─── Rider KYC (Edit-form parity with Add — bill + CNIC/license + 2 guarantors) ─

export type RiderKycGuarantor = {
  name: string;
  contact: string;
  address: string;
  cnicFrontUrl: string | null;
  cnicBackUrl: string | null;
  position: number;
};

export type RiderKyc = {
  billPhotoUrl: string | null;
  /**
   * Rider selfie. The image was ALWAYS persisted (onboarding approve() pushes it
   * into kycDocuments as type 'selfie'); `getRiderKyc` just never built the key,
   * and this type mirrored that omission exactly — which is why "the selfie is
   * missing from Rider Edit" looked like data loss. Optional so an environment
   * running the older backend degrades to an empty tile, not a crash.
   */
  selfieUrl?: string | null;
  cnicFrontUrl: string | null;
  cnicBackUrl: string | null;
  licenseUrl: string | null;
  guarantors: RiderKycGuarantor[];
};

/** A rider's KYC (bill + CNIC/license + guarantors), to pre-fill the Edit form. */
export function useRiderKyc(id: string) {
  return useQuery({
    queryKey: ["admin-rider-kyc", id],
    queryFn: async () => {
      const r = await axiosInstance.get<{ success: boolean; data: RiderKyc }>(
        `/api/v1/admin/riders/${id}/kyc`
      );
      return r.data.data;
    },
    enabled: !!id,
  });
}

/** Update a rider's KYC. Each field is sent only when set; guarantors only when both are complete. */
export function useUpdateRiderKyc() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      ...payload
    }: {
      id: string;
      billPhotoUrl?: string;
      /** PUT /admin/riders/:id/kyc is additionalProperties:false — sending this
       *  against a backend that predates the key is a 400, not a silent drop. */
      selfieUrl?: string;
      cnicFrontUrl?: string;
      cnicBackUrl?: string;
      licenseUrl?: string;
      guarantors?: {
        name: string;
        contact: string;
        address: string;
        cnicFrontUrl: string;
        cnicBackUrl: string;
      }[];
    }) => {
      const r = await axiosInstance.put(`/api/v1/admin/riders/${id}/kyc`, payload);
      return r.data;
    },
    onSuccess: (_data, { id }) => {
      void queryClient.invalidateQueries({ queryKey: ["admin-rider-kyc", id] });
      void queryClient.invalidateQueries({ queryKey: ["rider", id] });
    },
  });
}

// ─── COD Settlement hooks (SETTLEMENT.md P3) ─────────────────────────────────

/** Alias: fetch all orders with status=conflicted */
export function useConflictedOrders() {
  return useOrdersList({ status: "conflicted", limit: 100 });
}

export function useResolveConflict() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      orderId,
      resolution,
      reason,
    }: {
      orderId: string;
      resolution: "admin_paid" | "vendor_paid" | "rider_paid";
      reason?: string;
    }) => {
      const r = await axiosInstance.patch<Order>(`/api/v1/order/${orderId}/resolve-conflict`, {
        resolution,
        ...(reason ? { reason } : {}),
      });
      return r.data;
    },
    onSuccess: (_data, { orderId }) => {
      void queryClient.invalidateQueries({ queryKey: ["order", orderId] });
      void queryClient.invalidateQueries({ queryKey: ["orders"] });
      // Explicitly invalidate the conflicted query key that useConflictedOrders uses
      void queryClient.invalidateQueries({
        queryKey: ["orders", { status: "conflicted", limit: 100 }],
      });
    },
  });
}

// ─── Public tracking (P4) ─────────────────────────────────────────────────────

export type TrackingDeliveryPin = {
  pin: string;
  expiresAt: string;
};

export type TrackingRider = {
  name: string;
  phone?: string;
  // No photo: the public tracking page never shows the rider's picture (it is
  // often their KYC selfie). The backend no longer sends one.
  vehicle_type?: string | null;
} | null;

export type TrackingVendor = {
  name: string;
  logo_url?: string | null;
  support_phone?: string | null;
} | null;

export type TrackingPayload = {
  order: {
    id: string;
    order_number: string;
    status: string;
    delivery_type?: string | null;
    delivered_at?: string | null;
    payment_type?: string | null;
  };
  pickup: {
    label?: string;
    lat?: number | null;
    lng?: number | null;
  };
  dropoff: {
    label?: string;
    lat?: number | null;
    lng?: number | null;
  };
  rider: TrackingRider;
  vendor: TrackingVendor;
  eta_minutes: number | null;
  rider_position: { lat: number; lng: number; ts: number } | null;
  delivery_pin: TrackingDeliveryPin | null;
};

// ─── Wallet top-up requests (admin) ──────────────────────────────────────────

export type TopupRequestStatus = "pending" | "approved" | "rejected";

/** Owner of a top-up request — riders and vendors can both top up. */
export type TopupOwnerType = "rider" | "vendor";

export type TopupRequest = {
  id: string;
  /**
   * AUTHORITATIVE owner pair. Scope and branch every decision on these, not on
   * `riderId` — a vendor row has no rider at all.
   *
   * Optional only for a response from a backend that predates vendor top-ups;
   * every consumer falls back to "rider" + riderId, which is what the server's
   * own backfill made true for legacy rows.
   */
  ownerType?: TopupOwnerType;
  ownerId?: string | null;
  /**
   * Display name of the requesting rider OR vendor, batch-joined into the list
   * response. Optional — a queue row falls back to a local lookup and then to
   * the raw id, so an admin is never asked to approve money for a bare UUID
   * when the name is knowable (wallet-issues #17). NULL is itself the signal
   * that the owner id resolves to nothing: do not approve it.
   */
  ownerName?: string | null;
  /**
   * FROZEN LEGACY MIRROR of ownerId, populated on rider rows only and NULL on
   * vendor rows. Kept so this type still describes an older backend's response.
   */
  riderId: string | null;
  riderName?: string | null;
  /** Which branch balance a VENDOR top-up credits. NULL for riders. */
  branchId?: string | null;
  branchName?: string | null;
  /**
   * The owner's spendable balance when they asked. Informational — a top-up
   * cannot overdraw, so nothing is re-checked on approve — and here so the
   * decision modal can state what the requester was looking at.
   */
  balanceAtRequest?: string | null;
  eventId?: string | null;
  amount: string; // money as string per backend contract
  note: string | null;
  status: TopupRequestStatus;
  requestedAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  ledgerEntryId: string | null;
};

/** The owner a queue row belongs to, with the legacy fallback applied once. */
export const topupOwnerOf = (
  r: TopupRequest
): { ownerType: TopupOwnerType; ownerId: string | null } => ({
  ownerType: r.ownerType ?? "rider",
  ownerId: r.ownerId ?? r.riderId ?? null,
});

export type TopupRequestsResponse = {
  count: number;
  rows: TopupRequest[];
};

/**
 * List top-up requests.
 *
 * `riderId` scopes the queue to one rider — the backend querystring schema
 * already declares the filter, and it is what the rider-detail E-Wallet card
 * deep-links into (wallet-issues #16).
 */
export function useTopupRequests(
  status?: TopupRequestStatus,
  /**
   * A bare string stays the legacy riderId scope, so existing callers are
   * untouched; an object scopes by the owner pair instead. The server ignores
   * both on an owner path and scopes to the JWT, so this is an ADMIN filter,
   * never a way to widen a vendor's own read.
   */
  scope?: string | { ownerType?: TopupOwnerType; ownerId?: string | null; riderId?: string | null },
  enabled = true
) {
  const filter = typeof scope === "string" ? { riderId: scope } : (scope ?? {});
  const { ownerType, ownerId, riderId } = filter as {
    ownerType?: TopupOwnerType;
    ownerId?: string | null;
    riderId?: string | null;
  };
  return useQuery({
    queryKey: ["topup-requests", { status, ownerType, ownerId, riderId }],
    enabled,
    queryFn: async () => {
      const r = await axiosInstance.get<TopupRequestsResponse>("/api/v1/wallet/topup-requests", {
        params: {
          ...(status ? { status } : {}),
          ...(ownerType ? { ownerType } : {}),
          ...(ownerId ? { ownerId } : {}),
          ...(riderId ? { riderId } : {}),
        },
      });
      return r.data;
    },
    refetchInterval: 15_000,
  });
}

/**
 * File a top-up request as the authenticated owner (rider or VENDOR).
 *
 * NOTHING MOVES until an admin approves: a vendor blocked by the
 * order-placement floor stays blocked after filing. The success copy must say
 * "an admin will review it", never "your balance has been updated".
 *
 * `eventId` is the offline-retry key — the same value returns the SAME request
 * instead of filing a second one, which matters because the server also refuses
 * a second PENDING request with 409 `topup_request_pending`.
 */
export function useCreateTopup() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: {
      amount: number | string;
      note?: string;
      branchId?: string | null;
      eventId?: string;
    }) => {
      const r = await axiosInstance.post<TopupRequest>("/api/v1/wallet/topup-requests", {
        amount: payload.amount,
        ...(payload.note ? { note: payload.note } : {}),
        ...(payload.branchId ? { branchId: payload.branchId } : {}),
        ...(payload.eventId ? { eventId: payload.eventId } : {}),
      });
      return r.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["topup-requests"] });
      // The vendor wallet screen shows a "pending request" hint; no balance
      // changed, so nothing else needs busting.
      void queryClient.invalidateQueries({ queryKey: ["vendor-wallet"] });
    },
  });
}

/**
 * Invalidate every cache entry that shows a rider's money.
 *
 * ─── wallet-issues #7: the key was the REQUEST id ────────────────────────────
 * Both money decisions used to invalidate `["rider", id]` where `id` was the
 * TOP-UP / WITHDRAWAL REQUEST id, while the rider-detail query key is
 * `["rider", riderId]`. Those never match, so the invalidation hit nothing and
 * the comment claiming "balance reflects immediately" was false: the riders
 * LIST refreshed (its key was right) while the detail page kept showing the
 * pre-decision balance — two screens, two numbers, after one approval.
 *
 * The id therefore comes from the DECISION RESPONSE, which serialises the full
 * request row (`topupRequestSchema` / `withdrawalRequestSchema` both declare
 * the owner id), with the caller's own value as a fallback.
 */
export function invalidateRiderMoney(queryClient: QueryClient, riderId?: string | null) {
  void queryClient.invalidateQueries({ queryKey: ["admin-riders"] });
  if (!riderId) return;
  void queryClient.invalidateQueries({ queryKey: ["rider", riderId] });
  // The E-Wallet card's own read (balance + ledger rows + pending COD).
  void queryClient.invalidateQueries({ queryKey: ["admin-rider-wallet", riderId] });
}

/** Same, for a vendor owner: detail page, list, and the admin payable read. */
export function invalidateVendorMoney(queryClient: QueryClient, vendorId?: string | null) {
  void queryClient.invalidateQueries({ queryKey: ["admin-vendors"] });
  void queryClient.invalidateQueries({ queryKey: ["vendor-wallet"] });
  if (!vendorId) return;
  void queryClient.invalidateQueries({ queryKey: ["vendor", vendorId] });
  void queryClient.invalidateQueries({ queryKey: ["admin-vendor-wallet", vendorId] });
}

export function useApproveTopup() {
  const queryClient = useQueryClient();
  return useMutation({
    // The decision endpoints answer with the full request row, not a message —
    // that response is what carries the rider id the caches are keyed by.
    mutationFn: async ({ id, note }: { id: string; note?: string; riderId?: string }) => {
      const r = await axiosInstance.patch<TopupRequest>(
        `/api/v1/wallet/topup-requests/${id}/approve`,
        note ? { note } : {}
      );
      return r.data;
    },
    onSuccess: (data, variables) => {
      void queryClient.invalidateQueries({ queryKey: ["topup-requests"] });
      // BRANCH ON THE OWNER. This called invalidateRiderMoney unconditionally,
      // which is wallet-issues #7 all over again one owner-type later: an
      // approved VENDOR top-up would bust rider caches and leave the vendor
      // detail page and GET /vendor/wallet showing the pre-credit payable.
      // The id comes from the DECISION RESPONSE, which serialises the full row.
      const owner = data ? topupOwnerOf(data) : null;
      if (owner?.ownerType === "vendor") {
        invalidateVendorMoney(queryClient, owner.ownerId);
      } else {
        invalidateRiderMoney(queryClient, owner?.ownerId ?? data?.riderId ?? variables.riderId);
      }
    },
  });
}

/**
 * Reject a top-up request. No ledger movement, so no balance changes — only the
 * queue itself is invalidated.
 */
export function useRejectTopup() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, reason }: { id: string; reason?: string }) => {
      const r = await axiosInstance.patch<TopupRequest>(
        `/api/v1/wallet/topup-requests/${id}/reject`,
        reason ? { reason } : {}
      );
      return r.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["topup-requests"] });
    },
  });
}

// ─── Wallet withdrawal requests (admin + vendor) ─────────────────────────────
// Mirror of the top-up flow but INVERSE: a rider/vendor requests a cash-out and
// the operator marks it done (DEBITS the requester's wallet) or rejects it.

export type WithdrawalRequestStatus = "pending" | "done" | "rejected";

/** Owner of a withdrawal request — riders and vendors can both cash out. */
export type WithdrawalOwnerType = "rider" | "vendor";

export type WithdrawalRequest = {
  id: string;
  ownerType: WithdrawalOwnerType;
  ownerId: string;
  /**
   * Display name of the requesting rider/vendor, batch-joined into the list
   * response. Optional — the queue row falls back to a local lookup and then to
   * the raw id (wallet-issues #17).
   */
  ownerName?: string | null;
  /**
   * Ledger v2 — the branch whose AVAILABLE balance a vendor withdrawal draws
   * from. Null for rider requests, legacy rows and zero-branch vendors.
   */
  branchId?: string | null;
  /**
   * Name of that branch, batch-joined server-side alongside `ownerName`. Lets a
   * payout row say WHICH branch it drains instead of a second bare UUID.
   */
  branchName?: string | null;
  amount: string; // money as string per backend contract (2dp)
  note: string | null;
  /** Payout account — null on rider requests and rows filed before these fields existed. */
  bankName?: string | null;
  accountTitle?: string | null;
  iban?: string | null;
  status: WithdrawalRequestStatus;
  requestedAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  ledgerEntryId: string | null;
  balanceAtRequest: string | null;
  createdAt: string;
};

export type WithdrawalRequestsResponse = {
  count: number;
  rows: WithdrawalRequest[];
};

/** Filters for the admin list. Owner scoping is optional (server scopes vendors automatically). */
export type WithdrawalRequestsParams = {
  status?: WithdrawalRequestStatus;
  ownerType?: WithdrawalOwnerType;
  ownerId?: string;
  limit?: number;
  offset?: number;
};

/**
 * List withdrawal requests.
 * - Admin view: pass a status filter to scope the queue.
 * - Vendor view: the backend auto-scopes to the calling vendor; no owner params needed.
 */
export function useWithdrawalRequests(
  status?: WithdrawalRequestStatus,
  vendorId?: string,
  enabled = true
) {
  return useQuery({
    queryKey: ["withdrawal-requests", { status, vendorId }],
    enabled,
    queryFn: async () => {
      const r = await axiosInstance.get<WithdrawalRequestsResponse>(
        "/api/v1/wallet/withdrawal-requests",
        { params: status ? { status } : undefined }
      );
      return r.data;
    },
    refetchInterval: 15_000,
  });
}

export const WITHDRAWAL_PAYOUT_DETAILS_KEY = "withdrawal-payout-details" as const;

/** GET /api/v1/wallet/payout-details — where `source` says the account came from. */
export interface WithdrawalPayoutDetails {
  bankName: string | null;
  accountTitle: string | null;
  iban: string | null;
  source: "profile" | "last_request" | null;
}

/**
 * The payout account to pre-fill the withdrawal form with: the vendor's saved
 * account (Add-Vendor form), else their last request that carried one. Fetched
 * on demand by the "Prefetch" button — `enabled: false` so opening the page
 * never makes the call.
 */
export function useWithdrawalPayoutDetails() {
  return useQuery({
    queryKey: [WITHDRAWAL_PAYOUT_DETAILS_KEY],
    enabled: false,
    queryFn: async () => {
      const r = await axiosInstance.get<WithdrawalPayoutDetails>("/api/v1/wallet/payout-details");
      return r.data;
    },
  });
}

/**
 * Submit a new withdrawal request (vendor self-service).
 * Server scopes ownerType/ownerId from the JWT; we only send amount + optional note.
 * `eventId` is forwarded for idempotency when provided.
 *
 * `branchId` names WHICH branch's available balance the money comes from
 * (ledger v2). The server refuses to guess for a multi-branch vendor — it
 * answers 400 `branch_required` — and 403s a branch that is not the caller's.
 *
 * Creating a request RESERVES the amount out of that branch's available balance
 * immediately (`wallet.withdrawal.reserved`), so the wallet read is invalidated
 * here too; otherwise the tiles keep showing the pre-reserve figure until the
 * next poll (wallet-issues #10).
 */
export function useCreateWithdrawal() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      amount,
      note,
      bankName,
      accountTitle,
      iban,
      branchId,
      eventId,
    }: {
      amount: string;
      note?: string;
      bankName?: string;
      accountTitle?: string;
      iban?: string;
      branchId?: string;
      eventId?: string;
    }) => {
      const r = await axiosInstance.post<{ message: string }>(
        "/api/v1/wallet/withdrawal-requests",
        {
          amount,
          ...(note ? { note } : {}),
          ...(bankName ? { bankName } : {}),
          ...(accountTitle ? { accountTitle } : {}),
          ...(iban ? { iban } : {}),
          ...(branchId ? { branchId } : {}),
          ...(eventId ? { eventId } : {}),
        }
      );
      return r.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["withdrawal-requests"] });
      void queryClient.invalidateQueries({ queryKey: ["vendor-wallet"] });
    },
  });
}

/**
 * Mark a withdrawal request as done. This DEBITS the requester's wallet and
 * creates the ledger entry — cash is handed over offline.
 */
export function useMarkWithdrawalDone() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      note,
    }: {
      id: string;
      note?: string;
      ownerType?: WithdrawalOwnerType;
      ownerId?: string;
    }) => {
      const r = await axiosInstance.patch<WithdrawalRequest>(
        `/api/v1/wallet/withdrawal-requests/${id}/mark-done`,
        note ? { note } : {}
      );
      return r.data;
    },
    // wallet-issues #7 — key off the OWNER, not the request id, and off the
    // right KIND of owner: a vendor payout was invalidating ["rider", <request
    // id>], so neither the vendor's page nor any rider's page ever refreshed.
    onSuccess: (data, variables) => {
      void queryClient.invalidateQueries({ queryKey: ["withdrawal-requests"] });
      const ownerType = data?.ownerType ?? variables.ownerType;
      const ownerId = data?.ownerId ?? variables.ownerId;
      if (ownerType === "vendor") invalidateVendorMoney(queryClient, ownerId);
      else invalidateRiderMoney(queryClient, ownerId);
    },
  });
}

/**
 * Reject a withdrawal request.
 *
 * No ledger entry is written — but creating the request RESERVED the amount out
 * of the owner's available balance (`wallet.withdrawal.reserved`), and
 * rejecting RELEASES it. So a rejection does move the number on screen, and the
 * owner's caches are invalidated for the same reason mark-done invalidates them.
 */
export function useRejectWithdrawal() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      reason,
    }: {
      id: string;
      reason?: string;
      ownerType?: WithdrawalOwnerType;
      ownerId?: string;
    }) => {
      const r = await axiosInstance.patch<WithdrawalRequest>(
        `/api/v1/wallet/withdrawal-requests/${id}/reject`,
        reason ? { reason } : {}
      );
      return r.data;
    },
    onSuccess: (data, variables) => {
      void queryClient.invalidateQueries({ queryKey: ["withdrawal-requests"] });
      const ownerType = data?.ownerType ?? variables.ownerType;
      const ownerId = data?.ownerId ?? variables.ownerId;
      if (ownerType === "vendor") invalidateVendorMoney(queryClient, ownerId);
      else invalidateRiderMoney(queryClient, ownerId);
    },
  });
}

// ─── Bulk Settlement hooks ────────────────────────────────────────────────────

/**
 * How a settlement was made. `pick_and_pay` rows are cash already handed over at
 * the vendor counter (VB#1/VB#10) — they must still appear in settlement history
 * rather than being filtered out as "not a real settlement".
 */
export type SettlementType = "single" | "batch" | "pick_and_pay";

/**
 * The per-order settlement record columns (VB#10). All optional: the backend is
 * shipping them in parallel, so every consumer falls back gracefully.
 */
export type SettlementRecordFields = {
  /** City-prefixed trip identifier (KHI-…). Falls back to orderNumber when absent. */
  tripId?: string | null;
  /** When the settlement happened — distinct from `expiresAt` (the PIN's TTL). */
  settledAt?: string | null;
  createdAt?: string | null;
  orderNumber?: string | null;
  customerName?: string | null;
  /** Cash the rider collected from the customer. */
  codCollection?: number | string | null;
  /** Delivery fee component of the same order. */
  deliveryFee?: number | string | null;
};

/**
 * One per-order line nested inside a settlement list item.
 *
 * ⚠️ THIS is where GET /settlement ships the per-order columns. The flat
 * `SettlementRecordFields` keys (tripId, customerName, codCollection, …) exist
 * only on GET /settlement/per-order rows — on the general list the backend
 * builds them per covered order in `orders[]` (settlement.service.js
 * `hydrateOrders`), and the route's response schema declares them ONLY there,
 * so a flat read on a list item is always undefined. Mirrors the backend's
 * `orderItemSchema` (settlement.routes.js).
 */
export type SettlementOrderLine = {
  id: string;
  orderNumber: string;
  /** City-prefixed trip identifier — same value as orderNumber (field-contracts.md). */
  tripId?: string | null;
  /** When the money moved for THIS order: codSettledAt ?? deliveredAt ?? createdAt. */
  date?: string | null;
  customerName?: string | null;
  customerPhone?: string | null;
  customerAddress?: string | null;
  vendorName?: string | null;
  riderName?: string | null;
  riderPhone?: string | null;
  /** Money fields arrive as fixed-2 numeric strings ("1250.00"). */
  amount?: string | null;
  payableToVendor?: string | null;
  deliveryCharge?: string | null;
  orderTotal?: string | null;
  /** Cash the rider actually collected — "0.00" on an online order. */
  codCollection?: string | null;
  /** Delivery fee as charged to the customer. */
  deliveryFee?: string | null;
  status?: string;
  /** VB#7 shared display contract. */
  displayStatus?: string | null;
  paymentLabel?: OrderPaymentLabel | null;
  settlementSource?: OrderSettlementSource | null;
  totalTimeMinutes?: number | null;
};

/** One row in the settlement list (GET /settlement?status=…) */
export type SettlementListItem = SettlementRecordFields & {
  pinEventId: string;
  purpose: string;
  settleTo: "vendor" | "admin";
  status: string;
  expiresAt: string;
  total: string;
  orderCount: number;
  riderName: string | null;
  vendorName: string | null;
  /**
   * The live code, for the party entitled to read it out.
   *
   * GET /settlement declares `pin` on its LIST response, not just on the
   * detail route — the issuing vendor gets the plain code, an admin on a
   * settle_per_order/settle_bulk PIN gets null + pinMasked, and a rider
   * verifier gets null (they type it in). This type omitted it, so the vendor
   * portal's Batch tab had the code in hand and navigated to an admin-only
   * detail page to go looking for it.
   */
  pin?: string | null;
  /** Additive — present in settlement list items when the PIN is masked. */
  pinMasked?: boolean;
  /** Additive (Settlement v2) — `pick_and_pay` marks a counter-paid pickup. */
  settlementType?: SettlementType | null;
  /** Additive (vendor-direct) — `vendor_direct` = customer paid the vendor directly; vendor pays the rider the delivery fee. */
  settlementMode?: "cash" | "vendor_direct" | null;
  /** True when the cash was taken at pickup rather than settled later. */
  settledAtPickup?: boolean;
  /**
   * The orders this PIN covers — the ONLY place the general list carries the
   * per-order columns. See SettlementOrderLine.
   */
  orders?: SettlementOrderLine[];
};

/** One order within a bulk settlement detail */
export type SettlementOrder = {
  id: string;
  orderNumber: string;
  customerName: string;
  customerAddress: string;
  vendorName: string;
  amount: string;
  status: string;
  /** VB#7 — render this, not `status`. See lib/orders/order-display.ts. */
  displayStatus?: string | null;
  paymentLabel?: OrderPaymentLabel | null;
  settlementSource?: OrderSettlementSource | null;
};

/** Full detail for a single settlement (GET /settlement/:pinEventId) */
export type SettlementDetail = {
  pinEventId: string;
  purpose: string;
  settleTo: "vendor" | "admin";
  status: string;
  expiresAt: string;
  pin: string | null;
  total: string;
  orderCount: number;
  riderId: string | null;
  riderName: string | null;
  vendorId: string | null;
  vendorName: string | null;
  orders: SettlementOrder[];
  /** Additive — when true the pin is null (masked for admin on settle_per_order/settle_bulk). */
  pinMasked?: boolean;
  /** Additive (vendor-direct) — `vendor_direct` = customer paid the vendor directly; vendor pays the rider the delivery fee. */
  settlementMode?: "cash" | "vendor_direct" | null;
};

// ─── Settlement v2 — Per-order settlement ────────────────────────────────────

/**
 * #14 — Admin settlement search/filters accepted by both
 * GET /settlement and GET /settlement/per-order. All fields optional; empty
 * values are dropped before the request so the backend's
 * additionalProperties:false schema never sees blanks.
 */
export type SettlementFilters = {
  dateFrom?: string;
  dateTo?: string;
  vendorId?: string;
  orderNumber?: string;
  riderName?: string;
  amountMin?: number;
  amountMax?: number;
  settleTo?: "admin" | "vendor";
  /**
   * GET /settlement/per-order only. The endpoint hard-filters
   * `purpose = 'settle_per_order'` by default; `"all"` widens it to
   * settle_per_order + settle_bulk + settle_with_admin + pick_and_pay.
   *
   * LOAD-BEARING for the admin Individual tab. A rider settling ONE order
   * with the ADMIN mints `settle_with_admin` (settlement.service.js: settleTo
   * === 'admin' wins over the order count), so the default filter excluded it
   * structurally — the settlement showed up only under Batch, which applies
   * no purpose filter at all.
   */
  purposes?: "settle_per_order" | "all";
};

/** Strip undefined / empty-string / NaN values so only meaningful filters are sent. */
function cleanSettlementFilters(filters: SettlementFilters = {}): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  for (const [key, value] of Object.entries(filters)) {
    if (value === undefined || value === null) continue;
    if (typeof value === "string" && value.trim() === "") continue;
    if (typeof value === "number" && Number.isNaN(value)) continue;
    out[key] = value;
  }
  return out;
}

/** One item returned by GET /settlement/per-order */
export type SettlementPerOrderItem = SettlementRecordFields & {
  pinEventId: string;
  /**
   * Was pinned to the literal `"settle_per_order"`, which was only true while
   * callers used the endpoint's default filter. With `purposes: "all"` a row
   * can be any settlement purpose, and `settle_with_admin` is exactly the one
   * the admin Individual tab was missing.
   */
  purpose: string;
  /** `"admin"` when the rider is settling with the admin rather than the vendor. */
  settleTo: "vendor" | "admin";
  status: string;
  expiresAt: string;
  total: string;
  /** The real covered-order count — not always 1 once `purposes` is widened. */
  orderCount: number;
  orderId: string;
  orderNumber: string;
  riderName: string | null;
  vendorName: string | null;
  pinMasked: boolean;
  settlementType?: SettlementType | null;
  settledAtPickup?: boolean;
};

/**
 * Fetch per-order settlements (Settlement v2).
 * Admin sees all vendors; pass vendorId to filter. Vendor actor is auto-scoped server-side.
 * Polls every 15 s.
 */
export function useSettlementsPerOrder(
  status: "active" | "all" = "active",
  vendorId?: string,
  filters: SettlementFilters = {}
) {
  // vendorId stays a dedicated arg for back-compat; merge it into the filter set
  // (an explicit filters.vendorId would win, but callers pass it via the arg).
  const merged = cleanSettlementFilters({ vendorId, ...filters });
  return useQuery({
    queryKey: ["settlements-per-order", { status, filters: merged }],
    queryFn: async () => {
      const r = await axiosInstance.get<{
        success: boolean;
        data: { count: number; total: string; items: SettlementPerOrderItem[] };
      }>("/api/v1/settlement/per-order", {
        params: { status, ...merged },
      });
      return r.data.data;
    },
    refetchInterval: 15_000,
  });
}

/**
 * Reveal the masked PIN for a per-order settlement (admin-only).
 * The PIN is returned to the caller's local state ONLY — never stored in the query cache.
 * Rate-limited to 5 reveals per 5 minutes server-side.
 */
export function useRevealSettlementPin() {
  return useMutation({
    mutationFn: async ({
      pinEventId,
      password,
    }: {
      pinEventId: string;
      password: string;
    }): Promise<{ pinEventId: string; pin: string; purpose: string; expiresAt: string }> => {
      const r = await axiosInstance.post<{
        success: boolean;
        data: { pinEventId: string; pin: string; purpose: string; expiresAt: string };
      }>(`/api/v1/settlement/${pinEventId}/reveal-pin`, { password });
      return r.data.data;
    },
    // Intentionally no onSuccess query cache update — PIN must not be persisted.
  });
}

/**
 * Fetch the settlement list. Polls every 15 s so the list stays fresh.
 * Admin sees all; vendor sees only settlements they issued (role-scoped server-side).
 */
export function useSettlements(status = "active", filters: SettlementFilters = {}) {
  const merged = cleanSettlementFilters(filters);
  return useQuery({
    queryKey: ["settlements", { status, filters: merged }],
    queryFn: async () => {
      const r = await axiosInstance.get<{
        success: boolean;
        data: { count: number; items: SettlementListItem[] };
      }>("/api/v1/settlement", { params: { status, ...merged } });
      return r.data.data;
    },
    refetchInterval: 15_000,
  });
}

/**
 * Fetch a single settlement by its PIN event ID.
 * Polls every 15 s so the PIN / expiry stays fresh while the page is open.
 */
export function useSettlement(pinEventId: string) {
  return useQuery({
    queryKey: ["settlement", pinEventId],
    queryFn: async () => {
      const r = await axiosInstance.get<{ success: boolean; data: SettlementDetail }>(
        `/api/v1/settlement/${pinEventId}`
      );
      return r.data.data;
    },
    enabled: !!pinEventId,
    refetchInterval: 15_000,
  });
}

/**
 * Public tracking hook — no auth, uses a raw fetch (not axiosInstance which
 * attaches the JWT/subdomain). Polls every 30s.
 */
export function usePublicTracking(token: string) {
  return useQuery({
    queryKey: ["public-tracking", token],
    queryFn: async () => {
      // Absolute API URL: the portal and the API are on different hosts (e.g. Vercel +
      // the API server), and Next has no /api rewrite. Blank env keeps the old same-origin call.
      const url = new URL(
        `/api/v1/tracking/${encodeURIComponent(token)}`,
        process.env.NEXT_PUBLIC_API_BASE_URL || window.location.origin
      );
      const res = await fetch(url, {
        headers: { subdomain: "foodgo" },
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { message?: string };
        throw Object.assign(new Error(body.message ?? "Tracking link unavailable"), {
          status: res.status,
        });
      }
      return (await res.json()) as TrackingPayload;
    },
    enabled: !!token,
    refetchInterval: 30_000,
    retry: false,
  });
}

// ─── API Keys ─────────────────────────────────────────────────────────────

export const ADMIN_API_KEYS_KEY = "admin-api-keys" as const;
export const WEBHOOK_DELIVERIES_KEY = "admin-api-key-webhook-deliveries" as const;

/** Typed against apiClientService.serialize() — every field the list route declares. */
export type ApiKeyWebhookHealth = {
  state: WebhookState;
  enabledAt: string | null;
  pausedAt: string | null;
  pauseReason: "manual" | "auto_failing" | null;
  lastSuccessAt: string | null;
  lastFailureAt: string | null;
  lastStatusCode: number | null;
  lastError: string | null;
  consecutiveFailures: number;
  /** pending + sending — the live backlog. */
  pending: number;
  dead24h: number;
  delivered24h: number;
};

export type ApiKeyItem = {
  id: string;
  clientId: string;
  tenantId: string;
  vendorId: string;
  name: string;
  authMode: string;
  environment: "live" | "sandbox";
  /** Already `…abcd` from the server — render as-is. */
  keyHint: string | null;
  status: "active" | "suspended";
  callbackUrl: string | null;
  subscribedEvents: WebhookEventType[];
  allowedBranchIds: string[];
  allowedIps: string[];
  rateLimitPerMin: number | null;
  maxOrdersPerHour: number | null;
  maxOrderValue: number | null;
  lastUsedAt: string | null;
  createdAt: string | null;
  webhook: ApiKeyWebhookHealth;
};

export function useApiKeysList() {
  return useQuery({
    queryKey: [ADMIN_API_KEYS_KEY],
    queryFn: async () => {
      const r = await axiosInstance.get<{ success: boolean; items: ApiKeyItem[] }>(
        "/api/v1/admin/api-keys"
      );
      return r.data.items;
    },
    // The Webhook badge is live state (failing / auto-paused flips without a
    // click); a modest poll keeps it honest while the page is open.
    refetchInterval: 30_000,
  });
}

export function useGenerateApiKey() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: {
      vendorId: string;
      environment: string;
      adminPassword: string;
    }) => {
      const r = await axiosInstance.post<{
        success: boolean;
        client: ApiKeyItem;
        key: string;
      }>("/api/v1/admin/api-keys/generate", payload);
      return r.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [ADMIN_API_KEYS_KEY] });
    },
  });
}

/** PATCH /api-keys/:clientId — callback URL, subscription, pause. */
export function useUpdateApiKeyWebhook() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      clientId,
      ...patch
    }: {
      clientId: string;
      callbackUrl?: string | null;
      subscribedEvents?: WebhookEventType[];
      webhookPaused?: boolean;
    }) => {
      const r = await axiosInstance.patch<{ success: boolean; client: ApiKeyItem }>(
        `/api/v1/admin/api-keys/${clientId}`,
        patch
      );
      return r.data.client;
    },
    onSuccess: (_client, { clientId }) => {
      void queryClient.invalidateQueries({ queryKey: [ADMIN_API_KEYS_KEY] });
      void queryClient.invalidateQueries({ queryKey: [WEBHOOK_DELIVERIES_KEY, clientId] });
    },
  });
}

export type WebhookTestResult = {
  ok: boolean;
  url: string;
  statusCode: number | null;
  durationMs: number;
  error: string | null;
  /** First 300 chars of the vendor's response body, whitespace-collapsed; null when empty. */
  responseSnippet: string | null;
  eventId: string;
  sentAt: string;
};

/** POST /api-keys/:clientId/webhook/test — 200 either way; `ok` is the verdict. */
export function useSendWebhookTest() {
  return useMutation({
    mutationFn: async ({ clientId, callbackUrl }: { clientId: string; callbackUrl?: string }) => {
      const r = await axiosInstance.post<{ success: boolean; result: WebhookTestResult }>(
        `/api/v1/admin/api-keys/${clientId}/webhook/test`,
        callbackUrl ? { callbackUrl } : {}
      );
      return r.data.result;
    },
  });
}

export type WebhookDelivery = {
  id: string;
  eventId: string;
  eventType: string;
  sequence: number;
  occurredAt: string | null;
  orderId: string;
  orderNumber: string | null;
  reference: string | null;
  status: DeliveryStatus;
  skipReason: "client_suspended" | "paused" | "no_callback_url" | "not_public" | null;
  attempts: number;
  nextAttemptAt: string | null;
  lastAttemptAt: string | null;
  deliveredAt: string | null;
  lastStatusCode: number | null;
  lastError: string | null;
  lastDurationMs: number | null;
  apiClientId: string | null;
};

export type WebhookDeliveriesPage = {
  total: number;
  page: number;
  limit: number;
  summary: {
    pending: number;
    sending: number;
    delivered24h: number;
    dead24h: number;
    skipped24h: number;
  };
  items: WebhookDelivery[];
};

export type WebhookDeliveriesFilters = {
  status?: DeliveryStatus;
  orderNumber?: string;
  page?: number;
  limit?: number;
};

export function useWebhookDeliveries(
  clientId: string | null,
  filters: WebhookDeliveriesFilters = {},
  options: { enabled?: boolean } = {}
) {
  // Strip empties before they reach the key AND the request — the route's
  // querystring schema rejects an empty `status`.
  const params = Object.fromEntries(
    Object.entries(filters).filter(([, v]) => v !== undefined && v !== "" && v !== null)
  );
  return useQuery({
    queryKey: [WEBHOOK_DELIVERIES_KEY, clientId, params],
    queryFn: async () => {
      const r = await axiosInstance.get<{ success: boolean } & WebhookDeliveriesPage>(
        `/api/v1/admin/api-keys/${clientId}/webhook/deliveries`,
        { params }
      );
      const { success: _success, ...page } = r.data;
      return page as WebhookDeliveriesPage;
    },
    enabled: !!clientId && (options.enabled ?? true),
    refetchInterval: 10_000,
  });
}

/** POST /api-keys/:clientId/webhook/replay */
export function useReplayWebhook() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      clientId,
      ...body
    }: {
      clientId: string;
      from: string;
      to?: string;
      statuses?: Array<"dead" | "skipped" | "delivered">;
      orderId?: string;
    }) => {
      const r = await axiosInstance.post<{
        success: boolean;
        requeued: number;
        inserted: number;
        capped: boolean;
      }>(`/api/v1/admin/api-keys/${clientId}/webhook/replay`, body);
      return r.data;
    },
    onSuccess: (_data, { clientId }) => {
      void queryClient.invalidateQueries({ queryKey: [WEBHOOK_DELIVERIES_KEY, clientId] });
      void queryClient.invalidateQueries({ queryKey: [ADMIN_API_KEYS_KEY] });
    },
  });
}

export function useUpdateApiKeyStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      clientId,
      status,
    }: {
      clientId: string;
      status: "active" | "suspended";
    }) => {
      const r = await axiosInstance.patch<{ success: boolean; client: ApiKeyItem }>(
        `/api/v1/admin/api-keys/${clientId}/status`,
        { status }
      );
      return r.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [ADMIN_API_KEYS_KEY] });
    },
  });
}
