"use client";

// components/shared/fleet-map-loader.tsx
// SSR-safe dynamic loader for <FleetMap>.
// MapLibre GL reads `window` at module evaluation time, so it must be
// loaded only on the client (ssr: false).

import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/skeleton";
import type { FleetMapProps } from "./fleet-map";

const FleetMapInner = dynamic(() => import("./fleet-map").then((m) => ({ default: m.FleetMap })), {
  ssr: false,
  // Fills the caller's box (below) so the placeholder is the map's own height —
  // a fixed 400 px made the 560 px dashboard map jump when it loaded.
  loading: () => <Skeleton className="h-full w-full rounded-[var(--radius)]" />,
});

export function FleetMapLoader(props: FleetMapProps) {
  return (
    <div style={{ height: props.height ?? 400 }}>
      <FleetMapInner {...props} />
    </div>
  );
}
