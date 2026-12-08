"use client";

// components/shared/order-badges.tsx
//
// The three order chips — status, payment type, settlement source — live in ONE
// file on purpose (VB#4 / VB#7). They were previously re-implemented per page
// with private label maps, which is how an online-prepaid order ended up showing
// "Delivered" on one screen and "Cash on Delivery" on another. Keeping them
// together means a rule change lands everywhere in a single edit.
//
// All three read the backend's derived fields via lib/orders/order-display.ts and
// never touch `status` / `paymentType` / `paymentSubflow` directly.
//
// The file also hosts the vendor COMMERCIAL-TERMS vocabularies (sub-flow A/B/C,
// wallet type) for the same reason: they are wire values no operator can act on
// raw, they are read by the vendor forms AND the order surfaces, and keeping the
// label tables together is what stops a wording fork per page.
//
// RTL: chips rely on flex + `gap`, and icons are non-directional, so they mirror
// correctly with no per-locale overrides.

import { useCallback, useMemo } from "react";
import { useTranslations } from "next-intl";
import {
  Banknote,
  CreditCard,
  Store,
  ShieldCheck,
  KeyRound,
  Wallet as WalletIcon,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/tailwindUtils/utils";
import {
  orderDisplayStatus,
  orderPaymentLabel,
  orderSettlementSource,
  orderStatusToneClass,
  showsSettlementSourceTag,
  type DisplayableOrder,
  type OrderSettlementSource,
} from "@/lib/orders/order-display";

// ─── Status ───────────────────────────────────────────────────────────────────

/**
 * The order's status chip. Always driven by `displayStatus` — this is the single
 * fix for "online prepaid orders say Delivered instead of Completed".
 */
export function OrderStatusBadge({
  order,
  className,
}: {
  order: DisplayableOrder;
  className?: string;
}) {
  const t = useTranslations("shared.order.status");
  const status = String(orderDisplayStatus(order));
  // t.has() guards a status the catalog hasn't caught up to; the IntlProvider
  // fallback would humanise it anyway, but this keeps the intent explicit.
  const label = t.has(status) ? t(status) : status.replace(/_/g, " ");

  return (
    <Badge
      className={cn(
        "text-[10px] px-2 py-0.5 rounded-full border font-medium",
        orderStatusToneClass(status),
        className
      )}
    >
      {label}
    </Badge>
  );
}

/**
 * Hook form of the same lookup, for the handful of call sites that need the bare
 * string (table cells that aren't chips, aria labels, the trip timeline).
 */
export function useOrderStatusLabel(): (order: DisplayableOrder) => string {
  const t = useTranslations("shared.order.status");
  // useCallback so callers can list it as a useMemo/useEffect dependency without
  // re-running their work on every render.
  return useCallback(
    (order: DisplayableOrder) => {
      const status = String(orderDisplayStatus(order));
      return t.has(status) ? t(status) : status.replace(/_/g, " ");
    },
    [t]
  );
}

/**
 * Localise a RAW lifecycle status by collapsing it onto its display status
 * (trip-event transitions, batch siblings). Some raw statuses intentionally
 * collapse to one label — `on_route_to_pickup` is just "Assigned" to an
 * operator, and `order_picked_up` is just "On the Way".
 *
 * `arrived_at_vendor` / `arrived_at_customer` deliberately do NOT collapse any
 * more: they map to display values of the same name, so a timeline row reads
 * "Assigned → Arrived at Vendor" instead of the suppressed
 * "Assigned → Assigned". That round-trip only works because those display
 * values are self-mapped in RAW_STATUS_TO_DISPLAY — see the note there.
 */
export function useRawStatusLabel(): (status: string) => string {
  const t = useTranslations("shared.order.status");
  return useCallback(
    (status: string) => {
      const display = String(orderDisplayStatus({ status }));
      return t.has(display) ? t(display) : display.replace(/_/g, " ");
    },
    [t]
  );
}

/**
 * Labels for the FILTER dropdowns, which must keep the raw lifecycle values
 * because that is what `GET /order?status=` accepts. Distinct from the display
 * map on purpose: here the granularity is the point, so an operator can filter
 * "At vendor" separately from "To pickup".
 */
export function useLifecycleStatusLabel(): (status: string) => string {
  const t = useTranslations("foodgo.status");
  return useCallback(
    (status: string) => (t.has(status) ? t(status) : status.replace(/_/g, " ")),
    [t]
  );
}

// ─── Payment ──────────────────────────────────────────────────────────────────

/**
 * Payment-type chip. Reads `paymentLabel` only, so an online-paid order can
 * never render "Cash on Delivery" again regardless of its pickup subflow.
 */
export function OrderPaymentBadge({
  order,
  className,
}: {
  order: DisplayableOrder;
  className?: string;
}) {
  const t = useTranslations("shared.order.payment");
  const label = orderPaymentLabel(order);
  const Icon: LucideIcon = label === "cod" ? Banknote : CreditCard;

  return (
    <Badge
      className={cn(
        "inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full border font-medium",
        label === "cod"
          ? "bg-warning/10 text-warning border-warning/20"
          : "bg-info/10 text-info border-info/20",
        className
      )}
    >
      <Icon className="h-3 w-3 shrink-0" />
      {t(label)}
    </Badge>
  );
}

// ─── COD sub-flow (Axis B) ────────────────────────────────────────────────────

/**
 * The ONE vocabulary for the COD sub-flow letters (A/B/C). Raw letters are
 * jargon no operator can act on — "Subflow A" told nobody that the rider
 * settles after delivery. Every surface that shows a sub-flow to a human
 * (vendor form dropdowns, order tables, tooltips) reads THIS hook so the
 * wording cannot fork per page. Catalog: `shared.subflow` (en + ur + ar);
 * meanings are documented on PAYMENT_SUBFLOWS in lib/orders/order-display.ts.
 *
 * An unknown letter (a future sub-flow the catalog hasn't caught up to) falls
 * back to the raw letter / an empty description rather than crashing.
 */
export function useSubflowLabels(): {
  label: (subflow: string) => string;
  description: (subflow: string) => string;
} {
  const t = useTranslations("shared.subflow");
  return useMemo(
    () => ({
      label: (subflow: string) => (t.has(`${subflow}.label`) ? t(`${subflow}.label`) : subflow),
      description: (subflow: string) =>
        t.has(`${subflow}.description`) ? t(`${subflow}.description`) : "",
    }),
    [t]
  );
}

/**
 * The compact sub-flow chip for dense tables. Keeps the bare letter (it is the
 * wire value ops cross-references with the backend) but ALWAYS carries the
 * human label + one-line meaning in a tooltip, so the letter is never the only
 * thing an operator gets. `aria-label` carries the full label for screen
 * readers; `tabIndex` makes the tooltip keyboard-reachable.
 */
export function PaymentSubflowBadge({
  subflow,
  className,
}: {
  subflow: string;
  className?: string;
}) {
  const { label, description } = useSubflowLabels();
  const humanLabel = label(subflow);
  const humanDescription = description(subflow);

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Badge
          variant="outline"
          tabIndex={0}
          aria-label={humanLabel}
          className={cn("cursor-help", className)}
        >
          {subflow}
        </Badge>
      </TooltipTrigger>
      <TooltipContent className="max-w-64">
        <p className="font-semibold">{humanLabel}</p>
        {humanDescription ? <p className="opacity-90">{humanDescription}</p> : null}
      </TooltipContent>
    </Tooltip>
  );
}

