"use client";

// app/[locale]/track/[token]/page.tsx
// Public customer tracking page — no auth required.
// Shows: order status, pickup + dropoff pins on a map, live rider position,
// and the delivery PIN (5-digit code customer reads to the rider at the door).
// Polls the tracking endpoint every 30s via usePublicTracking.

import { use } from "react";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { MapPin, Package, Bike, Clock, Copy, Key } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/tailwindUtils/utils";
import { resolveMediaUrl } from "@/validations/field-contracts";
import { usePublicTracking } from "@/hooks/use-foodgo";
import type { TrackingPayload } from "@/hooks/use-foodgo";

// ─── Dynamic map import (MapLibre reads `window`) ─────────────────────────────

const TrackingMap = dynamic(
  () => import("./tracking-map").then((m) => ({ default: m.TrackingMap })),
  {
    ssr: false,
    loading: () => <Skeleton className="w-full h-64 rounded-[var(--radius)]" />,
  }
);

// ─── Status badge colour ──────────────────────────────────────────────────────

function trackingStatusColor(status: string): string {
  switch (status) {
    case "delivered":
    case "cod_settled":
    case "resolved":
      return "bg-[#00AA2F]/10 text-[#00AA2F] border-[#00AA2F]/20";
    case "on_the_way":
    case "arrived_at_customer":
    case "order_picked_up":
      return "bg-[#F15922]/10 text-[#F15922] border-[#F15922]/20";
    case "failed_delivery":
    case "returned":
    case "conflicted":
      return "bg-[#CF2121]/10 text-[#CF2121] border-[#CF2121]/20";
    default:
      return "bg-info/10 text-info border-info/20";
  }
}

// ─── Delivery PIN card ────────────────────────────────────────────────────────

function DeliveryPinCard({
  pin,
  expiresAt,
  t,
}: {
  pin: string;
  expiresAt: string;
  t: ReturnType<typeof useTranslations>;
}) {
  const expiresDate = new Date(expiresAt);
  const minutesLeft = Math.max(0, Math.round((expiresDate.getTime() - Date.now()) / 60_000));

  function handleCopy() {
    void navigator.clipboard.writeText(pin);
    toast.success(t("pin.copied"));
  }

  return (
    <Card className="border-2 border-primary/30 bg-primary/5">
      <CardHeader className="px-5 py-4 border-b border-primary/20">
        <CardTitle className="text-sm font-semibold flex items-center gap-2 text-primary">
          <Key className="h-4 w-4 shrink-0" />
          {t("pin.title")}
        </CardTitle>
      </CardHeader>
      <CardContent className="p-5 space-y-4">
        {/* PIN display */}
        <div className="flex items-center justify-between gap-4">
          <p
            className="text-5xl font-mono font-bold tracking-[0.35em] text-foreground ltr:text-left rtl:text-right"
            dir="ltr"
          >
            {pin}
          </p>
          <Button
            variant="outline"
            size="icon"
            onClick={handleCopy}
            className="h-11 w-11 rounded-full border-primary/30 hover:bg-primary/10 hover:border-primary shrink-0"
            aria-label={t("pin.copyAriaLabel")}
          >
            <Copy className="h-5 w-5 text-primary" />
          </Button>
        </div>

        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Clock className="h-3.5 w-3.5 shrink-0 text-warning" />
          <span>{t("pin.expiresIn", { minutes: minutesLeft })}</span>
        </div>

        <p className="text-sm text-primary font-medium bg-primary/10 border border-primary/20 rounded-[var(--radius)] p-3 leading-relaxed">
          {t("pin.instruction")}
        </p>
      </CardContent>
    </Card>
  );
}

// ─── Status label helper ──────────────────────────────────────────────────────

function statusLabel(status: string, t: ReturnType<typeof useTranslations>): string {
  const map: Record<string, string> = {
    pending_assignment: t("status.pending_assignment"),
    assigned: t("status.assigned"),
    on_route_to_pickup: t("status.on_route_to_pickup"),
    arrived_at_vendor: t("status.arrived_at_vendor"),
    order_picked_up: t("status.order_picked_up"),
    on_the_way: t("status.on_the_way"),
    arrived_at_customer: t("status.arrived_at_customer"),
    delivered: t("status.delivered"),
    cod_settled: t("status.cod_settled"),
    failed_delivery: t("status.failed_delivery"),
    conflicted: t("status.conflicted"),
    returned: t("status.returned"),
    resolved: t("status.resolved"),
  };
  return map[status] ?? status.replace(/_/g, " ");
}

// ─── Order info card ──────────────────────────────────────────────────────────

