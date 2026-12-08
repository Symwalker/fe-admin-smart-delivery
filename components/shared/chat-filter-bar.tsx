"use client";

// components/shared/chat-filter-bar.tsx
//
// VB#3 — Trip-ID search + date range for every conversation list (unified inbox,
// support inbox, conflict tickets), in both the admin and vendor portals. One
// component so the three surfaces cannot drift the way the order-status chips
// did.
//
// "Trip ID" is the city-prefixed order number (KHI-…). It is the same value the
// backend calls `orderNumber` — see field-contracts.md, "Order / trip
// identifiers" — so there is no separate field to search on.
//
// RTL: the search icon is positioned with the logical `start-3` and the input
// padded with `ps-9`, so both flip in Urdu/Arabic. Date inputs are native and
// direction-aware on their own.

import { useTranslations } from "next-intl";
import { Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button/button";
import { cn } from "@/lib/tailwindUtils/utils";

export type ChatFilterValue = {
  q: string;
  dateFrom: string;
  dateTo: string;
};

export const EMPTY_CHAT_FILTER: ChatFilterValue = { q: "", dateFrom: "", dateTo: "" };

export function hasActiveChatFilter(value: ChatFilterValue): boolean {
  return value.q.trim() !== "" || value.dateFrom !== "" || value.dateTo !== "";
}

export function ChatFilterBar({
  value,
  onChange,
  className,
  /** Placeholder override — the conflict list searches category/description too. */
  searchPlaceholder,
}: {
  value: ChatFilterValue;
  onChange: (next: ChatFilterValue) => void;
  className?: string;
  searchPlaceholder?: string;
}) {
  const t = useTranslations("admin.chat.filters");

  function patch(part: Partial<ChatFilterValue>) {
    onChange({ ...value, ...part });
  }

  return (
    <div className={cn("space-y-2", className)}>
      <div className="relative">
        <Search className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
        <Input
          value={value.q}
          onChange={(e) => patch({ q: e.target.value })}
          placeholder={searchPlaceholder ?? t("searchPlaceholder")}
          aria-label={t("searchLabel")}
          className="ps-9 h-9 text-sm bg-background"
        />
      </div>

      <div className="flex items-end gap-2">
        <div className="flex-1 min-w-0 space-y-1">
          <label className="block text-[11px] font-medium text-muted-foreground">
            {t("dateFrom")}
          </label>
          <Input
            type="date"
            value={value.dateFrom}
            // `max` stops the operator picking a range that can never match.
            max={value.dateTo || undefined}
            onChange={(e) => patch({ dateFrom: e.target.value })}
            className="h-9 text-[11px] px-2 bg-background"
          />
        </div>
        <div className="flex-1 min-w-0 space-y-1">
          <label className="block text-[11px] font-medium text-muted-foreground">
            {t("dateTo")}
          </label>
          <Input
            type="date"
            value={value.dateTo}
            min={value.dateFrom || undefined}
            onChange={(e) => patch({ dateTo: e.target.value })}
            className="h-9 text-[11px] px-2 bg-background"
          />
        </div>
        {hasActiveChatFilter(value) && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => onChange(EMPTY_CHAT_FILTER)}
            aria-label={t("clear")}
            title={t("clear")}
            className="h-9 w-9 shrink-0 text-muted-foreground"
          >
            <X className="h-4 w-4" />
          </Button>
        )}
      </div>
    </div>
  );
}
