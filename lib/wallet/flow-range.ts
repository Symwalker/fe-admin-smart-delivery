// Date-range presets for the vendor wallet's two flow cards (COD received /
// fees deducted). Each card owns its own range. Days are tenant-local
// YYYY-MM-DD, both ends inclusive — the server reads them the same way
// (tenantDayBoundsUtc) — and `null` on both ends means all time.

import { addTenantDays, tenantMonthBoundsYmd, tenantTodayYmd } from "@/lib/dates/tenant-time";

export const FLOW_PRESETS = ["all", "today", "last7", "thisMonth", "lastMonth", "custom"] as const;
export type FlowPreset = (typeof FLOW_PRESETS)[number];

export type FlowRange = { from: string | null; to: string | null };

/** The range a preset stands for, as of `today`. "custom" is the caller's own range. */
export function presetRange(preset: FlowPreset, today: string = tenantTodayYmd()): FlowRange {
  switch (preset) {
    case "today":
      return { from: today, to: today };
    case "last7":
      return { from: addTenantDays(today, -6), to: today };
    case "thisMonth":
      return { from: tenantMonthBoundsYmd(today).from, to: today };
    case "lastMonth":
      return tenantMonthBoundsYmd(addTenantDays(tenantMonthBoundsYmd(today).from, -1));
    case "all":
    case "custom":
    default:
      return { from: null, to: null };
  }
}

/** A custom range is usable once at least one end is set and from ≤ to. */
export function isValidRange({ from, to }: FlowRange): boolean {
  if (from && to) return from <= to;
  return true;
}