// ─── Vendor wallet type (Axis D) ──────────────────────────────────────────────
//
// Lives beside the sub-flow vocabulary above because it is the same KIND of
// thing and is read by the same screens: both are vendor commercial-terms wire
// values that no operator can act on raw ("normal_wallet_cash" tells nobody that
// the fee comes out of the branch wallet), and both the vendor add/edit forms
// and the vendor detail header already import from this file. One import, one
// pattern, one place a wording change has to land.

/**
 * The ONE vocabulary for `vendors.walletType`. Catalog: `shared.vendorWallet`
 * (en + ur + ar); the wire tuple is WALLET_TYPES in validations/adminValidation.ts
 * and the two are pinned together by __tests__/unit/wallet-type-contract.test.ts.
 *
 * `hint` carries the consequence of the per-order snapshot — a wallet-type
 * change applies to NEW ORDERS ONLY, because the backend stamps
 * `orders.walletTypeAtOrder` at create time and every money decision reads that
 * snapshot rather than the vendor's live column. Surface it next to the control;
 * without it an admin flips the type, sees yesterday's orders keep their old
 * settlement options, and reports a bug.
 *
 * An unknown value (a fifth type a newer backend ships before this catalog
 * catches up) falls back to the raw value / an empty description rather than
 * crashing — same contract as useSubflowLabels().
 */
