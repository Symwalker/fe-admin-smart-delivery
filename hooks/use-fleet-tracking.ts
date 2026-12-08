// hooks/use-fleet-tracking.ts
// React Query hook for the fleet snapshot endpoint.
// Contract: GET /api/v1/tracking/fleet?zoneId= → { count, riders: FleetRider[] }

import { useQuery } from "@tanstack/react-query";
import { axiosInstance } from "@/lib/axios/axios-instance";

// ─── Types ───────────────────────────────────────────────────────────────────

/**
 * One order a rider is carrying, for the live map's stage ring. Server-derived
 * (backend helpers/orderDisplay) — the same displayStatus / displayStatusSince
 * the order board shows. Ordered by assignment, so arcs keep their position.
 */
export type FleetActiveOrder = {
  orderId: string;
  orderNumber: string | null;
  displayStatus: string;
  displayStatusSince: string | null;
};

export type FleetRider = {
  riderId: string;
  /** Enriched by the /tracking/fleet snapshot endpoint (may be absent in older socket events) */
  fullName?: string;
  vehicleType?: string;
  code?: string;
  /** Snapshot only — resolved rider photo (admin-uploaded, else application selfie). */
  photoUrl?: string | null;
  lat: number;
  lng: number;
  heading?: number;
  speed?: number;
  zoneIds: string[];
  ts: string; // ISO timestamp of the last location update
  /**
   * Snapshot only. `[]` = idle (no ring), `null` = the server could not read
   * stages ("stage unavailable"), `undefined` = rider just arrived by socket
   * and the snapshot hasn't caught up ("loading").
   */
  activeOrders?: FleetActiveOrder[] | null;
};

export type FleetSnapshot = {
  count: number;
  riders: FleetRider[];
};

// ─── Query ────────────────────────────────────────────────────────────────────

/**
 * Fetches a point-in-time snapshot of all active riders for a given zone (or
 * the entire fleet when `zoneId` is omitted). Used to seed the map markers
 * before the socket stream takes over.
 *
 * staleTime is intentionally short (15 s) — the socket hook merges live
 * updates on top, so this is only the "cold start" dataset.
 */
export function useFleetSnapshot(zoneId?: string) {
  return useQuery<FleetSnapshot>({
    queryKey: ["fleet-snapshot", zoneId ?? "all"],
    queryFn: async () => {
      const params: Record<string, string> = {};
      if (zoneId) params.zoneId = zoneId;

      const r = await axiosInstance.get<FleetSnapshot>("/api/v1/tracking/fleet", { params });
      return r.data;
    },
    staleTime: 2_000,
    // Poll the snapshot frequently so markers move even when the live socket
    // isn't connected; the socket (when up) provides instant updates on top.
    refetchInterval: 3_000,
  });
}
