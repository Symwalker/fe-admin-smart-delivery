"use client";

import { use, useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { ArrowLeft, Wallet, PackageCheck, Clock, Loader2, Power, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { Separator } from "@/components/ui/separator";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Breadcrumbs } from "@/components/shared/breadcrumbs";
import { OrderRiderMapLoader } from "@/components/shared/order-rider-map-loader";
import { GoOnlineSelfiesCard } from "@/components/shared/go-online-selfies-card";
import { ImageLightbox } from "@/components/shared/image-lightbox";
import { AuditFieldDiff } from "@/components/shared/audit-field-diff";
import { resolveMediaUrl } from "@/validations/field-contracts";
import { cn } from "@/lib/tailwindUtils/utils";
import { OrderStatusBadge } from "@/components/shared/order-badges";
import {
  useRiderById,
  useOrdersList,
  useUpdateRider,
  useAuditLog,
  useRiderEarnings,
  type Order,
} from "@/hooks/use-foodgo";
import { useAdminRiderWallet, type RiderWalletEntry } from "@/hooks/use-admin-wallet";
import { isPendingCodOrder } from "@/lib/orders/cod-pending";
import { formatLedgerAmount, formatMoneyWithCurrency, DEFAULT_CURRENCY } from "@/lib/money/money";
import {
  formatTenantDate,
  formatTenantDateTime,
  tenantTodayYmd,
  tenantYmd,
} from "@/lib/dates/tenant-time";
import { RiderZoneNames } from "@/components/shared/rider-zone-names";

// ─── Helpers ─────────────────────────────────────────────────────────────────

const ACTIVE_STATUSES = new Set([
  "assigned",
  "on_route_to_pickup",
  "arrived_at_vendor",
  "order_picked_up",
  "on_the_way",
  "arrived_at_customer",
]);

// Status chip comes from components/shared/order-badges.tsx (VB#7). The copy
// that lived here handled neither `cancelled` nor `resolved`, so both fell
// through to the generic blue "info" tone.

function StatCard({
  label,
  value,
  icon,
  iconBg,
}: {
  label: string;
  value: string | number;
  icon: React.ReactNode;
  iconBg: string;
}) {
  return (
    <div className="bg-card rounded-[var(--radius)] border border-border p-4 flex items-center gap-4">
      <div
        className={cn("w-11 h-11 rounded-full flex items-center justify-center shrink-0", iconBg)}
      >
        {icon}
      </div>
      <div>
        <p className="text-xl font-bold tabular-nums text-foreground">{value}</p>
        <p className="text-xs text-muted-foreground">{label}</p>
      </div>
    </div>
  );
}

function InfoCell({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <p className="text-[10px] uppercase tracking-wide text-muted-foreground font-medium mb-0.5">
        {label}
      </p>
      <p className="text-sm font-semibold text-foreground truncate">{value}</p>
    </div>
  );
}

/**
 * "What did an admin change on this rider, and when" — answerable from the
 * rider's own page rather than only from the global Activity Log.
 *
 * Reads the SAME `audit_log` every other admin state change writes to (there is
 * no second activity table, deliberately: splitting one rider's history across
 * two stores means a reviewer can never answer this question from one place).
 *
 * Polling is OFF here. The global feed's 15 s interval is sized for one screen;
 * an entity-scoped card on every rider page would multiply that against a table
 * that only grows. The operator refreshes when they want to, and any edit made
 * from this app invalidates ["audit-log"] anyway.
 */
function RecentChangesCard({ riderId }: { riderId: string }) {
  const t = useTranslations("admin.riderDetail.recentChanges");
  const tActivity = useTranslations("admin.activity");
  const tCommon = useTranslations("admin.common");

  const { data, isLoading, isError, isFetching, refetch } = useAuditLog(
    { entityType: "rider", entityId: riderId, limit: 20 },
    { refetchInterval: false }
  );
  const items = data?.items ?? [];

  return (
    <Card className="gap-0 py-0">
      <CardHeader className="px-5 py-4 border-b border-border">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <CardTitle className="text-sm font-semibold">{t("title")}</CardTitle>
            <p className="text-xs text-muted-foreground mt-0.5">{t("subtitle")}</p>
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={() => void refetch()}
            disabled={isFetching}
            className="h-8 shrink-0 rounded-[var(--radius-pill)] text-xs px-3"
          >
            <RefreshCw className={cn("h-3.5 w-3.5 me-1.5", isFetching && "animate-spin")} />
            {t("refresh")}
          </Button>
        </div>
      </CardHeader>
      <CardContent className="p-0">
        {isLoading ? (
          <p className="text-center py-8 text-muted-foreground text-sm">{tCommon("loading")}</p>
        ) : isError ? (
          <p className="text-center py-8 text-destructive text-sm">{t("error")}</p>
        ) : items.length === 0 ? (
          <p className="text-center py-8 text-muted-foreground text-sm">{t("empty")}</p>
        ) : (
          <ul className="divide-y divide-border">
            {items.map((item) => (
              <li key={item.id} className="px-5 py-3.5">
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <span className="text-xs font-semibold text-foreground">
                    {item.action.replace(/[._]/g, " ")}
                  </span>
                  <span className="text-[11px] text-muted-foreground">
                    {t("by", {
                      actor: item.actorName || item.actorCode || tActivity("actorUnknown"),
                    })}
                  </span>
                  <span className="ms-auto text-[11px] tabular-nums text-muted-foreground">
                    {formatTenantDateTime(item.occurredAt)}
                  </span>
                </div>
                <AuditFieldDiff
                  className="mt-1.5"
                  before={item.beforeJsonb ?? item.before}
                  after={item.afterJsonb ?? item.after}
                />
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

/**
 * The rider's E-Wallet, wired to the real ledger (wallet-issues #16).
 *
 * BEFORE: the transactions area rendered `t('wallet.noTransactions')`
 * UNCONDITIONALLY — a hardcoded placeholder, not an empty state — while
 * GET /wallet/rider/:riderId was already returning the last 50 rider-POV
 * entries and is already admin-permitted (`riderSelfOrAdmin`). An admin
 * investigating a disputed balance was shown "No transactions yet" for a rider
 * with a full ledger. The "Top Up" button had no onClick at all.
 *
 * NOW: the card reads the wallet through React Query (rule 9 — no fetch from a
 * component), and the button goes somewhere. It deliberately does NOT create a
 * top-up: POST /wallet/topup-requests is a RIDER-scoped action, and having the
 * admin mint requests through it is the same hole that lets a non-rider file
 * one (wallet-issues #12). It opens this rider's slice of the top-up queue,
 * where approval already lives.
 *
 * The hook is called again here rather than drilled in as a prop: it is the
 * same query key as the page's, so React Query serves it from one cache entry
 * and one request.
 */
function RiderWalletCard({
  riderId,
  locale,
  fallbackBalance,
  onTopUp,
}: {
  riderId: string;
  locale: string;
  fallbackBalance?: number | string | null;
  onTopUp: () => void;
}) {
  const t = useTranslations("admin.riderDetail");
  const tCommon = useTranslations("admin.common");

  const { data, isLoading, isError } = useAdminRiderWallet(riderId);

  const currency = data?.currency ?? DEFAULT_CURRENCY;
  const balance = data ? data.balance : (fallbackBalance ?? 0);
  const entries: RiderWalletEntry[] = data?.entries ?? [];

  return (
    <Card className="gap-0 py-0">
      <CardHeader className="px-5 py-4 border-b border-border">
        <div className="flex items-center justify-between">
          <CardTitle className="text-sm font-semibold">{t("wallet.title")}</CardTitle>
          <Button
            size="sm"
            variant="outline"
            onClick={onTopUp}
            className="h-8 rounded-[var(--radius-pill)] text-xs px-3 border-primary text-primary hover:bg-primary/10"
          >
            {t("wallet.topUp")}
          </Button>
        </div>
      </CardHeader>
      <CardContent className="p-5">
        <div className="flex items-center gap-4 mb-4">
          <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
            <Wallet className="h-5 w-5 text-primary" />
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-wide text-muted-foreground font-medium">
              {t("wallet.balance")}
            </p>
            {/* Negative balances are the COMMON case (platform fees debit the
                rider below zero), so the sign must survive formatting. */}
            <p className="text-2xl font-bold text-foreground tabular-nums" dir="ltr">
              {formatMoneyWithCurrency(balance, locale, currency)}
            </p>
          </div>
        </div>
        <Separator className="mb-4" />
        <p className="text-sm font-semibold text-foreground mb-3">{t("wallet.transactions")}</p>

        {isLoading ? (
          <p className="text-xs text-muted-foreground text-center py-4">{tCommon("loading")}</p>
        ) : isError ? (
          <p className="text-xs text-destructive text-center py-4">{t("wallet.loadError")}</p>
        ) : entries.length === 0 ? (
          <p className="text-xs text-muted-foreground text-center py-4">
            {t("wallet.noTransactions")}
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {entries.map((entry) => (
              <li key={entry.id} className="flex items-start justify-between gap-4 py-2.5">
                <div className="min-w-0">
                  {/* `reason` is server-authored DATA (it names the specific
                      event, e.g. which order), not UI copy — the machine key
                      beside it is what a reader matches against the ledger. */}
                  <p className="text-xs text-foreground truncate">
                    {entry.reason ?? entry.eventKey ?? "—"}
                  </p>
                  <p className="text-[10px] text-muted-foreground" dir="ltr">
                    {formatTenantDateTime(entry.occurredAt)}
                    {entry.eventKey ? ` · ${entry.eventKey}` : ""}
                  </p>
                </div>
                <p
                  className={cn(
                    "text-xs font-semibold tabular-nums shrink-0",
                    entry.direction === "credit" ? "text-success" : "text-destructive"
                  )}
                  dir="ltr"
                >
                  {formatLedgerAmount(entry.amount, entry.direction, locale, currency)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function RiderEarningsCard({ riderId, locale }: { riderId: string; locale: string }) {
  const t = useTranslations("admin.riderDetail.earnings");
  const tCommon = useTranslations("admin.common");
  const [activeTab, setActiveTab] = useState<"today" | "weekly" | "monthly" | "custom">("today");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  // Only a COMPLETE, forward range reaches the API. One date alone used to send
  // a half range the server ignores (blank card, no message), and a reversed
  // one came back as zeros that read as "earned nothing". YYYY-MM-DD strings
  // compare correctly as strings.
  const rangeComplete = Boolean(fromDate && toDate);
  const rangeInvalid = rangeComplete && fromDate > toDate;
  const rangeReady = rangeComplete && !rangeInvalid;
  const { data, isLoading, isError } = useRiderEarnings(riderId, {
    from: rangeReady ? fromDate : undefined,
    to: rangeReady ? toDate : undefined,
  });

  const tabs = ["today", "weekly", "monthly", "custom"] as const;

  return (
    <Card className="gap-0 py-0">
      <CardHeader className="px-5 py-4 border-b border-border">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <CardTitle className="text-sm font-semibold">{t("title")}</CardTitle>
          <div className="flex items-center gap-3">
            {activeTab === "custom" && (
              <div className="flex items-center gap-2">
                <input
                  type="date"
                  aria-label={t("fromLabel")}
                  aria-invalid={rangeInvalid || undefined}
                  className={cn(
                    "text-xs border border-input rounded-[var(--radius-pill)] px-3 py-1.5 bg-background text-foreground",
                    rangeInvalid && "border-destructive"
                  )}
                  value={fromDate}
                  max={toDate || undefined}
                  onChange={(e) => setFromDate(e.target.value)}
                />
                <span className="text-muted-foreground text-xs">{t("rangeTo")}</span>
                <input
                  type="date"
                  aria-label={t("toLabel")}
                  aria-invalid={rangeInvalid || undefined}
                  className={cn(
                    "text-xs border border-input rounded-[var(--radius-pill)] px-3 py-1.5 bg-background text-foreground",
                    rangeInvalid && "border-destructive"
                  )}
                  value={toDate}
                  min={fromDate || undefined}
                  onChange={(e) => setToDate(e.target.value)}
                />
              </div>
            )}
            <div className="flex items-center gap-1 bg-muted/50 rounded-[var(--radius-pill)] p-0.5">
              {tabs.map((tab) => (
                <button
                  key={tab}
                  onClick={() => setActiveTab(tab)}
                  className={cn(
                    "text-xs px-3 py-1.5 rounded-[var(--radius-pill)] font-medium transition-colors",
                    activeTab === tab
                      ? "bg-card text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {t(`tabs.${tab}`)}
                </button>
              ))}
            </div>
          </div>
        </div>
      </CardHeader>
      <CardContent className="p-5">
        {activeTab === "custom" && !rangeReady ? (
          <p
            className={cn(
              "text-xs text-center py-4",
              rangeInvalid ? "text-destructive" : "text-muted-foreground"
            )}
          >
            {rangeInvalid ? t("customInvalid") : t("customHint")}
          </p>
        ) : isLoading ? (
          <p className="text-xs text-muted-foreground text-center py-4">{tCommon("loading")}</p>
        ) : isError ? (
          <p className="text-xs text-destructive text-center py-4">{tCommon("error")}</p>
        ) : !data || (activeTab === "custom" && !data.custom) ? null : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-card rounded-[var(--radius)] border border-border p-4">
              <p className="text-xs text-muted-foreground mb-1">{t("gross")}</p>
              <p className="text-xl font-bold tabular-nums" dir="ltr">
                {formatMoneyWithCurrency(data[activeTab]?.gross ?? 0, locale, DEFAULT_CURRENCY)}
              </p>
            </div>
            <div className="bg-card rounded-[var(--radius)] border border-border p-4">
              <p className="text-xs text-muted-foreground mb-1">{t("platformFees")}</p>
              <p className="text-xl font-bold tabular-nums text-destructive" dir="ltr">
                {formatMoneyWithCurrency(
                  data[activeTab]?.platformFees ?? 0,
                  locale,
                  DEFAULT_CURRENCY
                )}
              </p>
            </div>
            <div className="bg-card rounded-[var(--radius)] border border-border p-4">
              <p className="text-xs text-muted-foreground mb-1">{t("net")}</p>
              <p className="text-xl font-bold tabular-nums text-success" dir="ltr">
                {formatMoneyWithCurrency(data[activeTab]?.net ?? 0, locale, DEFAULT_CURRENCY)}
              </p>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function OrderHistoryTable({ orders, empty }: { orders: Order[]; empty: string }) {
  return (
    <div className="overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="text-start">Order #</TableHead>
            <TableHead className="text-start">Customer</TableHead>
            <TableHead className="text-start">Status</TableHead>
            <TableHead className="text-start">Total</TableHead>
            <TableHead className="text-start">Date</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {orders.length === 0 ? (
            <TableRow>
              <TableCell colSpan={5} className="text-center py-8 text-muted-foreground">
                {empty}
              </TableCell>
            </TableRow>
          ) : (
            orders.map((order) => (
              <TableRow key={order.id} className="hover:bg-muted/30">
                <TableCell>
                  <p className="font-mono text-xs font-semibold">{order.orderNumber}</p>
                </TableCell>
                <TableCell>
                  <p className="text-xs font-medium">{order.customerName}</p>
                  <p className="text-[10px] text-muted-foreground">{order.customerAddress}</p>
                </TableCell>
                <TableCell>
                  <OrderStatusBadge order={order} />
                </TableCell>
                <TableCell>
                  <p className="text-xs tabular-nums">
                    {order.currency} {Number(order.orderTotal).toLocaleString()}
                  </p>
                </TableCell>
                <TableCell>
                  <p className="text-xs text-muted-foreground">
                    {formatTenantDate(order.createdAt)}
                  </p>
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </div>
  );
}

// ─── Page ────────────────────────────────────────────────────────────────────

type TabKey = "all" | "active" | "pendingCODs";

export default function RiderDetailPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = use(params);
  const t = useTranslations("admin.riderDetail");
  const tCommon = useTranslations("admin.common");
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<TabKey>("all");
  const [photoOpen, setPhotoOpen] = useState(false);

  const { data: rider, isLoading, isError } = useRiderById(id);
  const photoSrc = resolveMediaUrl(rider?.photoUrl);
  // `loginEmail` lives on the linked User row, so an API that has not shipped the
  // serializer omits it entirely. Undefined is "not served", NOT "no email" —
  // rendering the two the same way is how an operator ends up hunting a login
  // account that exists perfectly well.
  const loginIdentityKnown = rider?.loginEmail !== undefined;
  const { data: ordersData, isLoading: ordersLoading } = useOrdersList({ riderId: id, limit: 50 });
  const orders = ordersData?.orders ?? [];

  // The rider's real money: ledger balance, the last 50 wallet rows, and the
  // registered pending-COD figure — one read, serving the Pending COD tile and
  // the E-Wallet card below it (wallet-issues #14, #16).
  const wallet = useAdminRiderWallet(id);

  // Active/inactive admin toggle. An undefined isActive (legacy rows) is treated
  // as active, so the toggle's first action turns the rider off.
  const updateRider = useUpdateRider();
  const isActive = rider?.isActive !== false;
  function handleToggleActive() {
    if (!rider) return;
    const nextIsActive = rider.isActive === false; // flip current
    updateRider.mutate(
      { id, isActive: nextIsActive },
      {
        onSuccess: () => {
          toast.success(nextIsActive ? t("activatedToast") : t("deactivatedToast"));
        },
        onError: () => {
          toast.error(tCommon("error"));
        },
      }
    );
  }

  const breadcrumbItems = [
    { title: t("breadcrumb.dashboard"), link: `/${locale}/admin` },
    { title: t("breadcrumb.allRiders"), link: `/${locale}/admin/riders` },
    { title: t("breadcrumb.detail"), link: `/${locale}/admin/riders/${id}` },
  ];

  // Derived stats. "Today" is the PKT business day — the same day the rider's
  // own app and the settlement screens count against. `toDateString()` was the
  // viewer's day, so an admin on a UTC laptop saw this card reset five hours
  // late and disagree with the rider standing in front of them.
  const today = tenantTodayYmd();
  const deliveredToday = orders.filter(
    (o) =>
      (o.status === "delivered" || o.status === "cod_settled") &&
      o.deliveredAt &&
      tenantYmd(o.deliveredAt) === today
  ).length;

  const activeOrdersCount = orders.filter((o) => ACTIVE_STATUSES.has(o.status)).length;

  // ─── Pending COD: READ, never derived (3F / wallet-issues #14) ─────────────
  //
  // This tile used to compute its own number right here:
  //
  //     orders.filter(o => o.status === 'delivered' && !o.codSettledAt)
  //           .reduce((s, o) => s + Number(o.orderTotal), 0)
  //
  // Four things were wrong with it, and all four inflated the figure:
  //   • no `paymentType === 'cod'` test — ONLINE-prepaid orders counted as cash;
  //   • no subflow filter — sub-flow B (settled at the vendor counter) counted;
  //   • no `codCollectedAt` test — vendor-direct-pending orders counted, i.e.
  //     cash the rider never touched;
  //   • it summed `orderTotal`, not the accrual amount, so it counted the
  //     platform's fee as the rider's held cash on every non-wallet_billing row.
  // It was also capped by the page's `limit: 50` order fetch, so a busy rider's
  // total silently stopped growing.
  //
  // The number now comes from the server rule shared by every pending-COD
  // surface. `null` while loading/unavailable is rendered as "—" rather than as
  // a confident 0 — "this rider owes nothing" is not something to guess at.
  const codPending = wallet.data ? wallet.data.cod_float : null;
  const walletCurrency = wallet.data?.currency ?? DEFAULT_CURRENCY;

  const initials = rider
    ? rider.fullName
        .split(" ")
        .slice(0, 2)
        .map((n) => n[0])
        .join("")
        .toUpperCase()
    : "—";

  // Tab filtering
  const TAB_KEYS: TabKey[] = ["all", "active", "pendingCODs"];
  const filteredOrders = orders.filter((o) => {
    if (activeTab === "active") return ACTIVE_STATUSES.has(o.status);
    // Same rule as the tile above, via the one admin predicate — the rows in
    // this tab are the orders that make up that number. The looser test here
    // (`delivered && !codSettledAt`) listed prepaid and vendor-direct orders
    // under a total that did not include them.
    if (activeTab === "pendingCODs") return isPendingCodOrder(o);
    return true;
  });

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

      {rider && (
        <>
          {/* Header card */}
          <div className="bg-card rounded-[var(--radius)] border border-border p-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-start gap-4">
                {/* The stored value goes through resolveMediaUrl — it used to be
                    passed RAW into <AvatarImage>, so a relative `/uploads/…` path
                    resolved against the ADMIN's own origin and a localhost-baked
                    absolute URL pointed at a host the browser cannot reach. Both
                    404 in silence and render as the initials fallback, which
                    reads as "the rider has no photo". Clicking opens the same
                    zoomable viewer every KYC document already uses. */}
                {photoSrc ? (
                  <button
                    type="button"
                    onClick={() => setPhotoOpen(true)}
                    aria-label={t("info.viewPhoto")}
                    title={t("info.viewPhoto")}
                    className="shrink-0 cursor-zoom-in rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                  >
                    <Avatar className="size-16">
                      <AvatarImage src={photoSrc} alt={rider.fullName} className="object-cover" />
                      <AvatarFallback className="bg-primary/10 text-primary font-bold text-xl">
                        {initials}
                      </AvatarFallback>
                    </Avatar>
                  </button>
                ) : (
                  <Avatar className="size-16 shrink-0">
                    <AvatarFallback className="bg-primary/10 text-primary font-bold text-xl">
                      {initials}
                    </AvatarFallback>
                  </Avatar>
                )}
                <ImageLightbox
                  open={photoOpen}
                  onOpenChange={setPhotoOpen}
                  src={photoSrc}
                  alt={rider.fullName}
                />
                <div className="min-w-0">
                  <h1 className="text-xl font-bold text-foreground">{rider.fullName}</h1>
                  <p className="text-sm text-muted-foreground mt-0.5">
                    {rider.joinedAt
                      ? t("joinedDate", { date: formatTenantDate(rider.joinedAt) })
                      : rider.phone}
                  </p>
                  {/* THREE independent states, each named. Two of these used to
                      render as bare "Available" / "Active" side by side, so an
                      operator could not tell which switch they had just flipped —
                      and the login-account state (a third thing again) was not
                      shown at all. Never label two of them the same way. */}
                  <div className="flex items-center gap-2 mt-2 flex-wrap">
                    <Badge className="text-[10px] px-2 py-0.5 rounded-full border font-medium bg-success/10 text-[#00AA2F] border-[#00AA2F]/20">
                      {t("badges.duty", { value: rider.availabilityStatus })}
                    </Badge>
                    <Badge
                      className={cn(
                        "text-[10px] px-2 py-0.5 rounded-full border font-medium",
                        isActive
                          ? "bg-[#00AA2F]/10 text-[#00AA2F] border-[#00AA2F]/20"
                          : "bg-destructive/10 text-destructive border-destructive/20"
                      )}
                    >
                      {t("badges.account", {
                        value: isActive ? t("status.active") : t("status.inactive"),
                      })}
                    </Badge>
                    {/* Wallet below 0 — the server blocks go-online and every
                        assign path until a top-up. Server-derived; never read
                        off walletBalance here. */}
                    {rider.walletLocked && (
                      <Badge className="text-[10px] px-2 py-0.5 rounded-full border font-medium bg-destructive/10 text-destructive border-destructive/20">
                        {t("badges.walletLocked")}
                      </Badge>
                    )}
                    {/* `users.status` — whether the LOGIN itself is usable. Only
                        rendered when the API actually serves it; an absent field
                        must not be guessed into a badge that looks authoritative. */}
                    {loginIdentityKnown && (
                      <Badge
                        className={cn(
                          "text-[10px] px-2 py-0.5 rounded-full border font-medium",
                          rider.hasLoginAccount === false || rider.userStatus !== "active"
                            ? "bg-warning/10 text-warning border-warning/20"
                            : "bg-info/10 text-info border-info/20"
                        )}
                      >
                        {t("badges.login", {
                          value:
                            rider.hasLoginAccount === false
                              ? t("info.noLoginAccount")
                              : (rider.userStatus ?? t("info.notAvailable")),
                        })}
                      </Badge>
                    )}
                  </div>

                  {/* Info row */}
                  <div className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
                    <InfoCell label={t("info.phoneNumber")} value={rider.phone} />
                    <InfoCell label={t("info.riderId")} value={rider.code} />
                    {/* The login address, shown as STORED. Without it an operator
                        who resets a password cannot tell the rider what to type,
                        so a working reset still reads as "it didn't work". Never
                        recompute it from the phone — the backend only derives
                        `<digits>@foodgo.app` when Add Rider omitted an email, and
                        legacy rows and new rows derive different addresses. */}
                    <InfoCell
                      label={t("info.email")}
                      value={
                        !loginIdentityKnown
                          ? t("info.notAvailable")
                          : rider.hasLoginAccount === false
                            ? t("info.noLoginAccount")
                            : (rider.loginEmail ?? t("info.notAvailable"))
                      }
                    />
                    <InfoCell
                      label={t("info.lastLogin")}
                      value={
                        !loginIdentityKnown
                          ? t("info.notAvailable")
                          : rider.lastLoginAt
                            ? formatTenantDateTime(rider.lastLoginAt)
                            : t("info.never")
                      }
                    />
                    <InfoCell
                      label={t("info.bike")}
                      value={rider.vehicleType ?? t("info.notAvailable")}
                    />
                    {/* Assigned zones — what the live map's zone filter and
                        zone dispatch read. Edit page changes them. */}
                    <div className="min-w-0">
                      <p className="text-[10px] uppercase tracking-wide text-muted-foreground font-medium mb-0.5">
                        {t("info.zone")}
                      </p>
                      <RiderZoneNames
                        zoneIds={rider.zoneIds}
                        className="text-sm font-semibold text-foreground"
                      />
                    </div>
                    <InfoCell
                      label={t("info.rating")}
                      value={
                        rider.rating != null
                          ? `${rider.rating} (${t("info.trips", { count: rider.totalOrders ?? 0 })})`
                          : t("info.notAvailable")
                      }
                    />
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={updateRider.isPending}
                  onClick={handleToggleActive}
                  className={cn(
                    "h-9 rounded-[var(--radius-pill)] text-xs px-4",
                    isActive
                      ? "border-destructive/40 text-destructive hover:bg-destructive/10"
                      : "border-[#00AA2F]/40 text-[#00AA2F] hover:bg-[#00AA2F]/10"
                  )}
                >
                  {updateRider.isPending ? (
                    <Loader2 className="h-3.5 w-3.5 me-1.5 animate-spin" />
                  ) : (
                    <Power className="h-3.5 w-3.5 me-1.5" />
                  )}
                  {isActive ? t("deactivate") : t("activate")}
                </Button>
                <Button
                  size="sm"
                  className="h-9 rounded-[var(--radius-pill)] text-xs px-4 bg-primary text-primary-foreground hover:bg-primary/90"
                  onClick={() => router.push(`/${locale}/admin/riders/${id}/edit`)}
                >
                  {t("editDetails")}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-9 rounded-[var(--radius-pill)] text-xs px-4 border-primary text-primary hover:bg-primary/10"
                  onClick={() => router.push(`/${locale}/admin/riders/${id}/orders`)}
                >
                  {t("viewOrderHistory")}
                </Button>
              </div>
            </div>
          </div>

          {/* Stat cards + live map */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="space-y-3">
              <StatCard
                label={t("stats.deliveredToday")}
                value={deliveredToday}
                icon={<PackageCheck className="h-5 w-5 text-[#00AA2F]" />}
                iconBg="bg-[#00AA2F]/10"
              />
              <StatCard
                label={t("stats.activeOrders")}
                value={activeOrdersCount}
                icon={<Clock className="h-5 w-5 text-info" />}
                iconBg="bg-info/10"
              />
              {/* Currency + grouping come from the one money formatter and the
                  API's own currency code — never a hardcoded "PKR" in the
                  markup, and never the viewer's browser locale
                  (wallet-issues #23, #21). */}
              <StatCard
                label={t("stats.pendingCOD")}
                value={
                  codPending === null
                    ? "—"
                    : formatMoneyWithCurrency(codPending, locale, walletCurrency)
                }
                icon={<Wallet className="h-5 w-5 text-warning" />}
                iconBg="bg-warning/10"
              />
            </div>

            {/* Live map */}
            <div className="lg:col-span-2">
              <OrderRiderMapLoader
                riderId={id}
                height={200}
                noRiderLabel={t("noRiderLabel")}
                liveLabel={t("liveLabel")}
                connectingLabel={t("connectingLabel")}
              />
            </div>
          </div>

          <RiderEarningsCard riderId={id} locale={locale} />

          {/* E-Wallet card (wallet-issues #16) */}
          <RiderWalletCard
            riderId={id}
            locale={locale}
            /* Shown only until the wallet read resolves — the ledger balance on
               the wallet response is the authority, and falling back to the
               rider row keeps the card from flashing an empty box. */
            fallbackBalance={rider.walletBalance}
            onTopUp={() => router.push(`/${locale}/admin/topup-requests?riderId=${id}`)}
          />

          {/* Go-Online Selfies (#12) */}
          <GoOnlineSelfiesCard riderId={id} />

          {/* Field-level admin change history for THIS rider. */}
          <RecentChangesCard riderId={id} />

          {/* Order history table with tabs */}
          <Card className="gap-0 py-0">
            <CardHeader className="px-5 py-4 border-b border-border">
              <div className="flex items-center justify-between flex-wrap gap-3">
                <CardTitle className="text-sm font-semibold">{t("orderHistory.title")}</CardTitle>
                {/* Tabs */}
                <div className="flex items-center gap-1 bg-muted/50 rounded-[var(--radius-pill)] p-0.5">
                  {TAB_KEYS.map((tab) => (
                    <button
                      key={tab}
                      onClick={() => setActiveTab(tab)}
                      className={cn(
                        "text-xs px-3 py-1.5 rounded-[var(--radius-pill)] font-medium transition-colors",
                        activeTab === tab
                          ? "bg-card text-foreground shadow-sm"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      {t(`tabs.${tab}`)}
                    </button>
                  ))}
                </div>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              {ordersLoading ? (
                <p className="text-center py-8 text-muted-foreground text-sm">
                  {tCommon("loading")}
                </p>
              ) : (
                <OrderHistoryTable orders={filteredOrders} empty={t("orderHistory.empty")} />
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
