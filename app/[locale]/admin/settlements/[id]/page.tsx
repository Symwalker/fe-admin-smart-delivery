"use client";

import { use, useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { ArrowLeft, Copy, Receipt, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { RevealPinDialog } from "@/components/settlement/reveal-pin-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Breadcrumbs } from "@/components/shared/breadcrumbs";
import { cn } from "@/lib/tailwindUtils/utils";
import { OrderStatusBadge, SettlementSourceTag } from "@/components/shared/order-badges";
import { useSettlement, type SettlementOrder } from "@/hooks/use-foodgo";
import { formatMoneyWithCurrency, DEFAULT_CURRENCY } from "@/lib/money/money";
import { useCurrentLocale } from "@/hooks/use-current-locale";

// ─── Helpers ──────────────────────────────────────────────────────────────────

function settlementStatusClass(status: string): string {
  switch (status) {
    case "active":
      return "bg-success/10 text-success border-success/20";
    case "used":
      return "bg-info/10 text-info border-info/20";
    case "expired":
      return "bg-destructive/10 text-destructive border-destructive/20";
    default:
      return "bg-muted/20 text-muted-foreground border-border";
  }
}

// Order status chip comes from components/shared/order-badges.tsx (VB#7).
// `settlementStatusClass` above stays: a PIN's active/used/expired lifecycle is
// a different entity from an order's status.

// ─── Expiry countdown (live minutes) ─────────────────────────────────────────

function ExpiryInfo({ expiresAt, expiredLabel }: { expiresAt: string; expiredLabel: string }) {
  const expiresDate = new Date(expiresAt);
  const now = new Date();
  const isExpired = expiresDate < now;

  if (isExpired) {
    return <span className="text-sm font-semibold text-destructive">{expiredLabel}</span>;
  }

  const diffMs = expiresDate.getTime() - now.getTime();
  const diffMins = Math.max(0, Math.floor(diffMs / 60_000));
  const diffHrs = Math.floor(diffMins / 60);
  const diffDays = Math.floor(diffHrs / 24);

  let label: string;
  if (diffDays > 0) {
    label = `${diffDays}d ${diffHrs % 24}h`;
  } else if (diffHrs > 0) {
    label = `${diffHrs}h ${diffMins % 60}m`;
  } else {
    label = `${diffMins}m`;
  }

  return (
    <span
      className={cn("text-sm font-semibold", diffMins < 30 ? "text-warning" : "text-foreground")}
    >
      {label}
    </span>
  );
}

// ─── PIN Block ────────────────────────────────────────────────────────────────

function PinBlock({
  pin,
  pinMasked,
  pinEventId,
  total,
  settleTo,
  settlementMode,
  status,
  expiresAt,
  orderCount,
  t,
}: {
  pin: string | null;
  pinMasked?: boolean;
  pinEventId: string;
  total: string;
  settleTo: "vendor" | "admin";
  settlementMode?: "cash" | "vendor_direct" | null;
  status: string;
  expiresAt: string;
  orderCount: number;
  t: ReturnType<typeof useTranslations>;
}) {
  const locale = useCurrentLocale();
  const [revealDialogOpen, setRevealDialogOpen] = useState(false);
  const [revealedPin, setRevealedPin] = useState<string | null>(null);
  const tReveal = useTranslations("admin.orderDetail.settlementPin");

  const accent = "hsl(var(--primary))";
  const borderStyle = { borderColor: `color-mix(in srgb, ${accent} 30%, transparent)` };
  const bgStyle = { backgroundColor: `color-mix(in srgb, ${accent} 5%, transparent)` };
  const headerBorderStyle = { borderColor: `color-mix(in srgb, ${accent} 20%, transparent)` };
  const promptBgStyle = { backgroundColor: `color-mix(in srgb, ${accent} 10%, transparent)` };
  const promptBorderStyle = { borderColor: `color-mix(in srgb, ${accent} 20%, transparent)` };

  // The effective PIN to display: prefer the locally-revealed value; otherwise use the raw
  // value from the API (null when masked, non-null for settle_with_admin / vendor view).
  const effectivePin = revealedPin ?? pin;
  const isCurrentlyMasked = pinMasked === true && revealedPin === null;

  function handleCopy() {
    if (!effectivePin) return;
    void navigator.clipboard.writeText(effectivePin);
    toast.success(t("pinCopied"));
  }

  const settleToLabel = settleTo === "vendor" ? t("settleToVendor") : t("settleToAdmin");

  return (
    <>
      <Card className="gap-0 py-0 border-2" style={{ ...borderStyle, ...bgStyle }}>
        <CardHeader className="px-5 py-4 border-b" style={headerBorderStyle}>
          <CardTitle
            className="text-sm font-semibold flex items-center gap-2"
            style={{ color: accent }}
          >
            <Receipt className="h-4 w-4 shrink-0" />
            {t("title")}
          </CardTitle>
        </CardHeader>

        <CardContent className="p-5 space-y-4">
          {/* PIN display + copy / reveal */}
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-[10px] uppercase tracking-wide text-muted-foreground font-medium mb-1">
                {t("pin")}
              </p>
              {isCurrentlyMasked ? (
                <div className="flex items-center gap-2 text-muted-foreground">
                  <ShieldAlert className="h-5 w-5 shrink-0" />
                  <p className="text-2xl font-mono font-bold tracking-[0.3em] select-none">
                    {tReveal("masked")}
                  </p>
                </div>
              ) : effectivePin ? (
                <p className="text-4xl font-mono font-bold tracking-[0.3em] text-foreground ltr:text-left rtl:text-right">
                  {effectivePin}
                </p>
              ) : (
                <div className="flex items-center gap-2 text-muted-foreground">
                  <ShieldAlert className="h-5 w-5 shrink-0" />
                  <p className="text-sm font-medium">{t("pinHidden")}</p>
                </div>
              )}
            </div>
            {isCurrentlyMasked ? (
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
            ) : effectivePin ? (
              <Button
                variant="outline"
                size="icon"
                onClick={handleCopy}
                className="h-10 w-10 rounded-full shrink-0"
                style={{ borderColor: `color-mix(in srgb, ${accent} 30%, transparent)` }}
                aria-label={t("pinCopyAriaLabel")}
              >
                <Copy className="h-4 w-4" style={{ color: accent }} />
              </Button>
            ) : null}
          </div>

          {/* Meta grid: orders / total / settle-to / status / expires */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="bg-background rounded-[var(--radius)] border border-border p-2 text-center">
              <p className="text-[10px] uppercase tracking-wide text-muted-foreground font-medium">
                {t("columns.orders")}
              </p>
              <p className="text-sm font-bold text-foreground mt-0.5">{orderCount}</p>
            </div>
            <div className="bg-background rounded-[var(--radius)] border border-border p-2 text-center">
              <p className="text-[10px] uppercase tracking-wide text-muted-foreground font-medium">
                {t("detail.totalLabel")}
              </p>
              <p className="text-sm font-bold text-foreground mt-0.5 tabular-nums">
                {formatMoneyWithCurrency(total, locale, DEFAULT_CURRENCY)}
              </p>
            </div>
            <div className="bg-background rounded-[var(--radius)] border border-border p-2 text-center">
              <p className="text-[10px] uppercase tracking-wide text-muted-foreground font-medium">
                {t("detail.settleToLabel")}
              </p>
              <p className="text-sm font-bold text-foreground mt-0.5">{settleToLabel}</p>
              {settlementMode === "vendor_direct" && (
                <Badge className="mt-1 text-[10px] px-2 py-0.5 rounded-full border font-medium bg-success/10 text-success border-success/20">
                  {t("directPayment")}
                </Badge>
              )}
            </div>
            <div className="bg-background rounded-[var(--radius)] border border-border p-2 text-center">
              <p className="text-[10px] uppercase tracking-wide text-muted-foreground font-medium">
                {t("columns.expires")}
              </p>
              <div className="mt-0.5">
                <ExpiryInfo expiresAt={expiresAt} expiredLabel={t("expired")} />
              </div>
            </div>
          </div>

          {/* Status badge */}
          <div className="flex items-center gap-2">
            <span className="text-[10px] uppercase tracking-wide text-muted-foreground font-medium">
              {t("detail.statusLabel")}
            </span>
            <Badge
              className={cn(
                "text-[10px] px-2 py-0.5 rounded-full border font-medium capitalize",
                settlementStatusClass(status)
              )}
            >
              {status}
            </Badge>
          </div>

          {/* Prompt box — only shown when PIN is visible */}
          {effectivePin && (
            <div
              className="p-3 rounded-[var(--radius)]"
              style={{ ...promptBgStyle, ...promptBorderStyle, borderWidth: 1 }}
            >
              <p className="text-xs leading-relaxed" style={{ color: accent }}>
                {t("detail.pinPrompt")}
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Reveal dialog — renders outside the card to avoid z-index issues */}
      <RevealPinDialog
        open={revealDialogOpen}
        onOpenChange={setRevealDialogOpen}
        pinEventId={pinEventId}
        onRevealed={(p) => {
          setRevealedPin(p);
          setRevealDialogOpen(false);
        }}
      />
    </>
  );
}

// ─── Orders table ─────────────────────────────────────────────────────────────

function OrdersTable({
  orders,
  t,
}: {
  orders: SettlementOrder[];
  t: ReturnType<typeof useTranslations>;
}) {
  const locale = useCurrentLocale();
  return (
    <Card className="gap-0 py-0">
      <CardHeader className="px-5 py-4 border-b border-border">
        <CardTitle className="text-sm font-semibold flex items-center gap-2">
          <Receipt className="h-4 w-4 text-primary" />
          {t("ordersInSettlement")}
          <span className="ms-auto text-xs font-normal text-muted-foreground">{orders.length}</span>
        </CardTitle>
      </CardHeader>
      <CardContent className="p-0">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="text-start ps-5">{t("orderColumns.orderNumber")}</TableHead>
                <TableHead className="text-start">{t("orderColumns.customer")}</TableHead>
                <TableHead className="text-start">{t("orderColumns.vendor")}</TableHead>
                <TableHead className="text-start">{t("orderColumns.amount")}</TableHead>
                <TableHead className="text-start">{t("orderColumns.status")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {orders.map((order) => (
                <TableRow key={order.id} className="hover:bg-muted/20">
                  <TableCell className="ps-5">
                    <p className="font-mono text-xs font-semibold">{order.orderNumber}</p>
                  </TableCell>
                  <TableCell>
                    <div>
                      <p className="text-xs font-medium">{order.customerName}</p>
                      <p className="text-xs text-muted-foreground truncate max-w-[200px]">
                        {order.customerAddress}
                      </p>
                    </div>
                  </TableCell>
                  <TableCell>
                    <p className="text-xs font-medium">{order.vendorName}</p>
                  </TableCell>
                  <TableCell>
                    <p className="text-xs font-semibold tabular-nums">
                      {formatMoneyWithCurrency(order.amount, locale, DEFAULT_CURRENCY)}
                    </p>
                  </TableCell>
                  <TableCell>
                    <div className="space-y-1">
                      <OrderStatusBadge order={order} />
                      {/* VB#4 — these rows ARE settlements, so the source tag always applies. */}
                      <SettlementSourceTag order={order} force />
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>

        {/* Total footer row */}
        <div className="flex items-center justify-between px-5 py-3 border-t border-border bg-muted/10">
          <p className="text-xs font-semibold text-foreground">
            {orders.length} {orders.length === 1 ? "order" : "orders"}
          </p>
          <p className="text-sm font-bold text-foreground tabular-nums">
            {formatMoneyWithCurrency(orders.reduce((sum, o) => sum + Number(o.amount), 0), locale, DEFAULT_CURRENCY)}
          </p>
        </div>
      </CardContent>
    </Card>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function SettlementDetailPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = use(params);
  const t = useTranslations("admin.settlements");
  const tCommon = useTranslations("admin.common");
  const router = useRouter();

  const { data: settlement, isLoading, isError } = useSettlement(id);

  const breadcrumbItems = [
    { title: t("breadcrumb.dashboard"), link: `/${locale}/admin` },
    { title: t("breadcrumb.list"), link: `/${locale}/admin/settlements` },
    { title: t("breadcrumb.detail"), link: `/${locale}/admin/settlements/${id}` },
  ];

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

      {/* Loading */}
      {isLoading && (
        <div className="flex items-center justify-center py-20 text-muted-foreground">
          {tCommon("loading")}
        </div>
      )}

      {/* Error */}
      {isError && (
        <div className="flex items-center justify-center py-20 text-destructive">
          {t("loadError")}
        </div>
      )}

      {settlement && (
        <>
          {/* Rider + Vendor header row */}
          <div className="flex flex-wrap items-center gap-4 text-sm">
            {settlement.riderName && (
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] uppercase tracking-wide text-muted-foreground font-medium">
                  {t("detail.riderLabel")}
                </span>
                <span className="font-semibold text-foreground">{settlement.riderName}</span>
              </div>
            )}
            {settlement.vendorName && (
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] uppercase tracking-wide text-muted-foreground font-medium">
                  {t("detail.vendorLabel")}
                </span>
                <span className="font-semibold text-foreground">{settlement.vendorName}</span>
              </div>
            )}
          </div>

          {/* PIN block */}
          <PinBlock
            pin={settlement.pin}
            pinMasked={settlement.pinMasked}
            pinEventId={settlement.pinEventId}
            total={settlement.total}
            settleTo={settlement.settleTo}
            settlementMode={settlement.settlementMode}
            status={settlement.status}
            expiresAt={settlement.expiresAt}
            orderCount={settlement.orderCount}
            t={t}
          />

          {/* Orders table */}
          {settlement.orders.length > 0 && <OrdersTable orders={settlement.orders} t={t} />}
        </>
      )}
    </div>
  );
}