export function useWalletTypeLabels(): {
  label: (walletType: string) => string;
  description: (walletType: string) => string;
  fieldLabel: string;
  hint: string;
  notAvailable: string;
} {
  const t = useTranslations("shared.vendorWallet");
  return useMemo(
    () => ({
      label: (walletType: string) =>
        t.has(`types.${walletType}.label`) ? t(`types.${walletType}.label`) : walletType,
      description: (walletType: string) =>
        t.has(`types.${walletType}.description`) ? t(`types.${walletType}.description`) : "",
      fieldLabel: t("label"),
      hint: t("hint"),
      // Marker for a type that is listed but not choosable yet — see
      // ENABLED_WALLET_TYPES in validations/adminValidation.ts.
      notAvailable: t("notAvailable"),
    }),
    [t]
  );
}

/**
 * Read-only wallet-type chip, on the admin vendor DETAIL header and the
 * vendor's OWN wallet page. Shows the HUMAN label
 * (unlike PaymentSubflowBadge, which keeps the bare letter — a wallet type has
 * no compact wire form worth showing) and carries the meaning plus the
 * new-orders-only caveat in a keyboard-reachable tooltip.
 *
 * `walletType` is REQUIRED and must never be passed a possibly-undefined
 * value: useWalletTypeLabels().label falls back to returning its argument
 * verbatim, so an absent field renders the literal text "undefined" on a money
 * screen. Both call sites pass `?? "cash_wallet"` — the backend column default,
 * and the same fold the server and both mobile clients apply.
 */
export function VendorWalletTypeBadge({
  walletType,
  className,
}: {
  walletType: string;
  className?: string;
}) {
  const { label, description, fieldLabel, hint } = useWalletTypeLabels();
  const humanLabel = label(walletType);
  const humanDescription = description(walletType);

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Badge
          variant="outline"
          tabIndex={0}
          aria-label={`${fieldLabel}: ${humanLabel}`}
          className={cn(
            "cursor-help inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full font-medium",
            "bg-info/10 text-info border-info/20",
            className
          )}
        >
          <WalletIcon className="h-3 w-3 shrink-0" />
          {humanLabel}
        </Badge>
      </TooltipTrigger>
      <TooltipContent className="max-w-72">
        <p className="font-semibold">{humanLabel}</p>
        {humanDescription ? <p className="opacity-90">{humanDescription}</p> : null}
        <p className="opacity-70 mt-1">{hint}</p>
      </TooltipContent>
    </Tooltip>
  );
}

// ─── Settlement source (VB#4) ─────────────────────────────────────────────────

const SETTLEMENT_SOURCE_META: Record<OrderSettlementSource, { Icon: LucideIcon; tone: string }> = {
  vendor: { Icon: Store, tone: "bg-info/10 text-info border-info/20" },
  admin: { Icon: ShieldCheck, tone: "bg-primary/10 text-primary border-primary/20" },
  // Pick & Pay: cash already changed hands at the vendor counter, so it reads as
  // settled (green) rather than as an outstanding obligation.
  pickup: { Icon: KeyRound, tone: "bg-success/10 text-success border-success/20" },
};

/**
 * VB#4 — "Settle with Admin" / "Settle with Brand" / "Paid at pickup".
 *
 * Renders only for a COMPLETED COD trip that has a known settlement source, so
 * it never appears on an online order or on a trip still in flight. Pass
 * `force` on surfaces that already guarantee the row is a settlement record.
 */
export function SettlementSourceTag({
  order,
  className,
  force = false,
}: {
  order: DisplayableOrder;
  className?: string;
  /** Skip the completed-COD gate (settlement history rows are settlements by definition). */
  force?: boolean;
}) {
  const t = useTranslations("shared.order.settlementSource");
  const source = orderSettlementSource(order);

  if (!source) return null;
  if (!force && !showsSettlementSourceTag(order)) return null;

  const { Icon, tone } = SETTLEMENT_SOURCE_META[source];

  return (
    <Badge
      className={cn(
        "inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full border font-medium w-fit",
        tone,
        className
      )}
    >
      <Icon className="h-3 w-3 shrink-0" />
      {t(source)}
    </Badge>
  );
}
