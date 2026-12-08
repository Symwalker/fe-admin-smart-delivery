"use client";

// The order beside its chat, so an admin can answer "where is my rider / how
// much cash" without leaving the inbox. Reads the same query as that portal's
// order detail page (["order", id] / ["vendor-order", id]), so both stay in step.

import Link from "next/link";
import { useTranslations } from "next-intl";
import { ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button/button";
import { OrderPaymentBadge, OrderStatusBadge } from "@/components/shared/order-badges";
import { useOrderById } from "@/hooks/use-foodgo";
import { useVendorOrderById } from "@/hooks/use-vendor";
import { orderHref, type OrderChatsPortal } from "./portal";
import { formatMoneyWithCurrency } from "@/lib/money/money";
import { formatTenantDateTime } from "@/lib/dates/tenant-time";

interface OrderContextCardProps {
  orderId: string;
  locale: string;
  portal: OrderChatsPortal;
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-0.5">
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <div className="text-xs font-medium text-foreground break-words">{children}</div>
    </div>
  );
}

export function OrderContextCard({ orderId, locale, portal }: OrderContextCardProps) {
  const t = useTranslations("admin.orderChats.context");
  // Each portal reads its OWN order endpoint — a vendor 403s on the admin one.
  // Both hooks are always called (rules of hooks); an empty id disables one.
  const adminQuery = useOrderById(portal === "admin" ? orderId : "");
  const vendorQuery = useVendorOrderById(portal === "vendor" ? orderId : "");
  const { isLoading, isError } = portal === "vendor" ? vendorQuery : adminQuery;
  const order = portal === "vendor" ? vendorQuery.data : adminQuery.data;
  const riderName =
    portal === "vendor" ? vendorQuery.data?.rider?.name : adminQuery.data?.riderName;

  if (isLoading) {
    return <p className="p-4 text-xs text-muted-foreground">{t("loading")}</p>;
  }
  if (isError || !order) {
    return <p className="p-4 text-xs text-destructive">{t("error")}</p>;
  }

  return (
    <div className="p-4 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {t("title")}
        </p>
        <OrderStatusBadge order={order} />
      </div>

      {portal === "admin" && <Row label={t("vendor")}>{order.vendorName ?? "—"}</Row>}
      <Row label={t("rider")}>{riderName ?? t("noRider")}</Row>
      <Row label={t("customer")}>
        {order.customerName}
        {order.customerPhone && (
          <span className="block text-muted-foreground tabular-nums" dir="ltr">
            {order.customerPhone}
          </span>
        )}
      </Row>
      {order.pickupAddress && <Row label={t("pickup")}>{order.pickupAddress}</Row>}
      <Row label={t("dropoff")}>{order.customerAddress}</Row>
      <Row label={t("total")}>
        <span className="flex flex-wrap items-center gap-2">
          <span className="tabular-nums" dir="ltr">
            {formatMoneyWithCurrency(order.orderTotal, locale, order.currency)}
          </span>
          <OrderPaymentBadge order={order} />
        </span>
      </Row>
      <Row label={t("created")}>
        <span className="tabular-nums" dir="ltr">
          {formatTenantDateTime(order.createdAt)}
        </span>
      </Row>

      <Button asChild size="sm" variant="outline" className="w-full gap-1.5">
        <Link href={orderHref(portal, locale, order.id)}>
          <ExternalLink className="h-3.5 w-3.5" />
          {t("openOrder")}
        </Link>
      </Button>
    </div>
  );
}
