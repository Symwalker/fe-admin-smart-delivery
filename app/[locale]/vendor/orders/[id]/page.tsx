"use client";

// app/[locale]/vendor/orders/[id]/page.tsx
// Vendor order detail: summary + live rider tracking map.
// Live map subscribes to watch:rider:<riderId> via useRiderTrack — same hook
// the admin order-detail page uses. Works for vendor too (endpoint is not
// admin-gated; socket watch:rider:<id> room is open to any authenticated user).

import { use, useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  History,
  MapPin,
  Phone,
  User,
  Package,
  Key,
  Ban,
  AlertCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Breadcrumbs } from "@/components/shared/breadcrumbs";
import { OrderRiderMapLoader } from "@/components/shared/order-rider-map-loader";
import { OrderChatPanel } from "@/components/shared/order-chat-panel";
import { OrderPinCard } from "@/components/shared/order-pin-card";
import { ReceiptCard } from "@/components/shared/receipt-card";
import { CancelOrderDialog } from "@/components/shared/cancel-order-dialog";
import { RaiseConflictDialog } from "@/components/shared/raise-conflict-dialog";
import { TripEventsTimeline } from "@/components/shared/trip-events-timeline";
import {
  OrderPaymentBadge,
  OrderStatusBadge,
  SettlementSourceTag,
  useRawStatusLabel,
} from "@/components/shared/order-badges";
import { orderDisplayStatus, orderPaymentLabel } from "@/lib/orders/order-display";
import { useTripEvents } from "@/hooks/use-foodgo";
import { useVendorOrderById, type VendorOrder } from "@/hooks/use-vendor";
import { formatTenantDateTime } from "@/lib/dates/tenant-time";
import { RiderAvatar } from "@/components/shared/rider-avatar";

// Cancellable up to (and including) arrival at the vendor; hidden once the rider
// starts the pickup (#VP4 — mirrors the Flutter vendor app's cancel gating).
const VENDOR_CANCELLABLE = [
  "pending_assignment",
  "assigned",
  "on_route_to_pickup",
  "arrived_at_vendor",
];

// ─── Status helpers ───────────────────────────────────────────────────────────
// Status + payment chips come from components/shared/order-badges.tsx (VB#7).

// ─── Detail row helper ────────────────────────────────────────────────────────

function DetailRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2.5 border-b border-border last:border-0">
      <span className="text-xs text-muted-foreground shrink-0 min-w-[120px]">{label}</span>
      <span className="text-sm font-medium text-foreground text-end">{value}</span>
    </div>
  );
}

// ─── PIN card helpers (vendor) ────────────────────────────────────────────────
// Three thin wrappers — one per PIN type — that feed the shared OrderPinCard.
// Accent colours match the admin page so users recognise the same card type
// regardless of which portal they view.

// Pickup PIN: vendor issued; rider quotes at pickup handoff.
function PickupPinCard({
  order,
  t,
}: {
  order: VendorOrder;
  t: ReturnType<typeof useTranslations>;
}) {
  const pin = order.activePickupPin;
  if (!pin || pin.pin === null) return null;

  return (
    <OrderPinCard
      pin={pin as typeof pin & { pin: string }}
      accent="#F15922"
      currency={order.currency}
      icon={Package}
      strings={{
        title: t("pickupPin.title"),
        label: t("pickupPin.label"),
        orders: t("pickupPin.orders"),
        total: t("pickupPin.total"),
        expires: t("pickupPin.expires"),
        copied: t("pickupPin.copied"),
        copyAriaLabel: t("pickupPin.copyAriaLabel"),
        prompt: t("pickupPin.prompt"),
      }}
    />
  );
}

