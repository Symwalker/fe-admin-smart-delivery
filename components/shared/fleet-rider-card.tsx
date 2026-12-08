"use client";

// components/shared/fleet-rider-card.tsx
//
// The card behind a live-map rider pin: who the rider is, and for every order
// they carry — its number, stage label and how long it has been in that stage.
// The stage label comes from the same `shared.order.status` catalog as the
// order board's badge, and the elapsed time is the same <OrderStageClock> as
// its "In stage" column, so the map can never word or time a stage differently.

import Link from "next/link";
import { useTranslations } from "next-intl";

import type { FleetRider } from "@/hooks/use-fleet-tracking";
import { useCurrentLocale } from "@/hooks/use-current-locale";
import { orderStageMapColor } from "@/lib/orders/order-display";
import { OrderStageClock } from "./order-stage-clock";
import { RiderAvatar } from "./rider-avatar";

export function FleetRiderCard({ rider }: { rider: FleetRider }) {
  const t = useTranslations("admin.map.rider");
  const tStatus = useTranslations("shared.order.status");
  const locale = useCurrentLocale();
  const orders = rider.activeOrders;
  const label = (s: string) => (tStatus.has(s) ? tStatus(s) : s.replace(/_/g, " "));

  return (
    <div className="space-y-2 text-start">
      <div className="flex items-center gap-2.5">
        <RiderAvatar name={rider.fullName ?? rider.code} photoUrl={rider.photoUrl} />
        <div className="min-w-0">
          <p className="text-sm font-semibold leading-tight">
            {rider.fullName ?? rider.code ?? "—"}
          </p>
          <p className="text-[11px] text-muted-foreground">
            {rider.code && <span dir="ltr">{rider.code}</span>}
            {rider.code && rider.vehicleType && " · "}
            {rider.vehicleType}
          </p>
        </div>
      </div>

      {orders === undefined ? (
        <p className="text-xs text-muted-foreground">{t("ordersLoading")}</p>
      ) : orders === null ? (
        <p className="text-xs text-muted-foreground">{t("ordersUnavailable")}</p>
      ) : orders.length === 0 ? (
        <p className="text-xs text-muted-foreground">{t("noActiveOrder")}</p>
      ) : (
        <ul className="space-y-1.5" data-testid="fleet-rider-orders">
          {orders.map((o) => (
            <li key={o.orderId} className="flex items-center gap-2 text-xs">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: orderStageMapColor(o.displayStatus) }}
                aria-hidden="true"
              />
              <Link
                href={`/${locale}/admin/orders/${o.orderId}`}
                className="font-mono font-semibold hover:underline"
                dir="ltr"
              >
                {o.orderNumber ?? o.orderId.slice(0, 8)}
              </Link>
              <span className="min-w-0 flex-1 truncate">{label(o.displayStatus)}</span>
              <OrderStageClock
                order={{
                  status: o.displayStatus,
                  displayStatus: o.displayStatus,
                  displayStatusSince: o.displayStatusSince,
                }}
              />
            </li>
          ))}
        </ul>
      )}

      <Link
        href={`/${locale}/admin/riders/${rider.riderId}`}
        className="block text-[11px] font-medium text-primary hover:underline"
      >
        {t("openRider")}
      </Link>
    </div>
  );
}
