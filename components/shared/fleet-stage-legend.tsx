"use client";

// components/shared/fleet-stage-legend.tsx
//
// What the ring colours on the live map mean. Labels are the shared status
// labels (same words as the order board); colours from the one palette owner.

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ChevronDown, ChevronUp } from "lucide-react";

import { FLEET_LEGEND_STAGES, orderStageMapColor } from "@/lib/orders/order-display";

function Swatch({ color, ring = true }: { color: string; ring?: boolean }) {
  return (
    <span
      className="inline-block h-3 w-3 shrink-0 rounded-full"
      style={ring ? { border: `3px solid ${color}` } : { backgroundColor: "#F15922" }}
      aria-hidden="true"
    />
  );
}

export function FleetStageLegend({ defaultOpen = true }: { defaultOpen?: boolean }) {
  const t = useTranslations("admin.map.legend");
  const tStatus = useTranslations("shared.order.status");
  const [open, setOpen] = useState(defaultOpen);

  return (
    <div className="absolute top-2 end-2 z-10 max-w-[220px] rounded-[var(--radius)] border border-border bg-background/90 text-[10px] shadow-sm backdrop-blur-sm">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-2 px-2.5 py-1.5 font-semibold"
      >
        {open ? t("title") : t("show")}
        {open ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
      </button>
      {open && (
        <ul className="space-y-1 px-2.5 pb-2" data-testid="fleet-stage-legend">
          {FLEET_LEGEND_STAGES.map((s) => (
            <li key={s} className="flex items-center gap-1.5">
              <Swatch color={orderStageMapColor(s)} />
              {tStatus(s)}
            </li>
          ))}
          <li className="flex items-center gap-1.5">
            <Swatch color={orderStageMapColor("delivered")} />
            {t("done")}
          </li>
          <li className="flex items-center gap-1.5">
            <Swatch color="" ring={false} />
            {t("idle")}
          </li>
          <li className="text-muted-foreground">{t("multi")}</li>
        </ul>
      )}
    </div>
  );
}
