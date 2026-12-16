"use client";

// components/shared/rider-pin.tsx
//
// The single-rider pin drawn by OrderRiderMap (admin + vendor order detail) and
// the public TrackingMap — one copy instead of two identical blocks. Render it
// inside <AnimatedMarker>: the heading chevron reads the bearing that marker
// publishes as CSS vars. (The admin live map has its own, richer pin:
// FleetRiderMarker.)

import { Bike } from "lucide-react";

import { MarkerHeadingArrow } from "./animated-marker";

export function RiderPin() {
  return (
    <div
      data-testid="rider-pin"
      className="relative flex h-9 w-9 items-center justify-center rounded-full border-2 border-white bg-[#F15922] shadow-lg"
    >
      <MarkerHeadingArrow offset={1} className="text-[#F15922]" />
      <Bike className="h-4 w-4 text-white" />
      <span className="absolute -bottom-1 -end-1 flex h-3 w-3">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#F15922] opacity-75" />
        <span className="relative inline-flex h-3 w-3 rounded-full bg-[#F15922]" />
      </span>
    </div>
  );
}
