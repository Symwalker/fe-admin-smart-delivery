"use client";

// Horizontally scrolling status pills for the "New chat" pickers (admin and
// vendor): All, then every lifecycle status. The value is what the list
// endpoints take as `?status=` — "all" means no filter.

import { useTranslations } from "next-intl";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import { cn } from "@/lib/tailwindUtils/utils";
import { useLifecycleStatusLabel } from "@/components/shared/order-badges";
import { ORDER_STATUS_FILTERS, type OrderStatusFilter } from "@/lib/orders/status-filters";

export type OrderStatusTab = "all" | OrderStatusFilter;
const TABS: OrderStatusTab[] = ["all", ...ORDER_STATUS_FILTERS];

interface OrderStatusTabsProps {
  value: OrderStatusTab;
  onChange: (tab: OrderStatusTab) => void;
}

export function OrderStatusTabs({ value, onChange }: OrderStatusTabsProps) {
  const t = useTranslations("admin.orderChats.statusTabs");
  const statusLabel = useLifecycleStatusLabel();
  return (
    <ScrollArea className="border-b border-border shrink-0">
      <div role="tablist" aria-label={t("label")} className="flex gap-2 px-6 py-3 w-max">
        {TABS.map((s) => (
          <button
            key={s}
            type="button"
            role="tab"
            aria-selected={value === s}
            onClick={() => onChange(s)}
            className={cn(
              "px-3 py-1 rounded-full border text-xs font-medium whitespace-nowrap transition-colors",
              value === s
                ? "bg-primary text-primary-foreground border-primary"
                : "bg-background text-muted-foreground border-border hover:text-foreground"
            )}
          >
            {s === "all" ? t("all") : statusLabel(s)}
          </button>
        ))}
      </div>
      <ScrollBar orientation="horizontal" />
    </ScrollArea>
  );
}
