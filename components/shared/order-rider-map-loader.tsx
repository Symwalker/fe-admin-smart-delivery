"use client";

// components/shared/order-rider-map-loader.tsx
// SSR-safe dynamic loader for <OrderRiderMap> (MapLibre reads `window` at import).

import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/skeleton";
import type { OrderRiderMapProps } from "./order-rider-map";

const OrderRiderMapInner = dynamic(
  () => import("./order-rider-map").then((m) => ({ default: m.OrderRiderMap })),
  {
    ssr: false,
    loading: () => <Skeleton className="w-full rounded-[var(--radius)]" style={{ height: 340 }} />,
  }
);

export function OrderRiderMapLoader(props: OrderRiderMapProps) {
  return <OrderRiderMapInner {...props} />;
}
