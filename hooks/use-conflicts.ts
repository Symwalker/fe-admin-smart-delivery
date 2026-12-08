// hooks/use-conflicts.ts
// React Query hooks for the conflict ticket workflow (Feature #8).
// All HTTP goes through axiosInstance (auth + subdomain auto-attached).
//
// Fixed cross-stack contract:
//   GET   /api/v1/conflict?status&raisedByRole&orderId → { count, items: Conflict[] }
//   GET   /api/v1/conflict/:id                          → Conflict
//   PATCH /api/v1/conflict/:id/status { status, resolutionNote? } → Conflict
//
// COD settlement claim (category 'cod_settlement', orderId NULL):
//   GET   /api/v1/conflict/cod-settlement/candidates?search → { success, items }   (vendor owner)
//   POST  /api/v1/conflict/cod-settlement { riderId, description, clientRequestId? }
//         → 201 { success, conflict, conversation, deduped }                         (vendor owner)
//   GET   /api/v1/conflict/:id/cod-settlement/preview → { success, data }            (approver)
//   POST  /api/v1/conflict/:id/approve-cod-settlement { expectedAmount, resolutionNote? }
//         → { success, conflict, clearance }                                          (approver)
// Money is a 2dp decimal STRING on the wire. Never add or compare it here —
// the server owns the sum (helpers/codLedger) and binds approve to the figure
// admin was shown via expectedAmount.
//
// Live updates: the singleton socket emits `conflict.created` / `conflict.updated`.
// useConflictsLive() (used by the list page + sidebar badge) invalidates the
// relevant query keys on those events — it never opens a new connection.

"use client";

import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { axiosInstance } from "@/lib/axios/axios-instance";
import { serverErrorCode, serverErrorStatus } from "@/lib/axios/server-error";
import { getSocketIO } from "@/socket/socket.io";
import { invalidateRiderMoney, invalidateVendorMoney } from "@/hooks/use-foodgo";

// ─── Types (mirror the backend serialization) ───────────────────────────────────

export type ConflictStatus = "open" | "pending" | "in_process" | "closed" | "reopened";
export type ConflictRaisedByRole = "rider" | "vendor";
export type ConflictCategory =
  | "payment"
  | "damaged_item"
  | "wrong_item"
  | "customer_refused"
  | "address_issue"
  | "rider_behavior"
  | "vendor_behavior"
  | "other"
  // A vendor asking admin to pay the COD one rider holds for them. No order:
  // `orderId` is NULL and the ticket names a rider and an amount instead.
  | "cod_settlement";

/** Server-derived (conflict.service.serialize). Clients never compute it. */
export type CodSettlementOutcome = "pending" | "cleared" | "rejected";

/** `conflict.codSettlement` — the claim read model, null on every other category. */
export type ConflictCodSettlement = {
  outcome: CodSettlementOutcome;
  /** The server's snapshot at raise time, 2dp string. */
  claimAmount: string;
  orderCount: number;
  snapshotAt: string;
  /** Snapshot order ids. */
  orderIds: string[];
  /** Order numbers, index-aligned with `orderIds` (null where an order had none). */
  orderNumbers?: (string | null)[];
  clearedAmount: string | null;
  clearedOrderCount: number | null;
  clearedAt: string | null;
  /** The approving admin's user id. */
  clearedBy: string | null;
};

export type Conflict = {
  id: string;
  /**
   * NULL on a COD settlement claim — there is no single order. Every Trip-ID
   * row and order deep link must be guarded on it (a link to /orders/null
   * opens nothing).
   */
  orderId: string | null;
  /** The Trip ID. City-prefixed (KHI-…) — see field-contracts.md. Null with orderId. */
  orderNumber: string | null;
  /**
   * VB#5 — the detail header showed only the Trip ID, which is not enough for an
   * admin to know who to call. Both are optional: the backend join ships in
   * parallel, and the header simply omits a row that is absent.
   */
  vendorName?: string | null;
  riderName?: string | null;
  /** First-class on the row now (backfilled from the order for older tickets). */
  vendorId?: string | null;
  /** Canonical Rider.id. */
  riderId?: string | null;
  codSettlement?: ConflictCodSettlement | null;
  raisedByUserId: string;
  raisedByRole: ConflictRaisedByRole;
  category: ConflictCategory;
  description: string;
  status: ConflictStatus;
  conversationId: string;
  resolutionNote: string | null;
  assignedAdminId: string | null;
  resolvedAt: string | null;
  createdAt: string;
};

export type ConflictsResponse = {
  count: number;
  items: Conflict[];
};

