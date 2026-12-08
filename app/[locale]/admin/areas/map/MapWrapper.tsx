"use client";

import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/skeleton";

const MapClient = dynamic(() => import("./MapClientComponent"), {
  ssr: false,
  loading: () => <Skeleton className="w-full h-[calc(100vh-100px)] rounded-xl" />,
});

export default function MapWrapper() {
  return <MapClient />;
}
