// hooks/use-fleet-socket.ts
// Subscribes to real-time rider position updates via Socket.io.
// Reuses the singleton from socket/socket.io.ts — does NOT create a new socket.
//
// Server-side contract:
//   emit  → 'subscribe' { channel: 'fleet' }   (always — a zone filter is applied client-side)
//   on    ← 'rider:location:update' { riderId, lat, lng, heading?, speed?, zoneIds, ts }
//   on    ← 'rider:availability'    { available, rider: { id }, ts }  (toggle on/off duty)
//   on    ← 'rider:connection'      { online, rider: { id }, ts }     (app went dark >30 s)
//   on    ← 'order.*'               any order transition → refetch the snapshot (stage ring)
//
// Room: tenant:<id>:fleet. NOT the zone room: the shell's RiderAvailabilityToaster
// keeps this same singleton socket in the fleet room anyway, so every fix arrived
// regardless (twice for in-zone riders) and out-of-zone riders flickered on a
// zoned map until the next snapshot removed them.

"use client";

import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { getSocketIO } from "@/socket/socket.io";
import type { FleetRider } from "./use-fleet-tracking";
import type {
  RiderAvailabilityPayload,
  RiderConnectionPayload,
  RiderLocationIntegrityPayload,
} from "./use-rider-availability-live";

// ─── Types ────────────────────────────────────────────────────────────────────

export type LivePositions = Map<string, FleetRider>;

/**
 * A socket fix RECEIVED (browser clock) less than this ago survives a snapshot
 * that doesn't list the rider yet. Aged on receive time, not the fix's server
 * `ts`: comparing server time against the browser clock wiped a just-online
 * rider off the map whenever the admin PC's clock ran a few seconds fast.
 */
const FRESH_FIX_MS = 5_000;

/** Debounce for order.* → snapshot refetch (a settle can emit a burst). */
const ORDER_EVENT_DEBOUNCE_MS = 400;

// A module-level constant, NOT a `= []` default: a fresh array per render
// re-ran the re-seed effect, which set state, which re-rendered — forever.
const EMPTY: FleetRider[] = [];

/** The position fields a live fix carries — merged INTO the rider's entry. */
function withFix(base: FleetRider | undefined, fix: FleetRider): FleetRider {
  if (!base) return fix;
  return {
    ...base,
    lat: fix.lat,
    lng: fix.lng,
    heading: fix.heading,
    speed: fix.speed,
    ts: fix.ts,
    zoneIds: fix.zoneIds ?? base.zoneIds,
  };
}

// ─── Hook ─────────────────────────────────────────────────────────────────────

/**
 * Subscribes to rider location updates from the socket server.
 *
 * @param zoneId - When provided subscribes to zone-scoped channel; otherwise
 *                 subscribes to the full fleet channel.
 * @param snapshotRiders - Initial riders from the REST snapshot to seed the map.
 *
 * @returns `positions` — a Map<riderId, FleetRider> that is updated in-place
 *          on every incoming event.  React sees a new Map reference each time
 *          so components re-render automatically.
 */
