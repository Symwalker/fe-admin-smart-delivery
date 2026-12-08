"use client";

// components/shared/rider-zone-names.tsx
//
// A rider's assigned zones, by NAME — the riders list "Zone" column and the
// rider detail page. Riders carry zone ids (`zoneIds`); names come from the
// one zones list the portal already caches (useZonesList), so no extra request
// per row.
//
// Zones are compulsory for riders, but riders created before that rule may
// still have none. Those get a visible "No zone" badge rather than a dash: such
// a rider never shows under a zone on the live map, and their Edit page is
// where it gets fixed.

import { useTranslations } from "next-intl";
import { AlertTriangle } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { useZonesList } from "@/hooks/use-foodgo";
import { cn } from "@/lib/tailwindUtils/utils";

export function RiderZoneNames({
  zoneIds,
  className,
}: {
  zoneIds: string[] | null | undefined;
  className?: string;
}) {
  const t = useTranslations("admin.riders");
  const { data } = useZonesList();
  const ids = Array.isArray(zoneIds) ? zoneIds : [];

  if (ids.length === 0) {
    return (
      <Badge
        className={cn(
          "inline-flex w-fit items-center gap-1 rounded-full border border-warning/40 bg-warning/10 px-2 py-0.5 text-[10px] font-medium text-warning",
          className
        )}
      >
        <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
        {t("noZone")}
      </Badge>
    );
  }

  const byId = new Map((data?.items ?? []).map((z) => [z.id, z.name]));
  // Until the zones list loads, or for a zone since deleted, show a neutral
  // placeholder instead of a raw uuid.
  const names = ids.map((id) => byId.get(id) ?? (data ? t("unknownZone") : "…"));

  return (
    <span className={cn("text-xs", className)} title={names.join(", ")}>
      {names.join(", ")}
    </span>
  );
}
