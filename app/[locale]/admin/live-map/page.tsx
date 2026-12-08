"use client";

import { useTranslations } from "next-intl";
import { Map } from "lucide-react";
import { FleetMapLoader } from "@/components/shared/fleet-map-loader";
import { FleetMapFilters } from "@/components/shared/fleet-map-filters";
import { useFleetSnapshot } from "@/hooks/use-fleet-tracking";
import { ALL_STAGES, type FleetStageFilter } from "@/lib/map/fleet-stage-filter";
import { Badge } from "@/components/ui/badge";
import { useState } from "react";
import { cn } from "@/lib/tailwindUtils/utils";

// ─── Page ────────────────────────────────────────────────────────────────────

export default function LiveMapPage() {
  const t = useTranslations("admin.liveMap");

  const [selectedZone, setSelectedZone] = useState<string | undefined>(undefined);
  const [stage, setStage] = useState<FleetStageFilter>(ALL_STAGES);
  const [search, setSearch] = useState("");

  // Fleet snapshot for the rider count badge (the FleetMapLoader polls internally)
  const { data: snapshot } = useFleetSnapshot(selectedZone);
  const onlineCount = snapshot?.count ?? 0;

  return (
    <div className="flex flex-col gap-5 h-full">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-[var(--radius)] bg-primary/10">
            <Map className="h-4 w-4 text-primary" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-foreground">{t("title")}</h1>
            <p className="text-xs text-muted-foreground">{t("subtitle")}</p>
          </div>
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          {/* Online rider count badge */}
          <Badge
            className={cn(
              "px-3 py-1 rounded-full text-xs font-semibold",
              onlineCount > 0
                ? "bg-success/10 text-success border border-success/20"
                : "bg-muted text-muted-foreground border border-border"
            )}
          >
            {t("ridersOnline", { count: onlineCount })}
          </Badge>

          <FleetMapFilters
            zoneId={selectedZone}
            onZoneChange={setSelectedZone}
            stage={stage}
            onStageChange={setStage}
            search={search}
            onSearchChange={setSearch}
          />
        </div>
      </div>

      {/* Full-height fleet map */}
      <div className="flex-1 min-h-[500px]">
        <FleetMapLoader
          zoneId={selectedZone}
          stage={stage}
          search={search}
          height="100%"
          className="h-full"
        />
      </div>
    </div>
  );
}
