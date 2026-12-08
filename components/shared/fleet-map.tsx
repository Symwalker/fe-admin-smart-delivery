"use client";

// components/shared/fleet-map.tsx
// Real-time fleet map using MapLibre GL via react-map-gl/maplibre.
// Tiles: OpenFreeMap (free, no API key).
// Data: REST snapshot (useFleetSnapshot) merged with socket live updates (useFleetSocket).
//
// SSR-safe: this file has "use client" at the top and is also wrapped in a
// dynamic import with ssr:false at the usage site (fleet-map-loader.tsx).

import "maplibre-gl/dist/maplibre-gl.css";

import { useEffect, useMemo, useRef, useState } from "react";
import Map, { type MapRef, NavigationControl } from "react-map-gl/maplibre";
import { useTheme } from "next-themes";
import { useTranslations } from "next-intl";
import { Wifi, WifiOff } from "lucide-react";

import {
  getMapStyle,
  DEFAULT_MAP_CENTER,
  DEFAULT_FLEET_ZOOM,
  RIDER_STALE_SECONDS,
  NORTH_UP_MAP_PROPS,
} from "@/lib/map/openfreemap";
import { useFleetSnapshot, type FleetRider } from "@/hooks/use-fleet-tracking";
import { useFleetSocket } from "@/hooks/use-fleet-socket";
import { cn } from "@/lib/tailwindUtils/utils";
import { AnimatedMarker } from "./animated-marker";
import { FleetRiderMarker } from "./fleet-rider-marker";
import { FleetStageLegend } from "./fleet-stage-legend";
import {
  ALL_STAGES,
  riderMatchesSearch,
  riderMatchesStage,
  type FleetStageFilter,
} from "@/lib/map/fleet-stage-filter";

// ─── Types ───────────────────────────────────────────────────────────────────

export type FleetMapProps = {
  /** Optional zone filter — when set, only riders in this zone are shown */
  zoneId?: string;
  /** Optional order-stage filter — only riders holding an order in this stage */
  stage?: FleetStageFilter;
  /** Optional rider search — name or rider code */
  search?: string;
  /** When set, one specific rider is focused (order detail page) */
  focusRiderId?: string;
  /** Fixed height in px (default: 400). Pass "100%" to fill a parent. */
  height?: number | string;
  className?: string;
};

// ─── Helper: is a rider position stale? ──────────────────────────────────────

function isStale(ts: string): boolean {
  return Date.now() - new Date(ts).getTime() > RIDER_STALE_SECONDS * 1000;
}

// ─── Connection status badge ──────────────────────────────────────────────────

