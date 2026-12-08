"use client";

// components/shared/order-stage-clock.tsx
//
// How long an order has been in its current stage — the orders board's
// "In stage" column. Open stages tick ("12m"); closed ones show when they
// closed ("14:32", with the date when it was not today). The stage LABEL is
// the Status badge in the next column, so it is not repeated here.
//
// The start time is the server's `displayStatusSince`; this component only
// subtracts. All rows share one interval (hooks/use-now.ts).

import { useTranslations } from "next-intl";
import { useNow } from "@/hooks/use-now";
import { humanizeDurationMs } from "@/lib/dates/duration";
import {
  isClosedDisplayStatus,
  orderDisplayStatus,
  type DisplayableOrder,
} from "@/lib/orders/order-display";
import {
  formatTenantDateTime,
  formatTenantTime,
  tenantTodayYmd,
  tenantYmd,
} from "@/lib/dates/tenant-time";
import { cn } from "@/lib/tailwindUtils/utils";

/** "14:05" today, "24 Oct, 14:05" otherwise — a bare time from last week reads as today. */
export function formatStageStamp(iso: string): string {
  return tenantYmd(iso) === tenantTodayYmd() ? formatTenantTime(iso) : formatTenantDateTime(iso);
}

export function OrderStageClock({
  order,
  className,
}: {
  order: DisplayableOrder;
  className?: string;
}) {
  const t = useTranslations("admin.orderDetail.tripEvents");
  const now = useNow();
  const since = order.displayStatusSince;

  if (!since || Number.isNaN(new Date(since).getTime())) {
    return <span className={cn("text-xs text-muted-foreground", className)}>—</span>;
  }

  const stamp = formatStageStamp(since);
  const closed = isClosedDisplayStatus(String(orderDisplayStatus(order)));

  if (closed || now == null) {
    // The time is isolated (FSI…PDI) rather than the whole span forced LTR, so
    // "{time} پر" keeps its RTL word order in ur/ar.
    const isolated = `\u2068${stamp}\u2069`;
    return (
      <span
        className={cn("text-xs tabular-nums text-muted-foreground", className)}
        title={formatTenantDateTime(since)}
      >
        {closed ? t("closedAt", { time: isolated }) : isolated}
      </span>
    );
  }

  return (
    <span
      className={cn("text-xs font-semibold tabular-nums text-foreground", className)}
      title={t("since", { time: formatTenantDateTime(since) })}
    >
      <span dir="ltr">{humanizeDurationMs(now - new Date(since).getTime(), t, "minutes")}</span>
    </span>
  );
}