export type ConflictsListParams = {
  status?: ConflictStatus;
  raisedByRole?: ConflictRaisedByRole;
  orderId?: string;
  category?: ConflictCategory;
  riderId?: string;
  enabled?: boolean;
};

// Statuses that count as "active / needs attention" — drives the sidebar badge.
export const OPEN_CONFLICT_STATUSES: ConflictStatus[] = ["open", "pending", "in_process"];

// ─── Query keys ──────────────────────────────────────────────────────────────────

export const CONFLICTS_LIST_KEY = "conflicts" as const;
export const CONFLICT_DETAIL_KEY = "conflict" as const;
export const COD_CANDIDATES_KEY = "cod-settlement-candidates" as const;
export const COD_PREVIEW_KEY = "cod-settlement-preview" as const;
/** useVendorPendingCods (hooks/use-vendor.ts) — carries the `codClaim` overlay. */
const VENDOR_PENDING_CODS_KEY = "vendor-pending-cods" as const;

// Strip undefined/empty values so the backend's additionalProperties:false schema
// never receives blanks.
function cleanParams(params: Record<string, unknown> = {}): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null) continue;
    if (typeof value === "string" && value.trim() === "") continue;
    out[key] = value as string;
  }
  return out;
}

// ─── Queries ──────────────────────────────────────────────────────────────────────

/**
 * List conflict tickets, optionally filtered by status / raisedByRole / orderId.
 * Polls every 15 s as a background freshness mechanism; the socket handles live
 * invalidation via useConflictsLive().
 */
export function useConflictsList(params: ConflictsListParams = {}) {
  const { enabled = true, ...restParams } = params;
  const cleaned = cleanParams(restParams);
  return useQuery<ConflictsResponse>({
    queryKey: [CONFLICTS_LIST_KEY, cleaned],
    enabled,
    queryFn: async () => {
      const r = await axiosInstance.get<ConflictsResponse>("/api/v1/conflict", {
        params: cleaned,
      });
      return r.data;
    },
    refetchInterval: 15_000,
  });
}

/**
 * Fetch a single conflict ticket by id. Polls every 15 s so the meta header /
 * status stays fresh while the admin works the ticket.
 */
export function useConflictById(id: string) {
  return useQuery<Conflict>({
    queryKey: [CONFLICT_DETAIL_KEY, id],
    queryFn: async () => {
      const r = await axiosInstance.get<{ success: boolean; conflict: Conflict }>(
        `/api/v1/conflict/${id}`
      );
      return r.data.conflict;
    },
    enabled: !!id,
    refetchInterval: 15_000,
  });
}

// ─── Mutation ───────────────────────────────────────────────────────────────────

/**
 * Move a conflict to a new status. A resolutionNote is required by the
 * ConflictStatusControl when closing; the backend contract accepts it optionally.
 * Invalidates the list and the affected ticket detail on success.
 */
export function useUpdateConflictStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      status,
      resolutionNote,
    }: {
      id: string;
      status: ConflictStatus;
      resolutionNote?: string;
    }) => {
      const r = await axiosInstance.patch<Conflict>(`/api/v1/conflict/${id}/status`, {
        status,
        ...(resolutionNote ? { resolutionNote } : {}),
      });
      return r.data;
    },
    onSuccess: (_data, { id }) => {
      void queryClient.invalidateQueries({ queryKey: [CONFLICTS_LIST_KEY] });
      void queryClient.invalidateQueries({ queryKey: [CONFLICT_DETAIL_KEY, id] });
      // Rejecting / reopening a COD claim changes what the preview and the
      // vendor's "Claim with admin" overlays say. Unmounted keys cost nothing.
      void queryClient.invalidateQueries({ queryKey: [COD_PREVIEW_KEY, id] });
      void queryClient.invalidateQueries({ queryKey: [COD_CANDIDATES_KEY] });
      void queryClient.invalidateQueries({ queryKey: [VENDOR_PENDING_CODS_KEY] });
    },
  });
}

/**
 * Create/Raise a dispute ticket for an order (rider or vendor).
 * POST /api/v1/conflict { orderId, category, description, clientRequestId? }
 */
export function useCreateConflict() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (dto: {
      orderId: string;
      category: ConflictCategory;
      description: string;
      clientRequestId?: string;
    }) => {
      const r = await axiosInstance.post<{
        success: boolean;
        conflict: Conflict;
        conversation: unknown;
        deduped?: boolean;
      }>("/api/v1/conflict", dto);
      return r.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [CONFLICTS_LIST_KEY] });
    },
  });
}

// ─── COD settlement claim ──────────────────────────────────────────────────────