function ConnectionBadge({
  connected,
  label,
  connectingLabel,
}: {
  connected: boolean;
  label: string;
  connectingLabel: string;
}) {
  return (
    <div
      className={cn(
        "absolute top-2 start-2 z-10 flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-medium shadow-sm backdrop-blur-sm",
        connected
          ? "border-success/30 bg-success/10 text-success"
          : "border-warning/30 bg-warning/10 text-warning"
      )}
    >
      {connected ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3 animate-pulse" />}
      {connected ? label : connectingLabel}
    </div>
  );
}

// ─── FleetMap ────────────────────────────────────────────────────────────────

export function FleetMap({
  zoneId,
  stage = ALL_STAGES,
  search = "",
  focusRiderId,
  height = 400,
  className,
}: FleetMapProps) {
  const t = useTranslations("admin.map");
  // At most one rider card open at a time.
  const [openRiderId, setOpenRiderId] = useState<string | null>(null);
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === "dark";
  const mapStyle = getMapStyle(isDark);

  const mapRef = useRef<MapRef>(null);
  const hasFitBounds = useRef(false);
  // Re-fit when the zone filter changes: the map only fitted on first load, so
  // after picking a zone its riders could be entirely off-screen.
  // Same for the stage filter and the name search: the riders left in view can
  // be anywhere (searching one rider flies to them).
  const searchKey = search.trim().toLowerCase();
  const fitKey = `${zoneId ?? ""}|${stage}|${searchKey}`;
  const fittedKeyRef = useRef(fitKey);
  if (fittedKeyRef.current !== fitKey) {
    fittedKeyRef.current = fitKey;
    hasFitBounds.current = false;
  }

  // REST snapshot (seeds the map on first load)
  const { data: snapshot } = useFleetSnapshot(zoneId);
  const snapshotRiders = useMemo(() => snapshot?.riders ?? [], [snapshot]);

  // Live socket positions merged on top
  const { positions, connected, seededFrom } = useFleetSocket(zoneId, snapshotRiders);

  // Stale-marker pruning: re-check every 5 s
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 5_000);
    return () => clearInterval(id);
  }, []);

  // Collect visible markers (non-stale unless focused)
  const markers = useMemo<FleetRider[]>(() => {
    const result: FleetRider[] = [];
    positions.forEach((r) => {
      // Always show focused rider, otherwise hide stale ones and those
      // outside the chosen order stage / name search.
      if (r.riderId === focusRiderId) result.push(r);
      else if (!isStale(r.ts) && riderMatchesStage(r, stage) && riderMatchesSearch(r, searchKey))
        result.push(r);
    });
    return result;
    // `tick` is a dependency on purpose: without it the 5 s re-render never
    // re-ran this filter, so stale riders were never actually pruned.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [positions, focusRiderId, stage, searchKey, tick]);

  // Auto-fit bounds to markers on first meaningful load (and again per zone)
  useEffect(() => {
    if (hasFitBounds.current) return;
    // Wait for THIS view's snapshot: right after a zone switch a few in-zone
    // riders survive from the previous view, and fitting to them used up the
    // once-per-zone fit (a single survivor even zoomed to 15) before the rest
    // of the zone's riders arrived — off-screen.
    if (!snapshot || seededFrom !== snapshotRiders) return;
    if (markers.length === 0) return;
    const map = mapRef.current?.getMap();
    if (!map) return;

    if (markers.length === 1) {
      map.flyTo({ center: [markers[0].lng, markers[0].lat], zoom: 15 });
      hasFitBounds.current = true;
      return;
    }

    // Build bounding box
    let minLng = Infinity,
      maxLng = -Infinity,
      minLat = Infinity,
      maxLat = -Infinity;
    for (const r of markers) {
      if (r.lng < minLng) minLng = r.lng;
      if (r.lng > maxLng) maxLng = r.lng;
      if (r.lat < minLat) minLat = r.lat;
      if (r.lat > maxLat) maxLat = r.lat;
    }

    map.fitBounds(
      [
        [minLng, minLat],
        [maxLng, maxLat],
      ],
      { padding: 60, maxZoom: 15 }
    );
    hasFitBounds.current = true;
  }, [markers, snapshot, seededFrom, snapshotRiders]);

  // When focusRiderId changes, fly to that rider
  useEffect(() => {
    if (!focusRiderId) return;
    const rider = positions.get(focusRiderId);
    if (!rider) return;
    const map = mapRef.current?.getMap();
    if (!map) return;
    map.flyTo({ center: [rider.lng, rider.lat], zoom: 15, duration: 800 });
  }, [focusRiderId, positions]);

  return (
    <div
      className={cn(
        "relative w-full overflow-hidden rounded-[var(--radius)] border border-border",
        className
      )}
      style={{ height }}
    >
      <Map
        ref={mapRef}
        initialViewState={{
          longitude: DEFAULT_MAP_CENTER.lng,
          latitude: DEFAULT_MAP_CENTER.lat,
          zoom: DEFAULT_FLEET_ZOOM,
        }}
        style={{ width: "100%", height: "100%" }}
        mapStyle={mapStyle}
        attributionControl={false}
        {...NORTH_UP_MAP_PROPS}
        // Panning the map closes an open rider card.
        onDragStart={() => setOpenRiderId(null)}
      >
        <NavigationControl position="bottom-right" showCompass={false} />

        {markers.map((rider) => (
          // AnimatedMarker glides between fixes (lib/map/marker-motion.ts) —
          // keyed by rider so each keeps its own motion across re-renders.
          <AnimatedMarker key={rider.riderId} position={rider} anchor="center">
            <FleetRiderMarker
              rider={rider}
              isFocused={rider.riderId === focusRiderId}
              stale={isStale(rider.ts)}
              open={openRiderId === rider.riderId}
              onOpenChange={(o) =>
                setOpenRiderId((cur) => (o ? rider.riderId : cur === rider.riderId ? null : cur))
              }
            />
          </AnimatedMarker>
        ))}
      </Map>

      {/* Live connection indicator */}
      <ConnectionBadge connected={connected} label={t("live")} connectingLabel={t("connecting")} />

      {/* A zone / stage with nobody in it: say so instead of an empty map. */}
      {(zoneId || stage !== ALL_STAGES || searchKey) && snapshot && markers.length === 0 && (
        <div className="pointer-events-none absolute inset-x-0 top-1/2 z-10 flex -translate-y-1/2 justify-center">
          <span className="rounded-full border border-border bg-background/90 px-3 py-1.5 text-xs text-muted-foreground shadow-sm">
            {searchKey
              ? t("riderSearch.noMatch")
              : stage !== ALL_STAGES
                ? t("stageFilter.noRiders")
                : t("noRiders")}
          </span>
        </div>
      )}

      {/* What the ring colours mean. Collapsed on the small dashboard widget. */}
      <FleetStageLegend defaultOpen={typeof height !== "number" || height > 360} />

      {/* Rider count badge */}
      {markers.length > 0 && (
        <div className="absolute bottom-2 start-2 z-10 rounded-full border border-border bg-background/80 px-2.5 py-1 text-[10px] font-medium text-foreground shadow-sm backdrop-blur-sm">
          {t("riderCount", { count: markers.length })}
        </div>
      )}
    </div>
  );
}