export function useFleetSocket(
  zoneId?: string,
  snapshotRiders: FleetRider[] = EMPTY
): { positions: LivePositions; connected: boolean; seededFrom: FleetRider[] | null } {
  const queryClient = useQueryClient();
  // Seed the map from the snapshot so markers appear immediately on mount.
  const [positions, setPositions] = useState<LivePositions>(() => {
    const m = new Map<string, FleetRider>();
    for (const r of snapshotRiders) {
      m.set(r.riderId, r);
    }
    return m;
  });

  // riderId → server ts at which the rider went off duty / dark. A snapshot or
  // location fix stamped at or before that moment was in flight when the rider
  // dropped and must not resurrect the marker.
  const offlineSinceRef = useRef<Map<string, number>>(new Map());
  // riderId → browser time the last socket fix arrived (see FRESH_FIX_MS).
  const receivedAtRef = useRef<Map<string, number>>(new Map());
  const isSupersededByOffline = (r: FleetRider) => {
    const since = offlineSinceRef.current.get(r.riderId);
    return since !== undefined && new Date(r.ts).getTime() <= since;
  };

  // Re-seed when the snapshot changes (e.g. zone filter changes or refetch).
  // The snapshot is authoritative for WHO is online: the backend deletes a
  // rider's position the moment they go off duty or their socket drops, so a
  // rider missing from it is offline. Merging only (never removing) is what
  // left an offline rider on the map until the 30 s stale cut-off.
  const prevSnapshotRef = useRef<FleetRider[]>([]);
  // Which snapshot `positions` was last re-seeded from. The map waits for it to
  // equal the current snapshot before auto-fitting: in the render where a new
  // zone's snapshot first arrives, `positions` still holds the previous view's
  // survivors (the re-seed runs in an effect), and fitting then zoomed to them.
  const [seededFrom, setSeededFrom] = useState<FleetRider[] | null>(null);
  // Read by the re-seed below without making it re-run on a zone switch (the
  // new zone's snapshot is what triggers it).
  const zoneIdRef = useRef(zoneId);
  zoneIdRef.current = zoneId;
  useEffect(() => {
    if (prevSnapshotRef.current === snapshotRiders) return;
    prevSnapshotRef.current = snapshotRiders;
    setSeededFrom(snapshotRiders);
    setPositions((prev) => {
      const m = new Map<string, FleetRider>();
      for (const r of snapshotRiders) {
        if (isSupersededByOffline(r)) continue;
        // Identity + activeOrders always come from the snapshot (a socket fix
        // carries neither); the POSITION from whichever copy is newer.
        const existing = prev.get(r.riderId);
        m.set(
          r.riderId,
          existing && new Date(existing.ts) > new Date(r.ts) ? withFix(r, existing) : r
        );
      }
      // A rider who came online after this snapshot was taken is not in it yet —
      // keep their just-arrived socket fix rather than flicker them off. In a
      // zone view, ONLY if that fix says they serve the zone: otherwise every
      // zone switch kept the previous view's recently-pinging riders on the map.
      const now = Date.now();
      const zone = zoneIdRef.current;
      prev.forEach((r, id) => {
        const at = receivedAtRef.current.get(id);
        if (m.has(id) || at === undefined || now - at >= FRESH_FIX_MS) return;
        if (zone && !(Array.isArray(r.zoneIds) && r.zoneIds.includes(zone))) return;
        m.set(id, r);
      });
      return m;
    });
  }, [snapshotRiders]);

  const [connected, setConnected] = useState(false);

  useEffect(() => {
    const socket = getSocketIO();
    // A zone switch starts a new view: fixes received under the previous one
    // must not count as "just arrived" here.
    receivedAtRef.current.clear();

    // Ensure connected before subscribing
    if (!socket.connected) {
      socket.connect();
    }

    function onConnect() {
      setConnected(true);
      socket.emit("subscribe", { channel: "fleet" });
    }

    function onDisconnect() {
      setConnected(false);
    }

    function onLocationUpdate(data: FleetRider) {
      if (isSupersededByOffline(data)) return;
      // Zone filter, client-side (see the header: we are always in the fleet room).
      if (zoneId && !(Array.isArray(data.zoneIds) && data.zoneIds.includes(zoneId))) {
        // A rider SHOWN here whose fix no longer serves the zone (an admin just
        // moved them) leaves now, not when the next snapshot happens to land.
        setPositions((prev) => {
          if (!prev.has(data.riderId)) return prev;
          const next = new Map(prev);
          next.delete(data.riderId);
          return next;
        });
        receivedAtRef.current.delete(data.riderId);
        return;
      }
      receivedAtRef.current.set(data.riderId, Date.now());
      setPositions((prev) => {
        const next = new Map(prev);
        // Merge POSITION only, newest wins. Replacing the whole entry with the
        // bare socket payload dropped the rider's name and stage ring.
        const existing = next.get(data.riderId);
        if (!existing || new Date(data.ts) >= new Date(existing.ts)) {
          next.set(data.riderId, withFix(existing, data));
        }
        return next;
      });
    }

    // The rider is back — forget the "went offline at" stamp so nothing they
    // send from now on can be mistaken for an in-flight pre-offline fix.
    function clearOffline(riderId: string | undefined) {
      if (riderId) offlineSinceRef.current.delete(riderId);
    }

    // Off duty / lost connection → drop the marker now instead of waiting for
    // the next snapshot poll or the stale cut-off.
    function removeRider(riderId: string | undefined, ts: number | undefined) {
      if (!riderId) return;
      offlineSinceRef.current.set(riderId, ts ?? Date.now());
      setPositions((prev) => {
        if (!prev.has(riderId)) return prev;
        const next = new Map(prev);
        next.delete(riderId);
        return next;
      });
    }

    function onAvailability(payload: RiderAvailabilityPayload) {
      if (!payload?.available) removeRider(payload?.rider?.id, payload?.ts);
      else clearOffline(payload?.rider?.id);
    }

    function onConnection(payload: RiderConnectionPayload) {
      if (!payload?.online) removeRider(payload?.rider?.id, payload?.ts);
      else clearOffline(payload?.rider?.id);
    }

    // Mock location detected: the server already dropped the rider's live
    // position and stops fanning out their fixes — drop the marker here too
    // instead of leaving the last pre-mock fix frozen on the map. The next
    // genuine fix re-adds it through rider:location:update.
    function onLocationIntegrity(payload: RiderLocationIntegrityPayload) {
      if (payload?.mocked) removeRider(payload?.rider?.id, payload?.ts);
      else clearOffline(payload?.rider?.id);
    }

    // Any order transition (assigned, arrived, picked up, delivered, settled,
    // cancelled, reassigned, …) can change a rider's stage ring. A PREFIX
    // filter, not a list of names: a new transition must not silently stop the
    // map recolouring. Debounced — a settle emits several at once.
    let orderTimer: ReturnType<typeof setTimeout> | null = null;
    function onAnyEvent(event: string) {
      if (typeof event !== "string" || !event.startsWith("order.")) return;
      if (orderTimer) clearTimeout(orderTimer);
      orderTimer = setTimeout(() => {
        orderTimer = null;
        void queryClient.invalidateQueries({ queryKey: ["fleet-snapshot"] });
      }, ORDER_EVENT_DEBOUNCE_MS);
    }

    // If already connected, subscribe immediately
    if (socket.connected) {
      onConnect();
      setConnected(true);
    }

    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    socket.on("rider:location:update", onLocationUpdate);
    socket.on("rider:availability", onAvailability);
    socket.on("rider:connection", onConnection);
    socket.on("rider:location_integrity", onLocationIntegrity);
    socket.onAny?.(onAnyEvent);

    return () => {
      if (orderTimer) clearTimeout(orderTimer);
      socket.offAny?.(onAnyEvent);
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      socket.off("rider:location:update", onLocationUpdate);
      socket.off("rider:availability", onAvailability);
      socket.off("rider:connection", onConnection);
      socket.off("rider:location_integrity", onLocationIntegrity);
    };
  }, [zoneId, queryClient]);

  return { positions, connected, seededFrom };
}
