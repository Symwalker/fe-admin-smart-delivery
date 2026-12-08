"use client";

// components/shared/animated-marker.tsx
//
// A react-map-gl <Marker> that GLIDES to each new position and exposes the
// direction of travel, instead of teleporting every 3 s. Used by every map that
// shows a moving rider: FleetMap (admin live map + dashboard widget),
// OrderRiderMap (admin + vendor order detail) and the public TrackingMap.
// The motion rules live in lib/map/marker-motion.ts — don't re-implement them
// in a page.
//
// Per-frame updates are IMPERATIVE (maplibre Marker.setLngLat + CSS custom
// properties on the marker element), never React state: a fleet of 100 riders
// re-rendering their popover trees 60×/s would melt the admin dashboard.
//
// react-map-gl's <Marker> re-applies its longitude/latitude props on EVERY
// render (any parent re-render — the fleet map's 5-s stale tick, another
// rider's socket fix). Passing the raw target there would snap the marker to the
// end of its glide mid-flight, so it is given the CURRENT drawn position.
//
// Children read the bearing from CSS, not props:
//   --marker-bearing        rotation, e.g. `rotate(var(--marker-bearing))`
//   --marker-bearing-known  1 once a direction is known, else 0 (use as opacity)
// <MarkerHeadingArrow> below is the standard consumer.

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Marker, type MarkerProps } from "react-map-gl/maplibre";
import type { Marker as MaplibreMarker } from "maplibre-gl";

import {
  createMarkerMotion,
  prefersReducedMotion,
  type MotionFix,
  type MotionFrame,
} from "@/lib/map/marker-motion";
import { cn } from "@/lib/tailwindUtils/utils";

export interface AnimatedMarkerProps {
  /** The latest known fix. A new object with the same coords is a no-op. */
  position: MotionFix;
  anchor?: MarkerProps["anchor"];
  /** Called on every drawn frame (e.g. camera follow). Keep it cheap. */
  onFrame?: (frame: MotionFrame) => void;
  children: ReactNode;
}

function applyFrame(marker: MaplibreMarker | null, frame: MotionFrame) {
  if (!marker) return;
  marker.setLngLat([frame.lng, frame.lat]);
  const el = marker.getElement();
  el.style.setProperty("--marker-bearing", `${frame.bearing ?? 0}deg`);
  el.style.setProperty("--marker-bearing-known", frame.bearing == null ? "0" : "1");
}

export function AnimatedMarker({
  position,
  anchor = "center",
  onFrame,
  children,
}: AnimatedMarkerProps) {
  const markerRef = useRef<MaplibreMarker | null>(null);
  const onFrameRef = useRef(onFrame);
  useEffect(() => {
    onFrameRef.current = onFrame;
  }, [onFrame]);

  // useState, not useRef: one engine per mounted marker, readable in render.
  const [motion] = useState(() =>
    createMarkerMotion({
      onFrame: (frame) => {
        applyFrame(markerRef.current, frame);
        onFrameRef.current?.(frame);
      },
      reducedMotion: prefersReducedMotion,
    })
  );

  useEffect(() => () => motion.stop(), [motion]);

  const { lat, lng, heading, speed } = position;
  useEffect(() => {
    motion.setTarget({ lat, lng, heading, speed });
  }, [motion, lat, lng, heading, speed]);

  // Before the first fix lands (effects run after render) draw at the target.
  const drawn = motion.current() ?? { lat, lng };

  return (
    <Marker ref={markerRef} longitude={drawn.lng} latitude={drawn.lat} anchor={anchor}>
      {children}
    </Marker>
  );
}

export interface MarkerHeadingArrowProps {
  /** Gap in px between the parent's edge and the arrow. */
  offset?: number;
  /** Hide regardless of bearing (stale rider). */
  hidden?: boolean;
  className?: string;
}

/**
 * A small chevron orbiting its (relative-positioned) parent, pointing the way
 * the rider is travelling. Invisible until a bearing is known, so a rider who
 * has not moved yet never points north by accident. Purely decorative: the
 * marker's own aria-label carries the meaning.
 */
export function MarkerHeadingArrow({ offset = 2, hidden, className }: MarkerHeadingArrowProps) {
  return (
    <span
      aria-hidden="true"
      data-testid="marker-heading-arrow"
      className={cn(
        "pointer-events-none absolute flex justify-center transition-opacity duration-300",
        className
      )}
      style={{
        inset: -(offset + 7),
        transform: "rotate(var(--marker-bearing, 0deg))",
        opacity: hidden ? 0 : "var(--marker-bearing-known, 0)",
      }}
    >
      <svg width="12" height="7" viewBox="0 0 12 7" className="drop-shadow-sm">
        <path d="M6 0 L12 7 L0 7 Z" fill="currentColor" stroke="white" strokeWidth="1" />
      </svg>
    </span>
  );
}