// Settlement PIN: COD settlement code; informational for vendor.
function SettlementPinCard({
  order,
  t,
}: {
  order: VendorOrder;
  t: ReturnType<typeof useTranslations>;
}) {
  const pin = order.activeSettlementPin;
  if (!pin || pin.pin === null) return null;

  return (
    <OrderPinCard
      pin={pin as typeof pin & { pin: string }}
      accent="hsl(var(--primary))"
      currency={order.currency}
      icon={Key}
      strings={{
        title: t("settlementPin.title"),
        label: t("settlementPin.label"),
        orders: t("settlementPin.orders"),
        total: t("settlementPin.total"),
        expires: t("settlementPin.expires"),
        copied: t("settlementPin.copied"),
        copyAriaLabel: t("settlementPin.copyAriaLabel"),
        prompt: t("settlementPin.prompt"),
      }}
    />
  );
}

// Delivery PIN: customer gives to rider at doorstep; informational for vendor.
function DeliveryPinCard({
  order,
  t,
}: {
  order: VendorOrder;
  t: ReturnType<typeof useTranslations>;
}) {
  const pin = order.activeDeliveryPin;
  if (!pin || pin.pin === null) return null;

  return (
    <OrderPinCard
      pin={pin as typeof pin & { pin: string }}
      accent="#00897B"
      currency={order.currency}
      icon={MapPin}
      strings={{
        title: t("deliveryPin.title"),
        label: t("deliveryPin.label"),
        orders: t("deliveryPin.orders"),
        total: t("deliveryPin.total"),
        expires: t("deliveryPin.expires"),
        copied: t("deliveryPin.copied"),
        copyAriaLabel: t("deliveryPin.copyAriaLabel"),
        prompt: t("deliveryPin.prompt"),
      }}
    />
  );
}

// ─── Trip-events card ─────────────────────────────────────────────────────────
// The vendor portal had NO timeline: status chips, a map and three timestamps.
// So a vendor could see an order marked "Completed" with no way to see HOW it
// got there — who settled it, when, and whether the money leg actually closed.
// This is the same TripEventsTimeline the admin order detail renders, reading
// the same `admin.orderDetail.tripEvents` catalog: one component, one
// vocabulary, four surfaces. Forking a vendor copy is exactly how the surfaces
// drift apart.
//
// Backend authz already covers it — GET /order/:id/trip-events grants a vendor
// actor access to their own order.

function VendorTripEventsCard({ order }: { order: VendorOrder }) {
  const tTripEvents = useTranslations("admin.orderDetail.tripEvents");
  const { data, isLoading, isError } = useTripEvents(order.id);
  const statusLabel = useRawStatusLabel();

  return (
    <Card className="gap-0 py-0">
      <CardHeader className="px-5 py-4 border-b border-border">
        <CardTitle className="text-sm font-semibold flex items-center gap-2">
          <History className="h-4 w-4 text-primary" />
          {tTripEvents("title")}
        </CardTitle>
      </CardHeader>
      <CardContent className="p-5">
        <TripEventsTimeline
          events={data?.events ?? []}
          isLoading={isLoading}
          isError={isError}
          statusLabel={statusLabel}
          // The order's own displayStatus. The header and the feed's newest row
          // are supposed to agree — the missing completion event is precisely
          // what made them disagree.
          currentStatus={String(orderDisplayStatus(order))}
          // Read from the SAME row as currentStatus so the header's label and
          // its "since" can never come from two different polls.
          currentStatusSince={order.displayStatusSince}
        />
      </CardContent>
    </Card>
  );
}

// ─── Loading skeleton ─────────────────────────────────────────────────────────

