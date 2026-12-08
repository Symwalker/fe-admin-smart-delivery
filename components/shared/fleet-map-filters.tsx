"use client";

// components/shared/fleet-map-filters.tsx
//
// Zone + order-stage filters for the live map — one component so the dashboard
// widget and the Live Map tab offer exactly the same choices.

import { useTranslations } from "next-intl";
import { Search } from "lucide-react";

import { useZonesList } from "@/hooks/use-foodgo";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { orderStageMapColor } from "@/lib/orders/order-display";
import {
  ALL_STAGES,
  FLEET_STAGE_FILTERS,
  IDLE_STAGE,
  type FleetStageFilter,
} from "@/lib/map/fleet-stage-filter";
import { cn } from "@/lib/tailwindUtils/utils";

const ALL_ZONES = "__all__";

export function FleetMapFilters({
  zoneId,
  onZoneChange,
  stage,
  onStageChange,
  search,
  onSearchChange,
  className,
}: {
  zoneId: string | undefined;
  onZoneChange: (zoneId: string | undefined) => void;
  stage: FleetStageFilter;
  onStageChange: (stage: FleetStageFilter) => void;
  search: string;
  onSearchChange: (search: string) => void;
  className?: string;
}) {
  const t = useTranslations("admin.map");
  const tStatus = useTranslations("shared.order.status");
  const { data: zonesData } = useZonesList();
  const zones = zonesData?.items ?? [];

  const stageLabel = (s: FleetStageFilter) =>
    s === IDLE_STAGE ? t("stageFilter.idle") : tStatus(s);

  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)}>
      <div className="relative">
        <Search className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
        <Input
          type="search"
          placeholder={t("riderSearch.placeholder")}
          aria-label={t("riderSearch.label")}
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          className="ps-9 h-9 w-48 text-sm bg-card"
          data-testid="fleet-rider-search"
        />
      </div>
      <Select
        value={zoneId ?? ALL_ZONES}
        onValueChange={(v) => onZoneChange(v === ALL_ZONES ? undefined : v)}
      >
        <SelectTrigger className="h-9 w-44 text-sm bg-card" aria-label={t("zoneFilter")}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL_ZONES}>{t("allZones")}</SelectItem>
          {zones.map((z) => (
            <SelectItem key={z.id} value={z.id}>
              {z.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select value={stage} onValueChange={(v) => onStageChange(v as FleetStageFilter)}>
        <SelectTrigger
          className="h-9 w-48 text-sm bg-card"
          aria-label={t("stageFilter.label")}
          data-testid="fleet-stage-filter"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL_STAGES}>{t("stageFilter.all")}</SelectItem>
          {FLEET_STAGE_FILTERS.map((s) => (
            <SelectItem key={s} value={s}>
              <span className="flex items-center gap-2">
                {/* Same swatch as the map legend (idle = the plain helmet colour). */}
                <span
                  className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                  style={
                    s === IDLE_STAGE
                      ? { backgroundColor: "#F15922" }
                      : { border: `3px solid ${orderStageMapColor(s)}` }
                  }
                  aria-hidden="true"
                />
                {stageLabel(s)}
              </span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