/** One rider currently holding pending COD for the calling vendor. */
export type CodSettlementCandidate = {
  riderId: string;
  riderName: string | null;
  riderCode: string | null;
  riderPhone: string | null;
  /** 2dp string — the server's pending-COD sum for this vendor. */
  pendingAmount: string;
  orderCount: number;
  oldestDeliveredAt: string | null;
  /** An active claim already exists for (vendor, rider) — link to it, don't raise again. */
  openConflictId: string | null;
  openConflictStatus: ConflictStatus | null;
};

export type CodSettlementPreviewOrder = {
  orderId: string;
  orderNumber: string;
  branchId: string | null;
  branchName: string | null;
  deliveredAt: string | null;
  amount: string;
  walletTypeAtOrder: string | null;
};

/** GET /:id/cod-settlement/preview → data. What admin sees before approving. */
export type CodSettlementPreview = {
  conflictId: string;
  snapshot: { amount: string; orderCount: number; snapshotAt: string };
  /** The snapshot orders that are STILL pending — exactly what approve would pay. */
  current: { amount: string; orderCount: number; orders: CodSettlementPreviewOrder[] };
  settledSinceClaimCount: number;
  newerPendingCount: number;
  rider: {
    riderId: string;
    fullName: string;
    code: string;
    walletBalance: string;
    walletBalanceAfter: string;
    availabilityStatus: string;
    inProgressCount: number;
    assignedNotStartedCount: number;
    willLock: boolean;
  };
  /** A rider-initiated settlement code covering these orders is live → approve would 409. */
  liveSettlementPin: { pinEventId: string; expiresAt: string } | null;
};

export type CodSettlementClearance = {
  clearedAmount: string;
  orderCount: number;
  orderIds: string[];
  riderWalletBalance: string;
  riderLocked: boolean;
  riderForcedOffline: boolean;
  reassignedOrderIds: string[];
  /** A replay / concurrent second approve — nothing moved this time. */
  alreadyApproved: boolean;
};

/** 403 / 404 / 409 are answers (scope, gone, not a claim), not transient failures. */
function retryUnlessAnswered(failureCount: number, error: unknown): boolean {
  const status = serverErrorStatus(error);
  if (status === 403 || status === 404 || status === 409) return false;
  return failureCount < 2;
}

/**
 * Riders holding pending COD for this vendor — the "Riders holding your COD"
 * strip and the rider picker in the raise dialog. Vendor OWNER only: a
 * sub-user gets 403 forbidden_role, so callers gate `enabled` on
 * canRaiseCodSettlement() instead of firing a request that must fail.
 */
export function useCodSettlementCandidates(params: { search?: string; enabled?: boolean } = {}) {
  const { enabled = true, ...rest } = params;
  const cleaned = cleanParams(rest);
  return useQuery<CodSettlementCandidate[]>({
    queryKey: [COD_CANDIDATES_KEY, cleaned],
    enabled,
    queryFn: async () => {
      const r = await axiosInstance.get<{ success: boolean; items: CodSettlementCandidate[] }>(
        "/api/v1/conflict/cod-settlement/candidates",
        { params: cleaned }
      );
      return r.data.items ?? [];
    },
    staleTime: 10_000,
    refetchInterval: 30_000,
    retry: retryUnlessAnswered,
  });
}

/**
 * Raise a claim. The body carries a rider and a reason — never an amount or
 * order ids; the server snapshots both. Idempotent server-side on
 * `clientRequestId` and on (vendor, rider): a repeat answers 201 with
 * `deduped: true` and the EXISTING claim, which the caller treats as success.
 */
export function useRaiseCodSettlement() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (dto: { riderId: string; description: string; clientRequestId?: string }) => {
      const r = await axiosInstance.post<{
        success: boolean;
        conflict: Conflict;
        conversation: unknown;
        deduped: boolean;
      }>("/api/v1/conflict/cod-settlement", dto);
      return r.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [CONFLICTS_LIST_KEY] });
      void queryClient.invalidateQueries({ queryKey: [COD_CANDIDATES_KEY] });
      // The pending rows carry the `codClaim` overlay ("Claim with admin" badge).
      void queryClient.invalidateQueries({ queryKey: [VENDOR_PENDING_CODS_KEY] });
    },
  });
}

/**
 * What approving would pay right now. Approver only (admin / super_admin /
 * employee with `settlements`) — gate `enabled` on canApproveCodSettlement().
 * Polls while open: the vendor may still accept a normal PIN settle, which
 * shrinks `current` under the admin's eyes.
 */
