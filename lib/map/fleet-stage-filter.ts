// Live map "order stage" filter (dashboard widget + Live Map tab).
//
// The stages offered are the legend's — the same server-derived displayStatus
// values the ring colours show — plus "idle" (online, no order). Filtering is
// client-side over the rider's snapshot `activeOrders`, so it costs no extra
// request and agrees with the ring by construction.

import type { FleetRider } from "@/hooks/use-fleet-tracking";
import { FLEET_LEGEND_STAGES } from "@/lib/orders/order-display";

/** Sentinel for "no filter" — a Radix Select item cannot carry an empty value. */
export const ALL_STAGES = "all";
/** Online riders carrying no order. */
export const IDLE_STAGE = "idle";

export type FleetStageFilter =
  typeof ALL_STAGES | typeof IDLE_STAGE | (typeof FLEET_LEGEND_STAGES)[number];

export const FLEET_STAGE_FILTERS: readonly FleetStageFilter[] = [
  ...FLEET_LEGEND_STAGES,
  IDLE_STAGE,
];

/**
 * Does this rider belong under the chosen stage? A rider with several orders
 * matches when ANY of them is in the stage (they show up under each).
 *
 * A rider whose stages are unknown — `undefined` (just arrived by socket, the
 * snapshot hasn't caught up) or `null` (the server could not read them) — is
 * hidden under a specific stage rather than guessed: a dispatcher filtering
 * "Assigned" must not see someone who may be idle. They reappear on the next
 * snapshot (≤ 3 s).
 */
export function riderMatchesStage(rider: FleetRider, stage: FleetStageFilter | undefined): boolean {
  if (!stage || stage === ALL_STAGES) return true;
  const orders = rider.activeOrders;
  if (orders == null) return false;
  if (stage === IDLE_STAGE) return orders.length === 0;
  return orders.some((o) => o.displayStatus === stage);
}

/**
 * Rider name search. Matches the full name or the rider code, case-insensitive.
 * A rider the snapshot hasn't named yet (just arrived by socket) does not match
 * a non-empty search — they appear on the next snapshot (≤ 3 s) if they do.
 */
export function riderMatchesSearch(rider: FleetRider, search: string | undefined): boolean {
  const q = (search ?? "").trim().toLowerCase();
  if (!q) return true;
  return (
    (rider.fullName ?? "").toLowerCase().includes(q) || (rider.code ?? "").toLowerCase().includes(q)
  );
}
