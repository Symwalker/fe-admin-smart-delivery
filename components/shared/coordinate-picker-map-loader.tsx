"use client";

// components/shared/coordinate-picker-map-loader.tsx
// SSR-safe dynamic loader for <CoordinatePickerMap>.
// MapLibre GL reads `window` at module evaluation time, so it must be
// loaded only on the client (ssr: false) — same pattern as fleet-map-loader.

import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/skeleton";
import type { CoordinatePickerMapProps } from "./coordinate-picker-map";

const CoordinatePickerMapInner = dynamic(
  () => import("./coordinate-picker-map").then((m) => ({ default: m.CoordinatePickerMap })),
  {
    ssr: false,
    loading: () => <Skeleton className="w-full rounded-[var(--radius)]" style={{ height: 260 }} />,
  }
);

export function CoordinatePickerMapLoader(props: CoordinatePickerMapProps) {
  return <CoordinatePickerMapInner {...props} />;
}