export function useCodSettlementPreview(id: string, options: { enabled?: boolean } = {}) {
  const { enabled = true } = options;
  return useQuery<CodSettlementPreview>({
    queryKey: [COD_PREVIEW_KEY, id],
    enabled: enabled && !!id,
    queryFn: async () => {
      const r = await axiosInstance.get<{ success: boolean; data: CodSettlementPreview }>(
        `/api/v1/conflict/${id}/cod-settlement/preview`
      );
      return r.data.data;
    },
    refetchInterval: 15_000,
    retry: retryUnlessAnswered,
  });
}

/**
 * Approve: pay the vendor, debit the rider's wallet, close the orders — one
 * server transaction. `expectedAmount` MUST be `preview.current.amount` as
 * rendered on the button; the server refuses with 409
 * cod_settlement_amount_changed if the live sum moved, and this hook refetches
 * the preview so the next click shows (and binds) the new figure.
 *
 * Everything the clearance touches is invalidated: the claim (list, detail,
 * preview), the rider's money and lock badge (list, detail, wallet card), the
 * nearby-riders panels (a locked rider drops out of every one of them) and the
 * vendor's wallet.
 */
export function useApproveCodSettlement() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      expectedAmount,
      resolutionNote,
    }: {
      id: string;
      expectedAmount: string;
      resolutionNote?: string;
      /** For cache invalidation only — not sent. */
      riderId?: string | null;
      vendorId?: string | null;
    }) => {
      const r = await axiosInstance.post<{
        success: boolean;
        conflict: Conflict;
        clearance: CodSettlementClearance;
      }>(`/api/v1/conflict/${id}/approve-cod-settlement`, {
        expectedAmount,
        ...(resolutionNote ? { resolutionNote } : {}),
      });
      return r.data;
    },
    onSuccess: (data, { id, riderId, vendorId }) => {
      void queryClient.invalidateQueries({ queryKey: [CONFLICTS_LIST_KEY] });
      void queryClient.invalidateQueries({ queryKey: [CONFLICT_DETAIL_KEY, id] });
      void queryClient.invalidateQueries({ queryKey: [COD_PREVIEW_KEY, id] });
      // Prefix match: every order's nearby-riders panel, not one orderId.
      void queryClient.invalidateQueries({ queryKey: ["nearby-riders"] });
      invalidateRiderMoney(queryClient, data?.conflict?.riderId ?? riderId);
      invalidateVendorMoney(queryClient, data?.conflict?.vendorId ?? vendorId);
    },
    onError: (err, { id }) => {
      // The figure on the button is stale. Refetch so the admin reviews the new
      // one — never retry silently with a different amount.
      const code = serverErrorCode(err);
      if (
        code === "cod_settlement_amount_changed" ||
        code === "cod_settlement_nothing_pending" ||
        code === "settlement_in_flight"
      ) {
        void queryClient.invalidateQueries({ queryKey: [COD_PREVIEW_KEY, id] });
      }
    },
  });
}

// ─── Live invalidation ──────────────────────────────────────────────────────────

type ConflictSocketPayload = {
  conflictId?: string;
  conflict?: Partial<Conflict>;
};

/**
 * Subscribes to `conflict.created` / `conflict.updated` on the singleton socket
 * and invalidates the conflict list (and the affected detail, when the payload
 * carries an id) so every conflict surface stays live. Mount once per surface
 * that needs freshness (list page, sidebar badge).
 *
 * @param options.enabled - Gate the wiring on auth-readiness (defaults to true).
 */
export function useConflictsLive(options: { enabled?: boolean } = {}): void {
  const { enabled = true } = options;
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!enabled) return;

    const socket = getSocketIO();
    if (!socket.connected) socket.connect();

    function invalidate(payload: ConflictSocketPayload) {
      void queryClient.invalidateQueries({ queryKey: [CONFLICTS_LIST_KEY] });
      const id = payload?.conflictId ?? payload?.conflict?.id;
      if (id) {
        void queryClient.invalidateQueries({ queryKey: [CONFLICT_DETAIL_KEY, id] });
        void queryClient.invalidateQueries({ queryKey: [COD_PREVIEW_KEY, id] });
      }
      // A COD claim approved or rejected on another screen changes the vendor's
      // candidates strip and the pending rows' claim badge.
      if (
        payload?.conflict?.category === undefined ||
        payload.conflict.category === "cod_settlement"
      ) {
        void queryClient.invalidateQueries({ queryKey: [COD_CANDIDATES_KEY] });
        void queryClient.invalidateQueries({ queryKey: [VENDOR_PENDING_CODS_KEY] });
      }
    }

    socket.on("conflict.created", invalidate);
    socket.on("conflict.updated", invalidate);

    return () => {
      socket.off("conflict.created", invalidate);
      socket.off("conflict.updated", invalidate);
    };
  }, [enabled, queryClient]);
}
