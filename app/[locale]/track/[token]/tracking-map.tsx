"use client";

// Tracking map — SSR-unsafe (MapLibre reads `window`).
// Imported dynamically in page.tsx via dynamic(..., { ssr: false }).

import "maplibre-gl/dist/maplibre-gl.css";

import { useRef, useEffect } from "react";
import Map, { type MapRef, Marker, NavigationControl } from "react-map-gl/maplibre";
import { useTheme } from "next-themes";
import { Store, Home } from "lucide-react";

import {
  getMapStyle,
  DEFAULT_MAP_CENTER,
  DEFAULT_FLEET_ZOOM,
  NORTH_UP_MAP_PROPS,
} from "@/lib/map/openfreemap";
import { cn } from "@/lib/tailwindUtils/utils";
import { AnimatedMarker } from "@/components/shared/animated-marker";
import { RiderPin } from "@/components/shared/rider-pin";

type LatLng = { lat: number; lng: number; label?: string | null };

export type TrackingMapProps = {
  pickup?: LatLng | null;
  dropoff?: LatLng | null;
  riderPosition?: { lat: number; lng: number; ts: number } | null;
  height?: number | string;
  className?: string;
};

export function TrackingMap({
  pickup,
  dropoff,
  riderPosition,
  height = 280,
  className,
}: TrackingMapProps) {
  const { resolvedTheme } = useTheme();
  const mapStyle = getMapStyle(resolvedTheme === "dark");
  const mapRef = useRef<MapRef>(null);
  const hasFit = useRef(false);

  const points: { lng: number; lat: number }[] = [];
  if (riderPosition) points.push({ lng: riderPosition.lng, lat: riderPosition.lat });
  if (pickup) points.push({ lng: pickup.lng, lat: pickup.lat });
  if (dropoff) points.push({ lng: dropoff.lng, lat: dropoff.lat });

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
        { padding: 60, maxZoom: 15 }
      );
    }
    hasFit.current = true;
  });

  const initialCenter = points[0] ?? { lng: DEFAULT_MAP_CENTER.lng, lat: DEFAULT_MAP_CENTER.lat };

  return (
    <div className={cn("relative w-full overflow-hidden", className)} style={{ height }}>
      <Map
        ref={mapRef}
        initialViewState={{
          longitude: initialCenter.lng,
          latitude: initialCenter.lat,
          zoom: DEFAULT_FLEET_ZOOM,
        }}
        style={{ width: "100%", height: "100%" }}
        mapStyle={mapStyle}
        attributionControl={false}
        {...NORTH_UP_MAP_PROPS}
      >
        <NavigationControl position="bottom-right" showCompass={false} />

        {pickup && (
          <Marker longitude={pickup.lng} latitude={pickup.lat} anchor="center">
            <div className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-[#F15922] shadow-md">
              <Store className="h-3.5 w-3.5 text-white" />
            </div>
          </Marker>
        )}

        {dropoff && (
          <Marker longitude={dropoff.lng} latitude={dropoff.lat} anchor="center">
            <div className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-sky-500 shadow-md">
              <Home className="h-3.5 w-3.5 text-white" />
            </div>
          </Marker>
        )}

        {riderPosition && (
          // Glides between polls instead of jumping (lib/map/marker-motion.ts);
          // the customer's link carries no heading, so the chevron follows the
          // direction of each move.
          <AnimatedMarker position={riderPosition} anchor="center">
            <RiderPin />
          </AnimatedMarker>
        )}
      </Map>
    </div>
  );
}
