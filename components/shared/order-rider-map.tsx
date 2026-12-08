"use client";

// components/shared/order-rider-map.tsx
// Order-scoped live map: ONE rider (this order's) + pickup/customer context pins.
// Tiles: OpenFreeMap. Data: useRiderTrack (per-rider snapshot + watch:rider socket).
// The rider glides between fixes via AnimatedMarker (lib/map/marker-motion.ts).
// Works for admin AND vendor (the per-rider endpoint is not admin-gated).

import "maplibre-gl/dist/maplibre-gl.css";

import { useCallback, useEffect, useMemo, useRef } from "react";
import Map, { type MapRef, Marker, NavigationControl } from "react-map-gl/maplibre";
import { useTheme } from "next-themes";
import { Wifi, WifiOff, Store, Home } from "lucide-react";

import {
  getMapStyle,
  DEFAULT_MAP_CENTER,
  DEFAULT_FLEET_ZOOM,
  NORTH_UP_MAP_PROPS,
} from "@/lib/map/openfreemap";
import { useRiderTrack } from "@/hooks/use-rider-track";
import type { MotionFrame } from "@/lib/map/marker-motion";
import { cn } from "@/lib/tailwindUtils/utils";
import { AnimatedMarker } from "./animated-marker";
import { RiderPin } from "./rider-pin";

/** How long camera-follow stays off after the user pans or zooms the map. */
const FOLLOW_PAUSE_MS = 15_000;

export type LatLng = { lat: number; lng: number; label?: string };

export type OrderRiderMapProps = {
  riderId?: string | null;
  pickup?: LatLng | null;
  customer?: LatLng | null;
  height?: number | string;
  /** Shown when there is no assigned rider yet. */
  noRiderLabel?: string;
  liveLabel?: string;
  connectingLabel?: string;
  className?: string;
};

export function OrderRiderMap({
  riderId,
  pickup,
  customer,
  height = 340,
  noRiderLabel = "No rider assigned yet",
  liveLabel = "Live",
  connectingLabel = "Connecting…",
  className,
}: OrderRiderMapProps) {
  const { resolvedTheme } = useTheme();
  const mapStyle = getMapStyle(resolvedTheme === "dark");

  const mapRef = useRef<MapRef>(null);
  const hasFit = useRef(false);

  const { position, connected } = useRiderTrack(riderId);

  // Collect all points to fit the camera to.
  const points = useMemo(() => {
    const p: { lng: number; lat: number }[] = [];
    if (position) p.push({ lng: position.lng, lat: position.lat });
    if (pickup) p.push({ lng: pickup.lng, lat: pickup.lat });
    if (customer) p.push({ lng: customer.lng, lat: customer.lat });
    return p;
  }, [position, pickup, customer]);

  // Fit bounds once when we first have points.
  useEffect(() => {
    if (hasFit.current || points.length === 0) return;
    const map = mapRef.current?.getMap();
    if (!map) return;
    if (points.length === 1) {
      map.flyTo({ center: [points[0].lng, points[0].lat], zoom: 14 });
    } else {
      let minLng = Infinity,
        maxLng = -Infinity,
        minLat = Infinity,
        maxLat = -Infinity;
      for (const pt of points) {
        minLng = Math.min(minLng, pt.lng);
        maxLng = Math.max(maxLng, pt.lng);
        minLat = Math.min(minLat, pt.lat);
        maxLat = Math.max(maxLat, pt.lat);
      }
      map.fitBounds(
        [
          [minLng, minLat],
          [maxLng, maxLat],
        ],
        { padding: 70, maxZoom: 15 }
      );
    }
    hasFit.current = true;
  }, [points]);

  // Keep the rider centered as it moves (gentle follow). Driven by the marker's
  // own frames, not by each fix: an easeTo per fix (600 ms) reached the new
  // spot long before the 3-s glide did, so the pin visibly trailed the centre.
  //
  // Following pauses for FOLLOW_PAUSE_MS after the user pans/zooms: a per-frame
  // follow otherwise snapped the camera back ~16 ms after every gesture, so an
  // admin/vendor could never look at the pickup or drop while the rider moved.
  // It resumes with one ease back to the rider. Skipped while the map is
  // already moving (a gesture in progress, the initial fit, that ease).
  const lastGestureAt = useRef(0);
  const followPaused = useRef(false);
  const onMoveStart = useCallback((e: { originalEvent?: unknown }) => {
    // Programmatic moves (our jumpTo/easeTo/fitBounds) carry no originalEvent.
    if (e.originalEvent) lastGestureAt.current = Date.now();
  }, []);
  const followRider = useCallback((frame: MotionFrame) => {
    const map = mapRef.current?.getMap();
    if (!map || map.isMoving()) return;
    if (Date.now() - lastGestureAt.current < FOLLOW_PAUSE_MS) {
      followPaused.current = true;
      return;
    }
    if (followPaused.current) {
      followPaused.current = false;
      map.easeTo({ center: [frame.lng, frame.lat], duration: 800 });
      return;
    }
    map.jumpTo({ center: [frame.lng, frame.lat] });
  }, []);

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
          longitude: pickup?.lng ?? customer?.lng ?? DEFAULT_MAP_CENTER.lng,
          latitude: pickup?.lat ?? customer?.lat ?? DEFAULT_MAP_CENTER.lat,
          zoom: DEFAULT_FLEET_ZOOM,
        }}
        style={{ width: "100%", height: "100%" }}
        mapStyle={mapStyle}
        attributionControl={false}
        {...NORTH_UP_MAP_PROPS}
        onMoveStart={onMoveStart}
      >
        <NavigationControl position="bottom-right" showCompass={false} />

        {pickup && (
          <Marker longitude={pickup.lng} latitude={pickup.lat} anchor="center">
            <div className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-emerald-500 shadow-md">
              <Store className="h-3.5 w-3.5 text-white" />
            </div>
          </Marker>
        )}

        {customer && (
          <Marker longitude={customer.lng} latitude={customer.lat} anchor="center">
            <div className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-sky-500 shadow-md">
              <Home className="h-3.5 w-3.5 text-white" />
            </div>
          </Marker>
        )}

        {position && (
          <AnimatedMarker position={position} anchor="center" onFrame={followRider}>
            <RiderPin />
          </AnimatedMarker>
        )}
      </Map>

      {/* Status badge: live/connecting when a rider is assigned, else "no rider" */}
      <div
        className={cn(
          "absolute top-2 start-2 z-10 flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-medium shadow-sm backdrop-blur-sm",
          !riderId
            ? "border-border bg-background/80 text-muted-foreground"
            : connected
              ? "border-success/30 bg-success/10 text-success"
              : "border-warning/30 bg-warning/10 text-warning"
        )}
      >
        {!riderId ? (
          <>{noRiderLabel}</>
        ) : connected ? (
          <>
            <Wifi className="h-3 w-3" /> {liveLabel}
          </>
        ) : (
          <>
            <WifiOff className="h-3 w-3 animate-pulse" /> {connectingLabel}
          </>
        )}
      </div>
    </div>
  );
}
