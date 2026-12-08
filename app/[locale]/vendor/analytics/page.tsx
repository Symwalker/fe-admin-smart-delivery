"use client";

// Vendor owner analytics dashboard (owner-only). Phase-6 #15.
// Cards: total sales / orders / returns / new-vs-repeat customers.
// Tables: sales byBranch, orders byBranch, returns byBranch.
// Trend: month-over-month (current vs previous) with delta %.
// Date range defaults to this month. The vendor layout already redirects
// sub-users away; a 403 here is also handled gracefully.
// RTL-safe; money/number columns stay dir="ltr".

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import {
  BarChart3,
  DollarSign,
  ShoppingBag,
  Undo2,
  Users,
  TrendingUp,
  TrendingDown,
} from "lucide-react";
import { Button } from "@/components/ui/button/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/tailwindUtils/utils";
import {
  useVendorAnalyticsSummary,
  useVendorAnalyticsTrend,
  type AnalyticsRange,
} from "@/hooks/use-vendor-analytics";
import { tenantMonthBoundsYmd, tenantTodayYmd } from "@/lib/dates/tenant-time";

// ── Helpers ──────────────────────────────────────────────────────────────────

/**
 * First and last day of the current PKT month.
 *
 * It used to derive the bounds from a browser `Date` and stringify them with
 * `toISOString().slice(0, 10)` — the UTC day — so "this month" was the browser's
 * month rendered through UTC. On any machine east of UTC the first of the month
 * fell back to the last of the previous one, and on the 1st in Pakistan the
 * default range opened on the wrong month entirely. The backend's own default
 * already resolves the month in PKT (vendorAnalytics.service.js defaultRange →
 * startOfTenantMonth), so client and server disagreed about which month "this
 * month" is; going through the tenant-time owner makes them agree.
 */
function currentMonthRange(): AnalyticsRange {
  return tenantMonthBoundsYmd(tenantTodayYmd());
}

