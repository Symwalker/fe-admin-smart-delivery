"use client";

import { use, useState } from "react";
import Link from "next/link";
import { useTranslations, useLocale } from "next-intl";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  Phone,
  MessageSquare,
  Star,
  Camera,
  Layers,
  ChevronRight,
  Key,
  Package,
  MapPin,
  ShieldAlert,
  Ban,
  RefreshCw,
  AlertTriangle,
} from "lucide-react";
import { RevealPinDialog } from "@/components/settlement/reveal-pin-dialog";
import { OrderRiderMapLoader } from "@/components/shared/order-rider-map-loader";
import { OrderChatPanel } from "@/components/shared/order-chat-panel";
import { OrderPinCard } from "@/components/shared/order-pin-card";
import { TripEventsTimeline } from "@/components/shared/trip-events-timeline";
import { ZoomableImage } from "@/components/shared/image-lightbox";
import { ReceiptCard } from "@/components/shared/receipt-card";
import { CancelOrderDialog } from "@/components/shared/cancel-order-dialog";
import { ReassignOrderDialog } from "@/components/shared/reassign-order-dialog";
import { AssignErrorDialog } from "@/components/shared/assign-error-dialog";
import { SearchCombobox } from "@/components/shared/search-combobox";
import { DeliveryAreaPicker } from "./components/delivery-area-picker";
import { isAwaitingArea } from "@/lib/orders/awaiting-area";
import { fallbackPriceSource, pricedAreaOf } from "@/lib/orders/price-source";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { RiderAvatar } from "@/components/shared/rider-avatar";
import { Breadcrumbs } from "@/components/shared/breadcrumbs";
import {
  OrderPaymentBadge,
  OrderStatusBadge,
  SettlementSourceTag,
  useRawStatusLabel,
} from "@/components/shared/order-badges";
import { orderDisplayStatus } from "@/lib/orders/order-display";
import { formatMoneyWithCurrency, isolateLtr } from "@/lib/money/money";
import { riderWalletNegativeFromError } from "@/lib/axios/server-error";
import { useCurrentLocale } from "@/hooks/use-current-locale";
import { cn } from "@/lib/tailwindUtils/utils";
import {
  useOrderById,
  useRidersList,
  useAssignRider,
  useNearbyRiders,
  useTripEvents,
  useZonesList,
  type Order,
  type AdminRider,
  type NearbyRider,
} from "@/hooks/use-foodgo";

// ─── Status helpers ──────────────────────────────────────────────────────────
//
// Which variant renders is decided on the DISPLAY status (VB#8). The old sets
// enumerated raw statuses and simply omitted `cancelled`, so a cancelled order
// matched neither branch and rendered no trip timeline at all — leaving the last
// thing the operator saw ("On the Way") on screen.

// An order whose rider is standing at the vendor or at the customer is still IN
// FLIGHT — it belongs in the active branch. Omitting the two arrival values here
// would match neither set, and the render block below would draw the summary
// card alone: no rider panel, no live map, no trip timeline. Same failure shape
// as the pre-VB#8 cancelled-order hole described above.
const ACTIVE_DISPLAY_STATUSES = new Set([
  "assigned",
  "arrived_at_vendor",
  "on_the_way",
  "arrived_at_customer",
]);

const COMPLETED_DISPLAY_STATUSES = new Set([
  "delivered",
  "completed",
  "settled",
  "cancelled",
  "returned",
  "failed",
  "conflicted",
  "resolved",
]);

// The base Order list type doesn't declare lat/lng, but the detail row carries
// them. These helpers read them type-safely for the order-scoped map pins.
type OrderGeo = Order & {
  pickupLat?: number | null;
  pickupLng?: number | null;
  customerLat?: number | null;
  customerLng?: number | null;
};
function pickupOf(order: Order): { lat: number; lng: number; label?: string } | null {
  const g = order as OrderGeo;
  return g.pickupLat != null && g.pickupLng != null
    ? { lat: g.pickupLat, lng: g.pickupLng, label: order.pickupName ?? undefined }
    : null;
}
function customerOf(order: Order): { lat: number; lng: number; label?: string } | null {
  const g = order as OrderGeo;
  return g.customerLat != null && g.customerLng != null
    ? { lat: g.customerLat, lng: g.customerLng, label: order.customerName }
    : null;
}

// Status labels + chips now come from components/shared/order-badges.tsx (VB#7).
// This file previously owned the richest of the twelve private colour tables in
// the repo, plus TWO separate label resolvers (one of them re-declared inside
// BatchStopsCard) — all keyed on the raw status.

// ─── Sub-components ──────────────────────────────────────────────────────────

function ContactCard({
  title,
  name,
  phone,
  initials,
  photoUrl,
}: {
  title: string;
  name: string;
  phone?: string;
  initials: string;
  /** Rider card only — the resolved rider photo; initials show until/unless it loads. */
  photoUrl?: string | null;
}) {
  return (
    <div className="flex items-center gap-3 p-4 bg-muted/20 rounded-[var(--radius)] border border-border">
      <Avatar className="size-10 shrink-0">
        {photoUrl ? <AvatarImage src={photoUrl} alt={name} className="object-cover" /> : null}
        <AvatarFallback className="bg-primary/10 text-primary font-semibold text-sm">
          {initials}
        </AvatarFallback>
      </Avatar>
      <div className="flex-1 min-w-0">
        <p className="text-[10px] uppercase tracking-wide text-muted-foreground font-medium">
          {title}
        </p>
        <p className="text-sm font-semibold text-foreground truncate">{name}</p>
        {phone && <p className="text-xs text-muted-foreground">{phone}</p>}
      </div>
      <div className="flex items-center gap-1 shrink-0">
        <Button variant="outline" size="icon" className="h-8 w-8 rounded-full border-border">
          <Phone className="h-3.5 w-3.5" />
        </Button>
        <Button variant="outline" size="icon" className="h-8 w-8 rounded-full border-border">
          <MessageSquare className="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>
  );
}