function OrderDetailSkeleton() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-8 w-64" />
      <Skeleton className="h-48 w-full" />
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Skeleton className="h-64 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function VendorOrderDetailPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = use(params);
  const t = useTranslations("vendor.orderDetail");
  const tCommon = useTranslations("vendor.orders");
  const tActions = useTranslations("admin.orderDetail.actions");
  const router = useRouter();
  const searchParams = useSearchParams();
  const fromSettlement = searchParams.get("from") === "settlement";

  const { data: order, isLoading, isError, refetch } = useVendorOrderById(id);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [conflictOpen, setConflictOpen] = useState(false);
  const canCancel = !!order && VENDOR_CANCELLABLE.includes(order.status);

  const breadcrumbItems = fromSettlement
    ? [
        {
          title: t("breadcrumb.fromSettlement"),
          link: `/${locale}/vendor/settlements`,
        },
        { title: t("breadcrumb.detail"), link: `/${locale}/vendor/orders/${id}` },
      ]
    : [
        { title: tCommon("title"), link: `/${locale}/vendor/orders` },
        { title: t("breadcrumb.detail"), link: `/${locale}/vendor/orders/${id}` },
      ];

  // The live map tracks the assigned rider; uses watch:rider:<riderId> socket channel
  const riderId = order?.riderId ?? undefined;

  // Check if the order is in an active state worth showing the map for
  const isActiveOrder =
    order &&
    [
      "assigned",
      "on_route_to_pickup",
      "arrived_at_vendor",
      "order_picked_up",
      "on_the_way",
      "arrived_at_customer",
    ].includes(order.status);

  return (
    <div className="space-y-5">
      {/* Breadcrumb + back */}
      <div className="flex items-center gap-3">
        <Button
          variant="ghost"
          size="icon"
          onClick={() => router.back()}
          className="h-8 w-8 shrink-0"
          aria-label={t("back")}
        >
          <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
        </Button>
        <Breadcrumbs items={breadcrumbItems} />
        <div className="ms-auto flex items-center gap-2">
          {order && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setConflictOpen(true)}
              className="rounded-[var(--radius-pill)] text-xs h-8 gap-1.5 border-amber-500/30 text-amber-600 dark:text-amber-400 hover:bg-amber-500/10"
            >
              <AlertCircle className="h-3.5 w-3.5" />
              {t("reportProblem")}
            </Button>
          )}
          {canCancel && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setCancelOpen(true)}
              className="rounded-[var(--radius-pill)] text-xs h-8 gap-1.5 text-destructive border-destructive/30 hover:bg-destructive/10 hover:text-destructive"
            >
              <Ban className="h-3.5 w-3.5" />
              {tActions("cancel")}
            </Button>
          )}
        </div>
      </div>

      {/* Cancel dialog (#VP4) — vendor may cancel their own order up to arrival. */}
      {order && (
        <CancelOrderDialog
          orderId={order.id}
          orderNumber={order.orderNumber}
          open={cancelOpen}
          onOpenChange={setCancelOpen}
          onCancelled={() => refetch()}
        />
      )}

      {/* Raise dispute / conflict dialog */}
      {order && (
        <RaiseConflictDialog
          orderId={order.id}
          orderNumber={order.orderNumber}
          open={conflictOpen}
          onOpenChange={setConflictOpen}
          onSubmitted={() => refetch()}
        />
      )}

      {/* Loading */}
      {isLoading && <OrderDetailSkeleton />}

      {/* Error */}
      {isError && (
        <div className="flex flex-col items-center justify-center gap-3 py-20 text-destructive">
          <Package className="h-8 w-8 opacity-50" />
          <p className="text-sm">{t("loadError")}</p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => router.push(`/${locale}/vendor/orders`)}
          >
            {t("backToOrders")}
          </Button>
        </div>
      )}

      {order && (
        <>
          {/* Order summary header */}
          <div className="bg-card rounded-[var(--radius)] border border-border p-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-[10px] uppercase tracking-wide text-muted-foreground font-medium mb-0.5">
                  {t("summary.orderNumber")}
                </p>
                <p className="text-xl font-bold font-mono text-foreground">{order.orderNumber}</p>
                {order.vendorOrderNo && (
                  <p className="text-xs text-foreground mt-1">
                    <span className="text-muted-foreground">{t("summary.vendorOrderNo")}: </span>
                    <span className="font-medium font-mono">{order.vendorOrderNo}</span>
                  </p>
                )}
                <p className="text-xs text-muted-foreground mt-1">
                  {formatTenantDateTime(order.createdAt)}
                </p>
              </div>
              <div className="flex flex-col items-end gap-2">
                <div className="flex flex-wrap items-center justify-end gap-1.5">
                  <OrderStatusBadge order={order} className="px-3 py-1" />
                  {/* VB#4 — the vendor sees the same settlement-source tag as admin. */}
                  <SettlementSourceTag order={order} />
                </div>
                <p className="text-2xl font-bold text-foreground tabular-nums">
                  {order.currency} {Number(order.orderTotal).toLocaleString()}
                </p>
                {/* VB#7 — driven by `paymentLabel`, never by the pickup subflow. */}
                <OrderPaymentBadge order={order} />
              </div>
            </div>
          </div>

          {/* Active PIN cards — grouped above the main content grid */}
          {/* Pickup PIN: vendor-issued; rider quotes at handoff */}
          {order.activePickupPin && <PickupPinCard order={order} t={t} />}
          {/* Settlement PIN: COD settlement code; informational for vendor */}
          {order.activeSettlementPin && <SettlementPinCard order={order} t={t} />}
          {/* Delivery PIN: customer gives to rider at doorstep; informational */}
          {order.activeDeliveryPin && <DeliveryPinCard order={order} t={t} />}

          {/* Main content grid */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Left: order info cards */}
            <div className="space-y-4">
              {/* Order Chat */}
              <OrderChatPanel orderId={order.id} />

              {/* Delivery details */}
              <Card className="gap-0 py-0">
                <CardHeader className="px-5 py-4 border-b border-border">
                  <CardTitle className="text-sm font-semibold flex items-center gap-2">
                    <MapPin className="h-4 w-4 text-primary" />
                    {t("sections.delivery")}
                  </CardTitle>
                </CardHeader>
                <CardContent className="px-5 py-1">
                  <DetailRow label={t("fields.customerName")} value={order.customerName} />
                  <DetailRow
                    label={t("fields.customerPhone")}
                    value={
                      <span className="flex items-center gap-1.5">
                        <Phone className="h-3 w-3 text-muted-foreground" />
                        {order.customerPhone}
                      </span>
                    }
                  />
                  <DetailRow label={t("fields.customerAddress")} value={order.customerAddress} />
                  {order.pickupName && (
                    <DetailRow label={t("fields.pickupName")} value={order.pickupName} />
                  )}
                  {order.pickupAddress && (
                    <DetailRow label={t("fields.pickupAddress")} value={order.pickupAddress} />
                  )}
                </CardContent>
              </Card>

              {/* Financial details */}
              <Card className="gap-0 py-0">
                <CardHeader className="px-5 py-4 border-b border-border">
                  <CardTitle className="text-sm font-semibold flex items-center gap-2">
                    <Package className="h-4 w-4 text-primary" />
                    {t("sections.financials")}
                  </CardTitle>
                </CardHeader>
                <CardContent className="px-5 py-1">
                  <DetailRow
                    label={t("fields.orderTotal")}
                    value={`${order.currency} ${Number(order.orderTotal).toLocaleString()}`}
                  />
                  <DetailRow
                    label={t("fields.deliveryCharge")}
                    value={`${order.currency} ${Number(order.deliveryCharge).toLocaleString()}`}
                  />
                  <DetailRow
                    label={t("fields.payableToVendor")}
                    value={`${order.currency} ${Number(order.payableToVendor).toLocaleString()}`}
                  />
                  {/* VB#7 — was a raw uppercase `paymentType`, which both skipped
                      i18n and disagreed with the chip in the header above. */}
                  <DetailRow
                    label={t("fields.paymentType")}
                    value={<OrderPaymentBadge order={order} />}
                  />
                  {orderPaymentLabel(order) === "cod" && (
                    <DetailRow
                      label={t("fields.codNote")}
                      value={
                        <span className="text-xs text-warning font-medium">{t("codPending")}</span>
                      }
                    />
                  )}
                </CardContent>
              </Card>

              {/* WS4b — the invoice this vendor scanned at order create, on the
                  SAME shared card the admin sees (zoom viewer included). */}
              <ReceiptCard receiptUrl={order.receiptUrl} />

              {/* Rider info (when assigned) */}
              {order.riderId && (
                <Card className="gap-0 py-0">
                  <CardHeader className="px-5 py-4 border-b border-border">
                    <CardTitle className="text-sm font-semibold flex items-center gap-2">
                      <User className="h-4 w-4 text-primary" />
                      {t("sections.rider")}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="px-5 py-1">
                    {/* Who is coming — the rider's photo above the name/contact rows. */}
                    {order.rider && (
                      <div className="flex items-center gap-3 py-3 border-b border-border/60">
                        <RiderAvatar
                          name={order.rider.name}
                          photoUrl={order.rider.photoUrl}
                          className="size-12"
                          fallbackClassName="text-sm"
                        />
                        <p className="text-sm font-semibold truncate">{order.rider.name}</p>
                      </div>
                    )}
                    {/* Rider name + contact (#VP5 — previously only the ID showed) */}
                    {order.rider?.name && (
                      <DetailRow label={t("fields.riderName")} value={order.rider.name} />
                    )}
                    {order.rider?.phone && (
                      <DetailRow
                        label={t("fields.riderPhone")}
                        value={<span dir="ltr">{order.rider.phone}</span>}
                      />
                    )}
                    <DetailRow label={t("fields.riderId")} value={order.riderId} />
                    <DetailRow
                      label={t("fields.riderStatus")}
                      value={<OrderStatusBadge order={order} />}
                    />
                  </CardContent>
                </Card>
              )}
            </div>

            {/* Right: live tracking map */}
            <div className="space-y-2">
              <p className="text-xs font-medium text-muted-foreground">
                {isActiveOrder ? t("map.liveTracking") : t("map.staticView")}
              </p>
              <OrderRiderMapLoader
                height={480}
                riderId={riderId}
                noRiderLabel={t("map.noRider")}
                liveLabel={t("map.live")}
                connectingLabel={t("map.connecting")}
              />
              {!riderId && (
                <p className="text-xs text-muted-foreground text-center mt-1">
                  {t("map.assignedWhenRider")}
                </p>
              )}
            </div>
          </div>

          <Separator />

          {/* Trip events — the vendor's view of how the order actually ran,
              ending on the completion line that closes the money leg. */}
          <VendorTripEventsCard order={order} />

          {/* Timestamps */}
          <div className="bg-card rounded-[var(--radius)] border border-border px-5 py-3">
            <p className="text-[10px] uppercase tracking-wide text-muted-foreground font-medium mb-2">
              {t("timestamps.title")}
            </p>
            {/* Listed in LIFECYCLE order, not schema order, so the vendor reads
                the trip top-to-bottom. The two arrival/pickup rows are the
                admin-side half of "show the vendor when the rider arrived and
                picked up"; each is conditional because a milestone that hasn't
                happened has no time to show. `arrivedAtVendor` is labelled "at
                Restaurant" on purpose — the lifecycle has a separate
                arrived-at-CUSTOMER stamp and a bare "Arrived" reads as either. */}
            <div className="flex flex-wrap gap-x-8 gap-y-1">
              <p className="text-xs text-muted-foreground">
                <span className="font-medium text-foreground">{t("timestamps.created")}: </span>
                {formatTenantDateTime(order.createdAt)}
              </p>
              {order.arrivedAtVendorAt && (
                <p className="text-xs text-muted-foreground">
                  <span className="font-medium text-foreground">
                    {t("timestamps.arrivedAtVendor")}:{" "}
                  </span>
                  {formatTenantDateTime(order.arrivedAtVendorAt)}
                </p>
              )}
              {order.pickedUpAt && (
                <p className="text-xs text-muted-foreground">
                  <span className="font-medium text-foreground">{t("timestamps.pickedUp")}: </span>
                  {formatTenantDateTime(order.pickedUpAt)}
                </p>
              )}
              {order.deliveredAt && (
                <p className="text-xs text-muted-foreground">
                  <span className="font-medium text-foreground">{t("timestamps.delivered")}: </span>
                  {formatTenantDateTime(order.deliveredAt)}
                </p>
              )}
              <p className="text-xs text-muted-foreground">
                <span className="font-medium text-foreground">{t("timestamps.updated")}: </span>
                {formatTenantDateTime(order.updatedAt)}
              </p>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
