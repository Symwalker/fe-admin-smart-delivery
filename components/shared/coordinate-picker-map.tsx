"use client";

// components/shared/coordinate-picker-map.tsx
// Reusable branch-location picker: click the map (or drag the pin) to set
// lat/lng, and typing into the paired numeric inputs moves the pin — the two
// stay in sync BOTH ways because the pin is driven purely by the `lat`/`lng`
// props (the form is the single source of truth; this component owns no
// coordinate state of its own).
//
// Tiles: OpenFreeMap via lib/map/openfreemap.ts — the same style source the
// fleet / order-rider maps use (getMapStyle + next-themes dark switch), and the
// same tenant default center (DEFAULT_MAP_CENTER) when no value is set yet.
//
// No geocoder/search box on purpose: the repo has no geocoding client anywhere
// (fleet, tracking and order maps are all pin-only), and wiring one would add a
// new external dependency — deliberately out of scope.
//
// SSR-safe only via coordinate-picker-map-loader.tsx (MapLibre reads `window`
// at module-eval time), mirroring fleet-map-loader.tsx.
//
// RTL: the hint overlay anchors with `start-*` so it mirrors under Urdu/Arabic;
// the map canvas itself is direction-neutral.

import "maplibre-gl/dist/maplibre-gl.css";

import { useEffect, useRef } from "react";
import Map, {
  type MapLayerMouseEvent,
  type MapRef,
  Marker,
  NavigationControl,
} from "react-map-gl/maplibre";
import { useTheme } from "next-themes";
import { useTranslations } from "next-intl";
import { MapPin } from "lucide-react";

import { getMapStyle, DEFAULT_MAP_CENTER, DEFAULT_FLEET_ZOOM } from "@/lib/map/openfreemap";
import { cn } from "@/lib/tailwindUtils/utils";

export type CoordinatePickerMapProps = {
  /** Current latitude — NaN / null / undefined all mean "not set yet". */
  lat?: number | null;
  /** Current longitude — NaN / null / undefined all mean "not set yet". */
  lng?: number | null;
  /** Fired on map click or pin drag-end with the picked coordinates. */
  onChange: (coords: { lat: number; lng: number }) => void;
  /** Fixed height in px (default: 260). Pass "100%" to fill a parent. */
  height?: number | string;
  className?: string;
};

/** Zoom used once a concrete pin exists (street level, like order maps' flyTo). */
const PICKED_ZOOM = 15;

/** 6 decimal places ≈ 0.1 m — keeps form values readable, loses no precision. */
function round6(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}

function isValidCoordinate(lat?: number | null, lng?: number | null): lat is number {
  return (
    typeof lat === "number" &&
    typeof lng === "number" &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180
  );
}

export function CoordinatePickerMap({
  lat,
  lng,
  onChange,
  height = 260,
  className,
}: CoordinatePickerMapProps) {
  const t = useTranslations("shared.coordinatePicker");
  const { resolvedTheme } = useTheme();
  const mapStyle = getMapStyle(resolvedTheme === "dark");

  const mapRef = useRef<MapRef>(null);
  // Last coords WE emitted — lets the follow-effect tell "user typed into the
  // inputs" (recenter the camera) apart from "our own click echoed back through
  // the form" (camera already there; recentering would fight the user's pan).
  const lastEmitted = useRef<{ lat: number; lng: number } | null>(null);

  const hasPin = isValidCoordinate(lat, lng);

  // Typing coordinates moves the pin automatically (it renders from props);
  // this effect brings the CAMERA along when the change came from outside.
  useEffect(() => {
    if (!isValidCoordinate(lat, lng)) return;
    const emitted = lastEmitted.current;
    if (emitted && emitted.lat === lat && emitted.lng === lng) return;
    const map = mapRef.current?.getMap();
    if (!map) return;
    map.easeTo({ center: [lng as number, lat as number], zoom: PICKED_ZOOM, duration: 500 });
  }, [lat, lng]);

  function emit(nextLat: number, nextLng: number) {
    const picked = { lat: round6(nextLat), lng: round6(nextLng) };
    lastEmitted.current = picked;
    onChange(picked);
  }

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
          longitude: hasPin ? (lng as number) : DEFAULT_MAP_CENTER.lng,
          latitude: hasPin ? (lat as number) : DEFAULT_MAP_CENTER.lat,
          zoom: hasPin ? PICKED_ZOOM : DEFAULT_FLEET_ZOOM,
        }}
        style={{ width: "100%", height: "100%" }}
        mapStyle={mapStyle}
        attributionControl={false}
        cursor="crosshair"
        onClick={(e: MapLayerMouseEvent) => emit(e.lngLat.lat, e.lngLat.lng)}
      >
        <NavigationControl position="bottom-right" showCompass={false} />

        {hasPin && (
          <Marker
            longitude={lng as number}
            latitude={lat as number}
            anchor="bottom"
            draggable
            onDragEnd={(e) => emit(e.lngLat.lat, e.lngLat.lng)}
          >
            <div className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-white bg-primary shadow-md">
              <MapPin className="h-4 w-4 text-primary-foreground" />
            </div>
          </Marker>
        )}
      </Map>

      {/* Hint overlay — `start-2` keeps it RTL-correct. */}
      <div className="absolute top-2 start-2 z-10 flex items-center gap-1.5 rounded-full border border-border bg-background/80 px-2.5 py-1 text-[10px] font-medium text-muted-foreground shadow-sm backdrop-blur-sm">
        <MapPin className="h-3 w-3 shrink-0" />
        {hasPin ? t("hintSet") : t("hint")}
      </div>
    </div>
  );
}