// Multi-pick batch card — when an order belongs to a batch (PRD §8), lists the
// sibling stops with sequence, vendor, customer/area, status, and a link to
// each. Renders nothing for single orders. Read-only (batch creation = the
// supervisor flow, out of scope here).
function BatchStopsCard({ order, t }: { order: Order; t: ReturnType<typeof useTranslations> }) {
  const locale = useLocale();
  const batch = order.batch;
  if (!batch || batch.orderCount < 2) return null;

  const subtitle =
    batch.case === "multi_vendor"
      ? t("batch.caseMultiVendor", { vendors: batch.vendorCount, count: batch.orderCount })
      : t("batch.caseSingleVendor", { count: batch.orderCount });

  return (
    <Card className="gap-0 py-0">
      <CardHeader className="px-5 py-4 border-b border-border">
        <CardTitle className="text-sm font-semibold flex items-center gap-2">
          <Layers className="h-4 w-4 text-primary" />
          {t("batch.title")}
          <span className="text-xs font-normal text-muted-foreground ms-auto">{subtitle}</span>
        </CardTitle>
      </CardHeader>
      <CardContent className="p-3 space-y-2">
        {batch.siblings.map((s) => {
          const row = (
            <div
              className={cn(
                "flex items-center gap-3 p-3 rounded-[var(--radius)] border",
                s.isCurrent ? "border-primary/40 bg-primary/5" : "border-border bg-muted/10"
              )}
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary text-xs font-bold">
                {String(s.sequence).padStart(2, "0")}
              </span>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-foreground truncate">
                  {s.vendorName ?? s.orderNumber}
                </p>
                <p className="text-xs text-muted-foreground truncate">
                  {[s.customerName, s.customerArea].filter(Boolean).join(" · ")}
                </p>
              </div>
              {/* Siblings carry only the raw status, so the badge maps it itself. */}
              <OrderStatusBadge order={{ status: s.status }} className="shrink-0" />
              {s.isCurrent ? (
                <span className="text-[10px] text-primary font-semibold shrink-0">
                  {t("batch.thisOrder")}
                </span>
              ) : (
                <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0 rtl:rotate-180" />
              )}
            </div>
          );
          return s.isCurrent ? (
            <div key={s.id}>{row}</div>
          ) : (
            <Link key={s.id} href={`/${locale}/admin/orders/${s.id}`} className="block">
              {row}
            </Link>
          );
        })}
        {batch.case === "multi_vendor" && (
          <div className="pt-2 mt-1 border-t border-border">
            <p className="text-[10px] uppercase tracking-wide text-muted-foreground font-medium mb-1">
              {t("batch.codByVendor")}
            </p>
            {batch.codByVendor.map((v) => (
              <div key={v.vendorId} className="flex justify-between text-xs py-0.5">
                <span className="text-muted-foreground truncate">{v.vendorName ?? v.vendorId}</span>
                <span className="font-semibold text-foreground">
                  {v.currency} {v.codTotal.toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ReceiptCard moved to components/shared/receipt-card.tsx (WS4b) so the vendor
// portal order detail renders the SAME card. Still mounted on all three
// variants here; it self-hides when there is no URL.

// Proof-of-delivery / return card — shows the on-spot photo + received-by +
// rating + comment (delivery) or reason + note (return), all stored on the
// order's JSONB metadata by the rider app. Renders nothing without proof data.
function ProofCard({ order, t }: { order: Order; t: ReturnType<typeof useTranslations> }) {
  // Falls back to the "photo unavailable" message if the image URL 404s / fails
  // to load (dead link, expired storage, etc.) instead of a broken-image icon.
  const m = order.metadata;
  const isReturn = order.status === "returned";
  const hasData =
    !!m && (m.proofPhotoUrl || m.receivedBy || m.rating != null || m.comment || m.returnReason);
  if (!hasData) return null;

  return (
    <Card className="gap-0 py-0">
      <CardHeader className="px-5 py-4 border-b border-border">
        <CardTitle className="text-sm font-semibold flex items-center gap-2">
          <Camera className="h-4 w-4 text-primary" />
          {isReturn ? t("proof.titleReturn") : t("proof.titleDelivery")}
        </CardTitle>
      </CardHeader>
      <CardContent className="p-4 space-y-3">
        {/* Photo */}
        {m?.proofPhotoUrl ? (
          <ZoomableImage
            src={m.proofPhotoUrl}
            alt={t("proof.photoAlt")}
            className="max-h-64 object-cover"
            fallbackClassName="h-32"
            unavailableLabel={t("proof.photoUnavailable")}
          />
        ) : null}

        {/* Received by */}
        {m?.receivedBy && (
          <div className="flex justify-between gap-3">
            <span className="text-xs text-muted-foreground">{t("proof.receivedBy")}</span>
            <span className="text-sm font-medium text-foreground text-end">{m.receivedBy}</span>
          </div>
        )}

        {/* Rating */}
        {m?.rating != null && (
          <div className="flex justify-between gap-3 items-center">
            <span className="text-xs text-muted-foreground">{t("proof.rating")}</span>
            <span className="flex items-center gap-0.5">
              {[1, 2, 3, 4, 5].map((s) => (
                <Star
                  key={s}
                  className={cn(
                    "h-3.5 w-3.5",
                    s <= (m.rating ?? 0) ? "fill-primary text-primary" : "text-muted-foreground/40"
                  )}
                />
              ))}
            </span>
          </div>
        )}

        {/* Return reason */}
        {isReturn && m?.returnReason && (
          <div className="flex justify-between gap-3">
            <span className="text-xs text-muted-foreground">{t("proof.returnReason")}</span>
            <span className="text-sm font-medium text-foreground text-end">{m.returnReason}</span>
          </div>
        )}

        {/* Comment / note */}
        {(m?.comment || m?.returnNote) && (
          <div className="space-y-1">
            <span className="text-xs text-muted-foreground">{t("proof.comment")}</span>
            <p className="text-sm text-foreground bg-muted/20 rounded-[var(--radius)] border border-border p-3">
              {m?.comment || m?.returnNote}
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ─── PIN card helpers ─────────────────────────────────────────────────────────
// Three thin wrappers — one per PIN type — that feed the shared OrderPinCard.
// Accent colours: settlement = brand primary (CSS var), pickup = FoodGo orange,
// delivery = teal-ish green (#00897B) so the three are instantly distinguishable.

// Settlement PIN: admin reads aloud / relays to rider.
// When pinMasked is true, shows masked dots + Reveal PIN button instead of the raw PIN.
function SettlementPinCard({
  order,
  t,
  locale,
}: {
  order: Order;
  t: ReturnType<typeof useTranslations>;
  locale: string;
}) {
  // Hooks must be called unconditionally — place them before any early return.
  const [revealDialogOpen, setRevealDialogOpen] = useState(false);
  const [revealedPin, setRevealedPin] = useState<string | null>(null);
  const tReveal = useTranslations("admin.orderDetail.settlementPin");

  const pinData = order.activeSettlementPin;
  if (!pinData) return null;

  const isMasked = pinData.pinMasked === true && revealedPin === null;

  // When masked, synthesize a temporary pin object for display
  const displayPin = revealedPin
    ? { ...pinData, pin: revealedPin }
    : isMasked
      ? null // masked — render custom UI below
      : pinData;

  if (isMasked) {
    // Masked variant: show dots + reveal button
    const accent = "hsl(var(--primary))";
    const borderStyle = { borderColor: `color-mix(in srgb, ${accent} 30%, transparent)` };
    const bgStyle = { backgroundColor: `color-mix(in srgb, ${accent} 5%, transparent)` };
    const headerBorderStyle = { borderColor: `color-mix(in srgb, ${accent} 20%, transparent)` };

    return (
      <>
        <div
          className="rounded-[var(--radius)] border-2 p-0 overflow-hidden"
          style={{ ...borderStyle, ...bgStyle }}
        >
          <div className="px-5 py-4 border-b" style={headerBorderStyle}>
            <p className="text-sm font-semibold flex items-center gap-2" style={{ color: accent }}>
              <Key className="h-4 w-4 shrink-0" />
              {t("settlementPin.title")}
            </p>
          </div>
          <div className="p-5 space-y-3">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-[10px] uppercase tracking-wide text-muted-foreground font-medium mb-1">
                  {t("settlementPin.label")}
                </p>
                <div className="flex items-center gap-2 text-muted-foreground">
                  <ShieldAlert className="h-5 w-5 shrink-0" />
                  <p className="text-2xl font-mono font-bold tracking-[0.3em] text-muted-foreground select-none">
                    {tReveal("masked")}
                  </p>
                </div>
              </div>
              {pinData.pinEventId && (
                <button
                  type="button"
                  onClick={() => setRevealDialogOpen(true)}
                  className="shrink-0 text-xs font-semibold px-3 py-1.5 rounded-[var(--radius-pill)] border transition-colors hover:bg-primary/10"
                  style={{
                    color: accent,
                    borderColor: `color-mix(in srgb, ${accent} 30%, transparent)`,
                  }}
                >
                  {tReveal("revealCta")}
                </button>
              )}
            </div>
            {/* Chat action */}
            <Link
              href={`/${locale}/admin/queries`}
              className="text-xs font-semibold underline underline-offset-2 block"
              style={{ color: accent }}
            >
              {t("settlementPin.openChat")}
            </Link>
          </div>
        </div>
        {pinData.pinEventId && (
          <RevealPinDialog
            open={revealDialogOpen}
            onOpenChange={setRevealDialogOpen}
            pinEventId={pinData.pinEventId}
            onRevealed={(pin) => {
              setRevealedPin(pin);
            }}
          />
        )}
      </>
    );
  }

  // Unmasked variant (settle_with_admin or after reveal): show the PIN normally
  if (!displayPin || displayPin.pin === null) return null;

  return (
    <>
      <OrderPinCard
        pin={displayPin as typeof pinData & { pin: string }}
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
        actionSlot={
          <Link
            href={`/${locale}/admin/queries`}
            className="shrink-0 text-xs font-semibold underline underline-offset-2"
            style={{ color: "hsl(var(--primary))" }}
          >
            {t("settlementPin.openChat")}
          </Link>
        }
      />
    </>
  );
}

// Pickup PIN: vendor issued (pick_and_pay); rider quotes at pickup.
// The backend masks this PIN for admins (pinMasked:true, pin:null, pinEventId),
// so when masked we surface a "Reveal PIN" button that opens the shared
// RevealPinDialog — identical flow to SettlementPinCard, reusing the same dialog.
function PickupPinCard({ order, t }: { order: Order; t: ReturnType<typeof useTranslations> }) {
  // Hooks must run unconditionally — keep them above any early return.
  const [revealDialogOpen, setRevealDialogOpen] = useState(false);
  const [revealedPin, setRevealedPin] = useState<string | null>(null);
  const tReveal = useTranslations("admin.orderDetail.settlementPin");

  const pin = order.activePickupPin;
  if (!pin) return null;

  const accent = "#F15922";
  const isMasked = pin.pinMasked === true && revealedPin === null;

  if (isMasked) {
    // Masked variant: show dots + reveal button (mirrors SettlementPinCard).
    const borderStyle = { borderColor: `color-mix(in srgb, ${accent} 30%, transparent)` };
    const bgStyle = { backgroundColor: `color-mix(in srgb, ${accent} 5%, transparent)` };
    const headerBorderStyle = { borderColor: `color-mix(in srgb, ${accent} 20%, transparent)` };

    return (
      <>
        <div
          className="rounded-[var(--radius)] border-2 p-0 overflow-hidden"
          style={{ ...borderStyle, ...bgStyle }}
        >
          <div className="px-5 py-4 border-b" style={headerBorderStyle}>
            <p className="text-sm font-semibold flex items-center gap-2" style={{ color: accent }}>
              <Package className="h-4 w-4 shrink-0" />
              {t("pickupPin.title")}
            </p>
          </div>
          <div className="p-5 space-y-3">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-[10px] uppercase tracking-wide text-muted-foreground font-medium mb-1">
                  {t("pickupPin.label")}
                </p>
                <div className="flex items-center gap-2 text-muted-foreground">
                  <ShieldAlert className="h-5 w-5 shrink-0" />
                  <p className="text-2xl font-mono font-bold tracking-[0.3em] text-muted-foreground select-none">
                    {tReveal("masked")}
                  </p>
                </div>
              </div>
              {pin.pinEventId && (
                <button
                  type="button"
                  onClick={() => setRevealDialogOpen(true)}
                  className="shrink-0 text-xs font-semibold px-3 py-1.5 rounded-[var(--radius-pill)] border transition-colors hover:bg-[#F15922]/10"
                  style={{
                    color: accent,
                    borderColor: `color-mix(in srgb, ${accent} 30%, transparent)`,
                  }}
                >
                  {t("pickupPin.revealCta")}
                </button>
              )}
            </div>
            <p className="text-xs leading-relaxed" style={{ color: accent }}>
              {t("pickupPin.prompt")}
            </p>
          </div>
        </div>
        {pin.pinEventId && (
          <RevealPinDialog
            open={revealDialogOpen}
            onOpenChange={setRevealDialogOpen}
            pinEventId={pin.pinEventId}
            onRevealed={(revealed) => setRevealedPin(revealed)}
          />
        )}
      </>
    );
  }

  // Unmasked variant (or after reveal): show the PIN normally.
  const displayPin = revealedPin ? { ...pin, pin: revealedPin } : pin;
  if (displayPin.pin === null) return null;

  return (
    <OrderPinCard
      pin={displayPin as typeof pin & { pin: string }}
      accent={accent}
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

// Delivery PIN: customer gives to rider at doorstep. Informational for admin.
function DeliveryPinCard({ order, t }: { order: Order; t: ReturnType<typeof useTranslations> }) {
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
// Wraps TripEventsTimeline with the live trip-event feed (Feature #2). Replaces
// the derived ActivityTimeline so the admin sees the real lifecycle events
// (assign / reassign / cancel / conflict / …) with actor, reason and time-taken.

function TripEventsCard({ order, t }: { order: Order; t: ReturnType<typeof useTranslations> }) {
  const { data, isLoading, isError } = useTripEvents(order.id);
  const statusLabel = useRawStatusLabel();

  return (
    <Card className="gap-0 py-0">
      <CardHeader className="px-5 py-4 border-b border-border">
        <CardTitle className="text-sm font-semibold">{t("tripEvents.title")}</CardTitle>
      </CardHeader>
      <CardContent className="p-5">
        <TripEventsTimeline
          events={data?.events ?? []}
          isLoading={isLoading}
          isError={isError}
          statusLabel={statusLabel}
          // VB#8 — the order's own displayStatus, so a cancelled/returned trip
          // says so at the top of the timeline instead of leaving the last
          // recorded transition ("On the Way") as the apparent current state.
          currentStatus={String(orderDisplayStatus(order))}
          // Read from the SAME row as currentStatus so the header's label and
          // its "since" can never come from two different polls.
          currentStatusSince={order.displayStatusSince}
        />
      </CardContent>
    </Card>
  );
}

// ─── Nearby Rider list item ───────────────────────────────────────────────────

function NearbyRiderListItem({
  rider,
  recommended,
  recommendedLabel,
  onAssign,
  isAssigning,
  assignDisabled,
  assignDisabledReason,
  assignLabel,
  assigningLabel,
  distanceLabel,
  freeLabel,
  activeLabel,
  codLabel,
  currency,
}: {
  rider: NearbyRider;
  recommended?: boolean;
  recommendedLabel?: string;
  onAssign: () => void;
  isAssigning: boolean;
  /** Blocked for a reason that is nothing to do with THIS rider — see the
   *  delivery-area gate in UnassignedView. The riders stay visible so the
   *  dispatcher can still see who is nearby while they price the order. */
  assignDisabled?: boolean;
  assignDisabledReason?: string;
  assignLabel: string;
  assigningLabel: string;
  distanceLabel: string;
  freeLabel: string;
  activeLabel: string;
  codLabel: string;
  currency: string;
}) {
  const locale = useCurrentLocale();
  // This chip renders the SAME 3F pending-COD number as the riders list column
  // and the rider-detail tile, so it renders it the same way: one formatter,
  // the page locale, currency from the data (wallet-issues #21/#23).
  const codDisplay = formatMoneyWithCurrency(rider.pendingCod, locale, currency);
  const codLimitDisplay = formatMoneyWithCurrency(rider.codLimit, locale, currency);

  return (
    <div
      className={cn(
        "flex items-center gap-3 p-3 rounded-[var(--radius)] border bg-background hover:bg-muted/20 transition-colors",
        recommended ? "border-primary ring-1 ring-primary/30" : "border-border"
      )}
    >
      <RiderAvatar name={rider.fullName} photoUrl={rider.photoUrl} />
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5">
          {/* On-duty riders with a live GPS fix get a green dot; on-duty-but-no-
              location riders get a muted dot (still assignable, distance unknown). */}
          <span
            className={cn(
              "size-2 rounded-full shrink-0",
              rider.online ? "bg-emerald-500" : "bg-muted-foreground/40"
            )}
          />
          <p className="text-sm font-semibold truncate">{rider.fullName}</p>
          {recommended && recommendedLabel && (
            <span className="shrink-0 text-[9px] font-semibold uppercase tracking-wide rounded-full bg-primary/10 text-primary px-1.5 py-0.5">
              {recommendedLabel}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 mt-0.5 flex-wrap">
          {rider.rating != null && (
            <span className="flex items-center gap-0.5 text-[10px] text-warning font-medium">
              <Star className="h-3 w-3 fill-warning" />
              {rider.rating.toFixed(1)}
            </span>
          )}
          {rider.vehicleType && (
            <span className="text-[10px] text-muted-foreground">{rider.vehicleType}</span>
          )}
          <span className="text-[10px] text-muted-foreground">{rider.phone}</span>
          {/* Load indicator — helps the admin assign to a less-busy rider. */}
          <span
            className={cn(
              "text-[10px] font-medium rounded-full px-1.5 py-0.5",
              rider.activeRides === 0 ? "bg-primary/10 text-primary" : "bg-warning/10 text-warning"
            )}
          >
            {rider.activeRides === 0 ? freeLabel : `${rider.activeRides} ${activeLabel}`}
          </span>
          {/* Pending COD float — green under the rider's limit, red at/above it. */}
          <span
            className={cn(
              "text-[10px] font-medium rounded-full px-1.5 py-0.5",
              rider.pendingCod < rider.codLimit
                ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400"
                : "bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-400"
            )}
            title={`${codLabel}: ${codDisplay} / ${codLimitDisplay}`}
          >
            {codLabel} {codDisplay}
          </span>
        </div>
      </div>
      {rider.distanceKm != null && (
        <span className="shrink-0 text-[10px] font-medium text-muted-foreground bg-muted/40 border border-border rounded-full px-2 py-0.5">
          {rider.distanceKm.toFixed(1)} {distanceLabel}
        </span>
      )}
      <Button
        size="sm"
        onClick={onAssign}
        disabled={isAssigning || assignDisabled}
        // `title` carries the WHY on hover: a button that is simply dead is the
        // single most common "the portal is broken" report.
        title={assignDisabled ? assignDisabledReason : undefined}
        className="shrink-0 bg-primary text-primary-foreground hover:bg-primary/90 rounded-[var(--radius-pill)] text-xs px-3 h-8"
      >
        {isAssigning ? assigningLabel : assignLabel}
      </Button>
    </div>
  );
}

// ─── Order summary card ──────────────────────────────────────────────────────

/**
 * "This fee was a fallback" — shown on the summary card when the delivery fee
 * did not come from the branch's own rate card (lib/orders/price-source.ts).
 *
 * Says WHICH rule set the number and for WHICH area, because that is what an
 * operator needs to settle it: a vendor-wide price for a known area is usually
 * fine; a base price for an area the vendor never priced is a conversation.
 * Red to match the All Orders row, so the two screens agree on what needs
 * attention. Renders nothing for a normally priced order.
 */
function FallbackPriceNote({ order, t }: { order: Order; t: ReturnType<typeof useTranslations> }) {
  const source = fallbackPriceSource(order);
  if (!source) return null;
  const area = pricedAreaOf(order) ?? t("priceSource.areaUnknown");
  return (
    <div
      role="note"
      className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
    >
      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <div className="space-y-0.5">
        <p className="font-semibold">{t("priceSource.title")}</p>
        <p>
          {t(source === "vendor_card" ? "priceSource.vendorCard" : "priceSource.areaBasePrice", {
            area,
          })}
        </p>
        <p className="text-destructive/80">{t("priceSource.hint")}</p>
      </div>
    </div>
  );
}

function OrderSummaryCard({ order, t }: { order: Order; t: ReturnType<typeof useTranslations> }) {
  return (
    <div className="bg-card rounded-[var(--radius)] border border-border p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        {/* Left: Pickup + Delivery */}
        <div className="flex flex-col gap-3 flex-1 min-w-0">
          <div>
            <p className="text-[10px] uppercase tracking-wide text-muted-foreground font-medium mb-0.5">
              {t("summary.orderNumber")}
            </p>
            <p className="text-base font-bold font-mono text-foreground">{order.orderNumber}</p>
            {order.vendorOrderNo && (
              <p className="text-xs text-foreground mt-0.5">
                <span className="text-muted-foreground">{t("summary.vendorOrderNo")}: </span>
                <span className="font-medium font-mono">{order.vendorOrderNo}</span>
              </p>
            )}
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <div className="flex items-center gap-1.5 mb-0.5">
                <div className="w-2 h-2 rounded-full bg-[#F15922] shrink-0" />
                <p className="text-[10px] uppercase tracking-wide text-muted-foreground font-medium">
                  {t("summary.pickupLocation")}
                </p>
              </div>
              <p className="text-sm font-semibold text-foreground">{order.pickupName ?? "—"}</p>
              <p className="text-xs text-muted-foreground">{order.pickupAddress ?? "—"}</p>
            </div>
            <div>
              <div className="flex items-center gap-1.5 mb-0.5">
                <div className="w-2 h-2 rounded-full bg-[#00AA2F] shrink-0" />
                <p className="text-[10px] uppercase tracking-wide text-muted-foreground font-medium">
                  {t("summary.deliveryLocation")}
                </p>
              </div>
              <p className="text-sm font-semibold text-foreground">{order.customerName}</p>
              <p className="text-xs text-muted-foreground">{order.customerAddress}</p>
            </div>
          </div>
        </div>

        <Separator orientation="vertical" className="hidden sm:block h-auto self-stretch" />

        {/* Right: Total + Status */}
        <div className="flex flex-col items-end gap-3 shrink-0">
          <div className="flex flex-wrap items-center justify-end gap-1.5">
            <OrderStatusBadge order={order} className="px-3 py-1" />
            {/* VB#4 — "Settle with Admin" / "Settle with Vendor" / "Paid at Pickup". */}
            <SettlementSourceTag order={order} />
          </div>
          <div className="flex flex-col items-end gap-1.5">
            <div className="flex items-center gap-4 mb-2">
              <div className="flex flex-col items-end">
                <p className="text-[10px] uppercase tracking-wide text-muted-foreground font-medium mb-0.5">
                  {t("summary.deliveryCharge")}
                </p>
                <p className="text-lg font-semibold text-foreground">
                  {order.currency} {Number(order.deliveryCharge ?? 0).toLocaleString()}
                </p>
              </div>
              <div className="flex flex-col items-end">
                <p className="text-[10px] uppercase tracking-wide text-muted-foreground font-medium mb-0.5">
                  Order Total
                </p>
                <p className="text-2xl font-bold text-foreground">
                  {order.currency} {Number(order.orderTotal).toLocaleString()}
                </p>
              </div>
            </div>
            {/* VB#7 — reads `paymentLabel`, so subflow B/C can no longer masquerade as COD. */}
            <OrderPaymentBadge order={order} />
          </div>
          {/* Total elapsed time, once the backend has computed it. */}
          {order.totalTimeMinutes != null && (
            <p className="text-xs text-muted-foreground" dir="ltr">
              {t("summary.totalTime", { minutes: order.totalTimeMinutes })}
            </p>
          )}
        </div>
      </div>
      {/* Under the whole card, full width: it concerns the fee shown above
          and must not be missed by someone scanning the right column. */}
      <div className="mt-4 empty:hidden">
        <FallbackPriceNote order={order} t={t} />
      </div>
    </div>
  );
}

// ─── Variant: Unassigned ─────────────────────────────────────────────────────

// WS3c — zone-filter sentinels for the manual assign panel. Radix Select items
// cannot carry an empty value, and zone ids are uuids, so these cannot collide.
const ZONE_FILTER_ORDER = "__order__";
const ZONE_FILTER_ALL = "__all__";

function UnassignedView({ order, t }: { order: Order; t: ReturnType<typeof useTranslations> }) {
  // A partner order that arrived with no map pin has no priced delivery area, and
  // the backend refuses assignment (422 delivery_area_required) until one is
  // chosen. Gate the UI on the same flag so the dispatcher reads WHY rather than
  // discovering it as a failed request.
  const awaitingArea = isAwaitingArea(order);
  const { data: nearbyData } = useNearbyRiders(order.id);
  const { data: zonesData } = useZonesList();
  const assignMutation = useAssignRider();
  const viewerLocale = useCurrentLocale();

  const [cancelOpen, setCancelOpen] = useState(false);
  const [assignErrorModal, setAssignErrorModal] = useState<{
    open: boolean;
    riderName?: string;
    message: string;
  } | null>(null);

  // WS3c — the panel OPENS on the order's zone (the dispatcher's default view);
  // the dropdown is the explicit override: all zones, or any specific zone.
  // Automatic assignment is same-zone only, but a dispatcher picking a rider
  // HERE may always cross zones — and go past the auto-assign per-rider cap.
  const [zoneFilter, setZoneFilter] = useState<string>(
    order.zoneId ? ZONE_FILTER_ORDER : ZONE_FILTER_ALL
  );

  // AP10 — put genuinely-available riders (0 active rides) first, then keep the
  // backend's nearest-first order within each group, so the top row is the best
  // pick (nearest free rider) and gets a "Recommended" badge.
  const nearbyRiders = [...(nearbyData?.riders ?? [])].sort((a, b) => {
    const aFree = a.activeRides === 0 ? 0 : 1;
    const bFree = b.activeRides === 0 ? 0 : 1;
    if (aFree !== bFree) return aFree - bFree;
    return (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity);
  });
  const riderCount = nearbyData?.count ?? 0;
  // Client-side filter on the rider's served zones (zoneIds / inOrderZone come
  // from the nearby-riders response). The assign endpoint still receives only
  // riderId — filtering never changes what gets sent.
  const shownRiders = nearbyRiders.filter((r) => {
    if (zoneFilter === ZONE_FILTER_ALL) return true;
    if (zoneFilter === ZONE_FILTER_ORDER) return r.inOrderZone;
    return (r.zoneIds ?? []).includes(zoneFilter);
  });
  // Other zones for the override dropdown; the order's own zone is the
  // dedicated first option, so skip it here.
  const otherZones = (zonesData?.items ?? []).filter((z) => z.id !== order.zoneId);

  function handleAssign(riderId: string) {
    const selectedRider = nearbyRiders.find((r) => r.riderId === riderId);
    assignMutation.mutate(
      { orderId: order.id, riderId },
      {
        onSuccess: () => {
          toast.success(t("assignSuccess"));
        },
        onError: (err: unknown) => {
          // 422 rider_wallet_negative: the rider was locked after this list
          // loaded (useAssignRider re-reads it). Name the figures in the
          // dispatcher's language rather than the server's English.
          const locked = riderWalletNegativeFromError(err);
          const currency = locked?.currency ?? order.currency;
          const apiMsg =
            err && typeof err === "object" && "response" in err
              ? (err as { response?: { data?: { message?: string } } }).response?.data?.message
              : (err as Error)?.message;
          setAssignErrorModal({
            open: true,
            riderName: selectedRider?.fullName,
            message: locked
              ? t("riderWalletNegative", {
                  balance: isolateLtr(
                    formatMoneyWithCurrency(locked.balance, viewerLocale, currency)
                  ),
                  shortfall: isolateLtr(
                    formatMoneyWithCurrency(locked.shortfall, viewerLocale, currency)
                  ),
                })
              : apiMsg || t("assignError"),
          });
        },
      }
    );
  }

  return (
    <div className="space-y-4">
      {/* Lifecycle action header. The per-order Auto-Assign button used to sit
          here; auto-assign is now the master toggle at the top of both order
          boards (components/shared/auto-assign-toggle.tsx), which also carries
          the bulk "assign pending now" action. Hand-picking below is unchanged
          and is how orders get assigned while the toggle is off. */}
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() => setCancelOpen(true)}
          className="rounded-[var(--radius-pill)] text-xs h-8 gap-1.5 text-destructive border-destructive/30 hover:bg-destructive/10 hover:text-destructive"
        >
          <Ban className="h-3.5 w-3.5" />
          {t("actions.cancel")}
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Left: nearby online riders list + chat + receipt */}
        <div className="space-y-4">
          {/* Above the rider list deliberately — it is the step that has to
              happen first, and burying it under a list of riders the dispatcher
              cannot yet use reads as a broken screen. */}
          {awaitingArea && <DeliveryAreaPicker order={order} />}

          <Card className="gap-0 py-0">
            <CardHeader className="px-5 py-4 border-b border-border">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="text-sm font-semibold">
                  {t("nearbyRiders", { count: riderCount })}
                </CardTitle>
                {/* WS3c — zone filter dropdown: defaults to the order's zone;
                    all-zones / any-zone are the dispatcher's explicit override. */}
                {/* Searchable — the zone list is long enough that scrolling
                    it is the slow part of crossing zones. */}
                <SearchCombobox
                  value={zoneFilter}
                  onChange={setZoneFilter}
                  ariaLabel={t("zoneFilterLabel")}
                  placeholder={t("zoneAll")}
                  searchPlaceholder={t("zoneSearch")}
                  emptyText={t("zoneNoMatch")}
                  className="h-8 w-auto min-w-36 max-w-56 shrink-0"
                  options={[
                    ...(order.zoneId
                      ? [
                          {
                            value: ZONE_FILTER_ORDER,
                            label: order.zoneName?.trim()
                              ? t("zoneThisNamed", { name: order.zoneName })
                              : t("zoneThis"),
                          },
                        ]
                      : []),
                    { value: ZONE_FILTER_ALL, label: t("zoneAll") },
                    ...otherZones.map((z) => ({ value: z.id, label: z.name })),
                  ]}
                />
              </div>
            </CardHeader>
            <CardContent className="p-4">
              {/* Riders with a wallet in minus are excluded server-side (and from
                  auto-assign). Say so, or a rider visible on the map but absent
                  here reads as a bug. */}
              {(nearbyData?.walletLockedCount ?? 0) > 0 && (
                <p className="mb-3 text-xs text-warning bg-warning/5 rounded-[var(--radius)] border border-warning/20 px-3 py-2">
                  {t("walletLockedHidden", { count: nearbyData?.walletLockedCount ?? 0 })}
                </p>
              )}
              {(nearbyData?.mockLocationCount ?? 0) > 0 && (
                <p className="mb-3 text-xs text-destructive bg-destructive/5 rounded-[var(--radius)] border border-destructive/20 px-3 py-2">
                  {t("mockLocationHidden", { count: nearbyData?.mockLocationCount ?? 0 })}
                </p>
              )}
              {riderCount === 0 ? (
                <p className="text-sm text-muted-foreground py-4 text-center">
                  {t("noRidersOnline")}
                </p>
              ) : shownRiders.length === 0 ? (
                // WS3c — riders ARE online, just none in the selected zone. The
                // dispatcher, not silence, decides to cross zones: name the state
                // and offer the one-tap override.
                <div className="flex flex-col items-center gap-2 py-4 text-center">
                  <p className="text-sm text-muted-foreground">{t("noRidersInZone")}</p>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setZoneFilter(ZONE_FILTER_ALL)}
                    className="rounded-[var(--radius-pill)] text-xs h-8"
                  >
                    {t("showAllZones")}
                  </Button>
                </div>
              ) : (
                <div className="space-y-2 max-h-[480px] overflow-y-auto pe-1">
                  {shownRiders.map((rider, idx) => (
                    <NearbyRiderListItem
                      key={rider.riderId}
                      rider={rider}
                      recommended={idx === 0 && shownRiders.length > 1 && rider.activeRides === 0}
                      recommendedLabel={t("recommended")}
                      onAssign={() => handleAssign(rider.riderId)}
                      isAssigning={
                        assignMutation.isPending &&
                        assignMutation.variables?.riderId === rider.riderId
                      }
                      assignDisabled={awaitingArea}
                      assignDisabledReason={t("deliveryArea.blocksAssign")}
                      assignLabel={t("assignOrder")}
                      assigningLabel={t("assigning")}
                      distanceLabel={t("km")}
                      freeLabel={t("riderFree")}
                      activeLabel={t("riderActive")}
                      codLabel={t("cod")}
                      currency={order.currency}
                    />
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <OrderChatPanel orderId={order.id} />
          <ReceiptCard receiptUrl={order.receiptUrl} />
        </div>

        {/* Right: order-scoped map — pickup/delivery pins */}
        <div className="space-y-4">
          <OrderRiderMapLoader
            height={480}
            riderId={order.riderId ?? undefined}
            pickup={pickupOf(order)}
            customer={customerOf(order)}
            noRiderLabel={t("noRiderAssigned")}
            liveLabel={t("live")}
            connectingLabel={t("connecting")}
          />
        </div>
      </div>

      {/* Trip events timeline */}
      <TripEventsCard order={order} t={t} />

      {/* Cancel dialog */}
      <CancelOrderDialog
        orderId={order.id}
        orderNumber={order.orderNumber}
        open={cancelOpen}
        onOpenChange={setCancelOpen}
      />

      {/* Assign Error Dialog */}
      <AssignErrorDialog
        open={assignErrorModal?.open ?? false}
        onOpenChange={(open) => {
          if (!open) setAssignErrorModal(null);
        }}
        riderName={assignErrorModal?.riderName}
        errorMessage={assignErrorModal?.message}
      />
    </div>
  );
}

// ─── Variant: Active ─────────────────────────────────────────────────────────

function ActiveView({
  order,
  t,
  locale,
}: {
  order: Order;
  t: ReturnType<typeof useTranslations>;
  locale: string;
}) {
  const { data: ridersData } = useRidersList();
  const rider = order.riderId ? ridersData?.items.find((r) => r.id === order.riderId) : null;

  const [cancelOpen, setCancelOpen] = useState(false);
  const [reassignOpen, setReassignOpen] = useState(false);

  const riderInitials = rider
    ? rider.fullName
        .split(" ")
        .slice(0, 2)
        .map((n) => n[0])
        .join("")
        .toUpperCase()
    : "—";

  const customerInitials = order.customerName
    .split(" ")
    .slice(0, 2)
    .map((n) => n[0])
    .join("")
    .toUpperCase();

  const riderDisplayName = rider?.fullName ?? order.riderName ?? null;

  return (
    <div className="space-y-4">
      {/* Lifecycle action header — reassign back to the pool or cancel the order */}
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() => setReassignOpen(true)}
          className="rounded-[var(--radius-pill)] text-xs h-8 gap-1.5"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          {t("actions.reassign")}
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => setCancelOpen(true)}
          className="rounded-[var(--radius-pill)] text-xs h-8 gap-1.5 text-destructive border-destructive/30 hover:bg-destructive/10 hover:text-destructive"
        >
          <Ban className="h-3.5 w-3.5" />
          {t("actions.cancel")}
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Left: order info cards + rider + customer + chat */}
        <div className="space-y-4">
          {/* Order Chat */}
          <OrderChatPanel orderId={order.id} />

          {/* Pickup PIN — shown when vendor issued a pick-and-pay PIN the rider must quote */}
          {order.activePickupPin && <PickupPinCard order={order} t={t} />}

          {/* Settlement PIN — shown when rider requested "Settle with Admin" */}
          {order.activeSettlementPin && <SettlementPinCard order={order} t={t} locale={locale} />}

          {/* Delivery PIN — shown when a delivery handover PIN is active (informational) */}
          {order.activeDeliveryPin && <DeliveryPinCard order={order} t={t} />}

          {/* Multi-pick batch (if any) */}
          <BatchStopsCard order={order} t={t} />

          {/* Vendor-attached receipt — an in-flight order is exactly when an
              operator gets asked "what did they actually order?". */}
          <ReceiptCard receiptUrl={order.receiptUrl} />

          <Card className="gap-0 py-0">
            <CardHeader className="px-5 py-4 border-b border-border">
              <CardTitle className="text-sm font-semibold">{t("riderCard")}</CardTitle>
            </CardHeader>
            <CardContent className="p-4">
              {rider ? (
                <ContactCard
                  title={t("riderCard")}
                  name={rider.fullName}
                  phone={rider.phone}
                  initials={riderInitials}
                  photoUrl={rider.photoUrl}
                />
              ) : (
                <p className="text-xs text-muted-foreground">{t("unassignedNote")}</p>
              )}
            </CardContent>
          </Card>

          <Card className="gap-0 py-0">
            <CardHeader className="px-5 py-4 border-b border-border">
              <CardTitle className="text-sm font-semibold">{t("customerCard")}</CardTitle>
            </CardHeader>
            <CardContent className="p-4">
              <ContactCard
                title={t("customerCard")}
                name={order.customerName}
                phone={order.customerPhone}
                initials={customerInitials}
              />
            </CardContent>
          </Card>
        </div>

        {/* Right: live tracking map */}
        <div className="space-y-4">
          <OrderRiderMapLoader
            height={480}
            riderId={order.riderId ?? undefined}
            pickup={pickupOf(order)}
            customer={customerOf(order)}
            noRiderLabel={t("noRiderAssigned")}
            liveLabel={t("live")}
            connectingLabel={t("connecting")}
          />
        </div>
      </div>

      {/* Trip events timeline */}
      <TripEventsCard order={order} t={t} />

      {/* Lifecycle dialogs */}
      <CancelOrderDialog
        orderId={order.id}
        orderNumber={order.orderNumber}
        open={cancelOpen}
        onOpenChange={setCancelOpen}
      />
      <ReassignOrderDialog
        orderId={order.id}
        orderNumber={order.orderNumber}
        riderName={riderDisplayName}
        open={reassignOpen}
        onOpenChange={setReassignOpen}
      />
    </div>
  );
}

// ─── Variant: Completed ──────────────────────────────────────────────────────

function CompletedView({
  order,
  t,
  locale,
}: {
  order: Order;
  t: ReturnType<typeof useTranslations>;
  locale: string;
}) {
  const { data: ridersData } = useRidersList();
  const rider = order.riderId ? ridersData?.items.find((r) => r.id === order.riderId) : null;

  const riderInitials = rider
    ? rider.fullName
        .split(" ")
        .slice(0, 2)
        .map((n) => n[0])
        .join("")
        .toUpperCase()
    : "—";

  const customerInitials = order.customerName
    .split(" ")
    .slice(0, 2)
    .map((n) => n[0])
    .join("")
    .toUpperCase();

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Left: cards */}
        <div className="space-y-4">
          {/* Order Chat */}
          <OrderChatPanel orderId={order.id} />

          {/* Pickup PIN — shown when vendor issued a pick-and-pay PIN the rider must quote */}
          {order.activePickupPin && <PickupPinCard order={order} t={t} />}

          {/* Settlement PIN — shown when admin needs to relay the PIN to the rider */}
          {order.activeSettlementPin && <SettlementPinCard order={order} t={t} locale={locale} />}

          {/* Delivery PIN — shown when a delivery handover PIN is active (informational) */}
          {order.activeDeliveryPin && <DeliveryPinCard order={order} t={t} />}

          {/* Multi-pick batch (if any) */}
          <BatchStopsCard order={order} t={t} />

          {rider && (
            <Card className="gap-0 py-0">
              <CardHeader className="px-5 py-4 border-b border-border">
                <CardTitle className="text-sm font-semibold">{t("riderCard")}</CardTitle>
              </CardHeader>
              <CardContent className="p-4">
                <ContactCard
                  title={t("riderCard")}
                  name={rider.fullName}
                  phone={rider.phone}
                  initials={riderInitials}
                  photoUrl={rider.photoUrl}
                />
              </CardContent>
            </Card>
          )}

          <Card className="gap-0 py-0">
            <CardHeader className="px-5 py-4 border-b border-border">
              <CardTitle className="text-sm font-semibold">{t("customerCard")}</CardTitle>
            </CardHeader>
            <CardContent className="p-4">
              <ContactCard
                title={t("customerCard")}
                name={order.customerName}
                phone={order.customerPhone}
                initials={customerInitials}
              />
            </CardContent>
          </Card>

          {/* Vendor-attached receipt / invoice image (uploaded at order create) */}
          <ReceiptCard receiptUrl={order.receiptUrl} />

          {/* Proof of delivery / return */}
          <ProofCard order={order} t={t} />
        </div>

        {/* Right: order map pins */}
        <div className="space-y-4">
          <OrderRiderMapLoader
            height={480}
            riderId={order.riderId ?? undefined}
            pickup={pickupOf(order)}
            customer={customerOf(order)}
            noRiderLabel={t("noRiderAssigned")}
            liveLabel={t("live")}
            connectingLabel={t("connecting")}
          />
        </div>
      </div>

      {/* Trip events timeline */}
      <TripEventsCard order={order} t={t} />
    </div>
  );
}

// ─── Page ────────────────────────────────────────────────────────────────────

export default function OrderDetailPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = use(params);
  const t = useTranslations("admin.orderDetail");
  const tCommon = useTranslations("admin.common");

  const router = useRouter();
  const searchParams = useSearchParams();
  const fromSettlement = searchParams.get("from") === "settlement";
  const { data: order, isLoading, isError } = useOrderById(id);

  const breadcrumbItems = fromSettlement
    ? [
        { title: t("breadcrumb.dashboard"), link: `/${locale}/admin` },
        {
          title: t("breadcrumb.fromSettlement"),
          link: `/${locale}/admin/settlements`,
        },
        { title: t("breadcrumb.detail"), link: `/${locale}/admin/orders/${id}` },
      ]
    : [
        { title: t("breadcrumb.dashboard"), link: `/${locale}/admin` },
        { title: t("breadcrumb.allOrders"), link: `/${locale}/admin/orders` },
        { title: t("breadcrumb.detail"), link: `/${locale}/admin/orders/${id}` },
      ];

  // VB#8 — variant selection reads the DISPLAY status so cancelled/returned
  // orders land in the completed branch (and get a timeline) instead of nowhere.
  const displayStatus = order ? String(orderDisplayStatus(order)) : null;
  const isUnassigned = displayStatus === "pending";
  const isActive = displayStatus ? ACTIVE_DISPLAY_STATUSES.has(displayStatus) : false;
  const isCompleted = displayStatus ? COMPLETED_DISPLAY_STATUSES.has(displayStatus) : false;

  return (
    <div className="space-y-5">
      {/* Breadcrumb + back */}
      <div className="flex items-center gap-3">
        <Button
          variant="ghost"
          size="icon"
          onClick={() => router.back()}
          className="h-8 w-8 shrink-0"
          aria-label={tCommon("back")}
        >
          <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
        </Button>
        <Breadcrumbs items={breadcrumbItems} />
      </div>

      {/* Loading / Error */}
      {isLoading && (
        <div className="flex items-center justify-center py-20 text-muted-foreground">
          {tCommon("loading")}
        </div>
      )}

      {isError && (
        <div className="flex items-center justify-center py-20 text-destructive">
          {tCommon("error")}
        </div>
      )}

      {order && (
        <>
          {/* Order summary */}
          <OrderSummaryCard order={order} t={t} />

          {/* Variant-specific layout */}
          {isUnassigned && <UnassignedView order={order} t={t} />}
          {isActive && <ActiveView order={order} t={t} locale={locale} />}
          {isCompleted && <CompletedView order={order} t={t} locale={locale} />}
        </>
      )}

      {/* Chevron hint for RTL testing */}
      <div className="hidden">
        <ChevronRight className="rtl:rotate-180" />
      </div>
    </div>
  );
}