function OrderInfoCard({
  data,
  t,
}: {
  data: TrackingPayload;
  t: ReturnType<typeof useTranslations>;
}) {
  return (
    <Card className="gap-0 py-0">
      <CardContent className="p-5 space-y-4">
        {/* Order number + status */}
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <p className="text-[10px] uppercase tracking-wide text-muted-foreground font-medium mb-0.5">
              {t("order.label")}
            </p>
            <p className="text-lg font-mono font-bold text-foreground">{data.order.order_number}</p>
          </div>
          <Badge
            className={cn(
              "text-[10px] px-3 py-1 rounded-full border font-medium shrink-0",
              trackingStatusColor(data.order.status)
            )}
          >
            {statusLabel(data.order.status, t)}
          </Badge>
        </div>

        {/* Pickup */}
        {data.pickup?.label && (
          <div className="flex items-start gap-2.5">
            <div className="mt-0.5 w-6 h-6 rounded-full bg-[#F15922] flex items-center justify-center shrink-0">
              <MapPin className="h-3.5 w-3.5 text-white" />
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-wide text-muted-foreground font-medium">
                {t("order.pickup")}
              </p>
              <p className="text-sm text-foreground">{data.pickup.label}</p>
            </div>
          </div>
        )}

        {/* Dropoff */}
        {data.dropoff?.label && (
          <div className="flex items-start gap-2.5">
            <div className="mt-0.5 w-6 h-6 rounded-full bg-sky-500 flex items-center justify-center shrink-0">
              <Package className="h-3.5 w-3.5 text-white" />
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-wide text-muted-foreground font-medium">
                {t("order.dropoff")}
              </p>
              <p className="text-sm text-foreground">{data.dropoff.label}</p>
            </div>
          </div>
        )}

        {/* Rider */}
        {data.rider && (
          <div className="flex items-center gap-2.5 pt-1 border-t border-border">
            <div className="w-6 h-6 rounded-full bg-[#F15922]/10 flex items-center justify-center shrink-0">
              <Bike className="h-3.5 w-3.5 text-[#F15922]" />
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-wide text-muted-foreground font-medium">
                {t("order.rider")}
              </p>
              <p className="text-sm font-medium text-foreground">{data.rider.name}</p>
              {data.rider.vehicle_type && (
                <p className="text-xs text-muted-foreground">{data.rider.vehicle_type}</p>
              )}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function PublicTrackingPage({
  params,
}: {
  params: Promise<{ locale: string; token: string }>;
}) {
  const { token } = use(params);
  const t = useTranslations("tracking");

  const { data, isLoading, isError, error } = usePublicTracking(token);

  // Error states
  if (isError) {
    const isGone = (error as Error & { status?: number })?.status === 410;
    const isNotFound = (error as Error & { status?: number })?.status === 404;

    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <div className="max-w-sm w-full text-center space-y-4">
          <div className="w-16 h-16 rounded-full bg-destructive/10 flex items-center justify-center mx-auto">
            <Package className="h-8 w-8 text-destructive" />
          </div>
          <h1 className="text-lg font-bold text-foreground">
            {isGone ? t("expired.title") : isNotFound ? t("notFound.title") : t("error.title")}
          </h1>
          <p className="text-sm text-muted-foreground">
            {isGone
              ? t("expired.message")
              : isNotFound
                ? t("notFound.message")
                : t("error.message")}
          </p>
        </div>
      </div>
    );
  }

  // Loading skeleton
  if (isLoading || !data) {
    return (
      <div className="min-h-screen bg-background p-4 space-y-4 max-w-lg mx-auto pt-8">
        <Skeleton className="h-8 w-48 mx-auto" />
        <Skeleton className="h-64 w-full rounded-[var(--radius)]" />
        <Skeleton className="h-40 w-full rounded-[var(--radius)]" />
        <Skeleton className="h-32 w-full rounded-[var(--radius)]" />
      </div>
    );
  }

  // Vendor branding: use vendor logo if present, else generic header
  const vendorName = data.vendor?.name ?? t("defaultBrand");

  const pickup =
    data.pickup?.lat != null && data.pickup?.lng != null
      ? { lat: data.pickup.lat, lng: data.pickup.lng, label: data.pickup.label }
      : null;

  const dropoff =
    data.dropoff?.lat != null && data.dropoff?.lng != null
      ? { lat: data.dropoff.lat, lng: data.dropoff.lng, label: data.dropoff.label }
      : null;

  const riderPosition = data.rider_position;

  return (
    <div className="min-h-screen bg-background">
      {/* Vendor header */}
      <div className="bg-primary text-primary-foreground px-4 py-5 text-center space-y-1">
        {data.vendor?.logo_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={resolveMediaUrl(data.vendor.logo_url) ?? undefined}
            alt={vendorName}
            className="h-10 mx-auto object-contain"
          />
        ) : (
          <p className="text-lg font-bold">{vendorName}</p>
        )}
        <p className="text-xs text-primary-foreground/70">{t("headerSub")}</p>
      </div>

      {/* Content */}
      <div className="max-w-lg mx-auto p-4 space-y-4 pb-8">
        {/* DELIVERY PIN — most prominent when present */}
        {data.delivery_pin && (
          <DeliveryPinCard
            pin={data.delivery_pin.pin}
            expiresAt={data.delivery_pin.expiresAt}
            t={t}
          />
        )}

        {/* Map */}
        {(pickup ?? dropoff ?? riderPosition) && (
          <Card className="gap-0 py-0 overflow-hidden">
            <TrackingMap
              pickup={pickup}
              dropoff={dropoff}
              riderPosition={riderPosition}
              height={280}
            />
          </Card>
        )}

        {/* Order info */}
        <OrderInfoCard data={data} t={t} />

        {/* Support phone */}
        {data.vendor?.support_phone && (
          <p className="text-xs text-center text-muted-foreground">
            {t("support")}{" "}
            <a
              href={`tel:${data.vendor.support_phone}`}
              className="font-semibold text-primary underline underline-offset-2"
              dir="ltr"
            >
              {data.vendor.support_phone}
            </a>
          </p>
        )}
      </div>
    </div>
  );
}