/** Format a 2dp money string with grouping. Falls back to the raw value. */
function formatMoney(value: string): string {
  const n = Number(value);
  if (!Number.isFinite(n)) return value;
  return n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function isForbidden(error: unknown): boolean {
  return (error as { response?: { status?: number } })?.response?.status === 403;
}

export default function VendorAnalyticsPage() {
  const t = useTranslations("vendor.analytics");

  const defaultRange = useMemo(currentMonthRange, []);
  // Draft = what's in the date inputs; range = what's actually queried.
  const [draft, setDraft] = useState<AnalyticsRange>(defaultRange);
  const [range, setRange] = useState<AnalyticsRange>(defaultRange);

  const summaryQuery = useVendorAnalyticsSummary(range);
  const trendQuery = useVendorAnalyticsTrend();

  const summary = summaryQuery.data;

  if (isForbidden(summaryQuery.error)) {
    return (
      <div className="space-y-5">
        <Header t={t} />
        <p className="text-sm text-destructive bg-destructive/10 border border-destructive/20 rounded-[var(--radius)] px-4 py-3">
          {t("forbidden")}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <Header t={t} />

      {/* Date range */}
      <div className="flex flex-wrap items-end gap-3 bg-card rounded-[var(--radius)] border border-border p-4">
        <div className="space-y-1.5">
          <Label htmlFor="range-from" className="text-xs font-medium">
            {t("range.from")}
          </Label>
          <Input
            id="range-from"
            type="date"
            dir="ltr"
            value={draft.from}
            className="tabular-nums"
            onChange={(e) => setDraft((d) => ({ ...d, from: e.target.value }))}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="range-to" className="text-xs font-medium">
            {t("range.to")}
          </Label>
          <Input
            id="range-to"
            type="date"
            dir="ltr"
            value={draft.to}
            className="tabular-nums"
            onChange={(e) => setDraft((d) => ({ ...d, to: e.target.value }))}
          />
        </div>
        <Button
          onClick={() => setRange(draft)}
          className="rounded-[var(--radius-pill)] bg-primary text-primary-foreground hover:bg-primary/90"
        >
          {t("range.apply")}
        </Button>
        <Button
          variant="outline"
          onClick={() => {
            const next = currentMonthRange();
            setDraft(next);
            setRange(next);
          }}
          className="rounded-[var(--radius-pill)]"
        >
          {t("range.thisMonth")}
        </Button>
      </div>

      {summaryQuery.isLoading ? (
        <p className="text-sm text-muted-foreground py-8 text-center">{t("loading")}</p>
      ) : summaryQuery.isError ? (
        <p className="text-sm text-destructive py-8 text-center">{t("error")}</p>
      ) : summary ? (
        <>
          {/* Summary cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              icon={<DollarSign className="h-4 w-4" />}
              label={t("cards.totalSales")}
              value={formatMoney(summary.sales.total)}
              numeric
            />
            <StatCard
              icon={<ShoppingBag className="h-4 w-4" />}
              label={t("cards.totalOrders")}
              value={summary.orders.total.toLocaleString()}
              numeric
            />
            <StatCard
              icon={<Undo2 className="h-4 w-4" />}
              label={t("cards.totalReturns")}
              value={summary.returns.total.toLocaleString()}
              numeric
            />
            <StatCard
              icon={<Users className="h-4 w-4" />}
              label={t("cards.repeatRate")}
              value={`${summary.customers.repeatRatePct.toFixed(1)}%`}
              numeric
              sub={`${t("customers.new")}: ${summary.customers.new} · ${t("customers.repeat")}: ${summary.customers.repeat}`}
            />
          </div>

          {/* Trend block */}
          <TrendBlock t={t} query={trendQuery} />

          {/* Sales by branch */}
          <SectionTable
            title={t("sales.title")}
            empty={t("sales.empty")}
            isEmpty={summary.sales.byBranch.length === 0}
            head={
              <TableRow>
                <TableHead className="text-start">{t("sales.columns.branch")}</TableHead>
                <TableHead className="text-start">{t("sales.columns.zone")}</TableHead>
                <TableHead className="text-end">{t("sales.columns.sales")}</TableHead>
                <TableHead className="text-end">{t("sales.columns.orders")}</TableHead>
              </TableRow>
            }
            colSpan={4}
          >
            {summary.sales.byBranch.map((b) => (
              <TableRow key={b.branchId} className="hover:bg-muted/30">
                <TableCell className="text-sm font-medium">{b.branchName}</TableCell>
                <TableCell className="text-sm text-muted-foreground">{b.zoneName}</TableCell>
                <TableCell className="text-end text-sm tabular-nums" dir="ltr">
                  {formatMoney(b.sales)}
                </TableCell>
                <TableCell className="text-end text-sm tabular-nums" dir="ltr">
                  {b.orders.toLocaleString()}
                </TableCell>
              </TableRow>
            ))}
          </SectionTable>

          {/* Orders by branch */}
          <SectionTable
            title={t("orders.title")}
            empty={t("orders.empty")}
            isEmpty={summary.orders.byBranch.length === 0}
            head={
              <TableRow>
                <TableHead className="text-start">{t("orders.columns.branch")}</TableHead>
                <TableHead className="text-end">{t("orders.columns.orders")}</TableHead>
                <TableHead className="text-end">{t("orders.columns.delivered")}</TableHead>
              </TableRow>
            }
            colSpan={3}
          >
            {summary.orders.byBranch.map((b) => (
              <TableRow key={b.branchId} className="hover:bg-muted/30">
                <TableCell className="text-sm font-medium">{b.branchName}</TableCell>
                <TableCell className="text-end text-sm tabular-nums" dir="ltr">
                  {b.orders.toLocaleString()}
                </TableCell>
                <TableCell className="text-end text-sm tabular-nums" dir="ltr">
                  {b.delivered.toLocaleString()}
                </TableCell>
              </TableRow>
            ))}
          </SectionTable>

          {/* Returns by branch */}
          <SectionTable
            title={t("returns.title")}
            empty={t("returns.empty")}
            isEmpty={summary.returns.byBranch.length === 0}
            head={
              <TableRow>
                <TableHead className="text-start">{t("returns.columns.branch")}</TableHead>
                <TableHead className="text-end">{t("returns.columns.returns")}</TableHead>
              </TableRow>
            }
            colSpan={2}
          >
            {summary.returns.byBranch.map((b) => (
              <TableRow key={b.branchId} className="hover:bg-muted/30">
                <TableCell className="text-sm font-medium">{b.branchName}</TableCell>
                <TableCell className="text-end text-sm tabular-nums" dir="ltr">
                  {b.returns.toLocaleString()}
                </TableCell>
              </TableRow>
            ))}
          </SectionTable>
        </>
      ) : null}
    </div>
  );
}

// ── Sub-components ─────────────────────────────────────────────────────────────

function Header({ t }: { t: ReturnType<typeof useTranslations<"vendor.analytics">> }) {
  return (
    <div className="space-y-1">
      <div className="flex items-center gap-2">
        <BarChart3 className="h-5 w-5 text-primary shrink-0" />
        <h1 className="text-xl font-bold text-foreground">{t("title")}</h1>
      </div>
      <p className="text-sm text-muted-foreground">{t("description")}</p>
    </div>
  );
}

function StatCard({
  icon,
  label,
  value,
  sub,
  numeric,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  sub?: string;
  numeric?: boolean;
}) {
  return (
    <Card className="gap-0 py-0">
      <CardContent className="p-4 space-y-1">
        <div className="flex items-center gap-2 text-muted-foreground">
          <span className="shrink-0">{icon}</span>
          <span className="text-xs font-medium">{label}</span>
        </div>
        <p
          className={cn("text-2xl font-bold text-foreground", numeric && "tabular-nums")}
          dir={numeric ? "ltr" : undefined}
        >
          {value}
        </p>
        {sub && <p className="text-xs text-muted-foreground">{sub}</p>}
      </CardContent>
    </Card>
  );
}

function SectionTable({
  title,
  empty,
  isEmpty,
  head,
  colSpan,
  children,
}: {
  title: string;
  empty: string;
  isEmpty: boolean;
  head: React.ReactNode;
  colSpan: number;
  children: React.ReactNode;
}) {
  return (
    <div className="bg-card rounded-[var(--radius)] border border-border overflow-hidden">
      <div className="px-6 py-3 border-b border-border">
        <h2 className="text-sm font-semibold text-foreground">{title}</h2>
      </div>
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>{head}</TableHeader>
          <TableBody>
            {isEmpty ? (
              <TableRow>
                <TableCell colSpan={colSpan} className="text-center py-8 text-muted-foreground">
                  {empty}
                </TableCell>
              </TableRow>
            ) : (
              children
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

function TrendBlock({
  t,
  query,
}: {
  t: ReturnType<typeof useTranslations<"vendor.analytics">>;
  query: ReturnType<typeof useVendorAnalyticsTrend>;
}) {
  const trend = query.data;

  return (
    <Card className="gap-0 py-0">
      <CardHeader className="px-6 py-3 border-b border-border">
        <CardTitle className="text-sm font-semibold">{t("trend.title")}</CardTitle>
      </CardHeader>
      <CardContent className="p-6">
        {query.isLoading ? (
          <p className="text-sm text-muted-foreground">{t("loading")}</p>
        ) : query.isError || !trend ? (
          <p className="text-sm text-muted-foreground">{t("trend.noData")}</p>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <TrendMetric
              label={t("trend.sales")}
              current={Number(trend.current.sales).toLocaleString(undefined, {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}
              previous={Number(trend.previous.sales).toLocaleString(undefined, {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}
              deltaPct={trend.salesDeltaPct}
              currentLabel={trend.current.monthLabel}
              previousLabel={trend.previous.monthLabel}
              t={t}
            />
            <TrendMetric
              label={t("trend.orders")}
              current={trend.current.orders.toLocaleString()}
              previous={trend.previous.orders.toLocaleString()}
              deltaPct={trend.ordersDeltaPct}
              currentLabel={trend.current.monthLabel}
              previousLabel={trend.previous.monthLabel}
              t={t}
            />
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function TrendMetric({
  label,
  current,
  previous,
  deltaPct,
  currentLabel,
  previousLabel,
  t,
}: {
  label: string;
  current: string;
  previous: string;
  deltaPct: number;
  currentLabel: string;
  previousLabel: string;
  t: ReturnType<typeof useTranslations<"vendor.analytics">>;
}) {
  const up = deltaPct >= 0;
  return (
    <div className="rounded-[var(--radius)] border border-border p-4 space-y-2">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <div className="flex items-baseline gap-2">
        <span className="text-2xl font-bold text-foreground tabular-nums" dir="ltr">
          {current}
        </span>
        <span
          className={cn(
            "inline-flex items-center gap-0.5 text-xs font-semibold tabular-nums",
            up ? "text-green-600 dark:text-green-400" : "text-destructive"
          )}
          dir="ltr"
        >
          {up ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}
          {up ? "+" : ""}
          {deltaPct.toFixed(1)}%
        </span>
      </div>
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>
          {t("trend.current")} ({currentLabel})
        </span>
      </div>
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>
          {t("trend.previous")} ({previousLabel})
        </span>
        <span className="tabular-nums" dir="ltr">
          {previous}
        </span>
      </div>
    </div>
  );
}
