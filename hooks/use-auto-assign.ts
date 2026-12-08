// Auto-assign master toggle — the SINGLE shared state behind the operator bar.
//
// One React Query key (["auto-assign-settings"]) feeds every surface that shows
// the switch: the All Orders page, the dashboard, the load-board badge and the
// reassign dialog's advisory. Same cache entry ⇒ flipping it on one page updates
// the other instantly; the 10s refetchInterval (matching useOrdersList so the
// numbers on screen agree) converges a second dispatcher's tab.
//
// Contract:
//   GET   /api/v1/admin/settings/auto-assign      → { success, data: AutoAssignSettings }
//   PATCH /api/v1/admin/settings/auto-assign      → { success, data: AutoAssignSettings }
//   POST  /api/v1/admin/orders/auto-assign-pending → { success, data: AutoAssignPendingResult }
//
// All requests go through axiosInstance (JWT + x-subdomain auto-attached).

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { axiosInstance } from "@/lib/axios/axios-instance";
import { useCurrentActor } from "@/hooks/use-current-actor";
import { useAppSelector } from "@/redux/store";
import { hasScreenAccess } from "@/lib/auth/portal-roles";
import type { AutoAssignSettingsValues } from "@/validations/auto-assign";

/** Stable key — every consumer must use THIS constant, never a literal. */
export const AUTO_ASSIGN_QUERY_KEY = ["auto-assign-settings"] as const;

const AUTO_ASSIGN_SETTINGS_PATH = "/api/v1/admin/settings/auto-assign";
const AUTO_ASSIGN_PENDING_PATH = "/api/v1/admin/orders/auto-assign-pending";

/**
 * Outcome of the most recent sweep, straight from the server (in-process, so a
 * backend restart blanks it back to null — the bar then honestly says "waiting
 * for the first check" rather than implying success).
 *
 * `trigger` distinguishes the scheduled tick from the one-shot "assign pending
 * now" action. It is optional so the UI degrades safely if the backend chooses
 * to simply not record the forced run instead of tagging it.
 */
export type AutoAssignLastRun = {
  /** ISO timestamp of the run. */
  at: string;
  assigned: number;
  skipped: number;
  /** Subset of `skipped` where no rider was online near the pickup. */
  skippedNoRider: number;
  /**
   * Subset of `skipped` where no online rider covers the order's zone.
   * Automatic dispatch is same-zone only, so this is how an order left pending
   * for want of a zone rider stays visible instead of silently waiting.
   */
  skippedNoZoneRider?: number;
  attempted: number;
  waitSeconds: number;
  trigger?: "scheduled" | "manual";
};

/**
 * How the auto engine treats zones. Always "hard" now — automatic assignment is
 * same-zone only (product rule 2026-10-26) and no longer a setting; the server
 * still reports it. A dispatcher assigning by hand may cross zones.
 */
export type ZoneDispatchMode = "soft" | "hard";

export type AutoAssignSettings = {
  enabled: boolean;
  waitSeconds: number;
  batchLimit: number;
  /** Read-only over the API — the sweep tick, used to state the honest window. */
  sweepEveryMs: number;
  /** Read-only, always "hard" — see ZoneDispatchMode. */
  zoneDispatchMode?: ZoneDispatchMode;
  /** Read-only: the most live orders the automatic sweep gives one rider. */
  maxActivePerRider?: number;
  /** Orders in pending_assignment RIGHT NOW, counted server-side. */
  pendingCount: number;
  /**
   * Pending orders auto-assign deliberately leaves for a person ("Area
   * required", "Check price", no zone). null = the count failed — unknown,
   * not zero. Optional for an older backend.
   */
  pendingNeedsArea?: number | null;
  pendingNeedsPriceCheck?: number | null;
  pendingNoZone?: number | null;
  lastRun: AutoAssignLastRun | null;
};

export type AutoAssignPendingResult = {
  assigned: number;
  skipped: number;
  /** WS3b — see AutoAssignLastRun.skippedNoZoneRider. */
  skippedNoZoneRider?: number;
  attempted: number;
};

/**
 * Read the effective auto-assign settings.
 *
 * `enabled: isOperator` is load-bearing, NOT an optimisation: the routes are
 * admin/supervisor-only, and a vendor deep-linking to /admin is never evicted by
 * PortalRoleGuard. Without the gate the query would 403 and — because
 * refetchInterval keeps firing after an error — poll a forbidden endpoint every
 * 10s forever. `retry: false` alone does NOT stop that.
 */
export function useAutoAssignSettings() {
  const { isOperator, role } = useCurrentActor();
  const permissions = useAppSelector((s) => s.login.user?.permissions || []);
  // Auto-assign belongs to the orders module: an employee without Orders access
  // neither sees the pill nor polls the setting (the backend 403s them anyway).
  const canSee = isOperator && hasScreenAccess(role, permissions, "orders");

  return useQuery({
    queryKey: AUTO_ASSIGN_QUERY_KEY,
    queryFn: async () => {
      const r = await axiosInstance.get<{ success: boolean; data: AutoAssignSettings }>(
        AUTO_ASSIGN_SETTINGS_PATH
      );
      return r.data.data;
    },
    enabled: canSee,
    // Same cadence as useOrdersList so the pending count in the bar and the rows
    // in the table can never disagree by more than one tick.
    refetchInterval: 10_000,
    retry: false,
  });
}

/**
 * Flip the master toggle / commit the wait window.
 *
 * The mutation returns the SAME shape as the GET, so the fresh value seeds the
 * cache directly — no round-trip before the switch settles.
 */
export function useUpdateAutoAssign() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (values: AutoAssignSettingsValues) => {
      const r = await axiosInstance.patch<{ success: boolean; data: AutoAssignSettings }>(
        AUTO_ASSIGN_SETTINGS_PATH,
        values
      );
      return r.data.data;
    },
    // A poll already in flight when the PATCH resolves would land AFTER
    // setQueryData and overwrite the fresh value with the PRE-flip one — the
    // switch visibly snaps back for up to 10s. Cancel at both ends of the
    // window: at mutation start, and again immediately before seeding.
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: AUTO_ASSIGN_QUERY_KEY });
    },
    onSuccess: async (data) => {
      await queryClient.cancelQueries({ queryKey: AUTO_ASSIGN_QUERY_KEY });
      queryClient.setQueryData(AUTO_ASSIGN_QUERY_KEY, data);
      // The load board / Unassigned pill drain as the sweep works — refresh the
      // surfaces that render those counts.
      void queryClient.invalidateQueries({ queryKey: ["orders"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] });
    },
  });
}

/**
 * One-shot "assign everything pending now" — the manual counterpart to the
 * toggle. Runs regardless of the master switch, which is exactly why it stays
 * available while auto-assign is OFF: without it, turning the feature off would
 * leave an operator with no bulk action at all.
 */
export function useAutoAssignPending() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (body: { waitSeconds?: number; limit?: number } = {}) => {
      const r = await axiosInstance.post<{ success: boolean; data: AutoAssignPendingResult }>(
        AUTO_ASSIGN_PENDING_PATH,
        body
      );
      return r.data.data;
    },
    onSuccess: () => {
      // pendingCount + lastRun both moved — re-read rather than guessing.
      void queryClient.invalidateQueries({ queryKey: AUTO_ASSIGN_QUERY_KEY });
      void queryClient.invalidateQueries({ queryKey: ["orders"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] });
    },
  });
}
