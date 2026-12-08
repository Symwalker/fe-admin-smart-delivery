"use client";

import { use, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { ArrowLeft, Search, ExternalLink } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button/button";
import { Input } from "@/components/ui/input";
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
import { OrderStatusBadge } from "@/components/shared/order-badges";
import { useRiderById, useOrdersList, type Order } from "@/hooks/use-foodgo";
import { tenantTodayYmd, tenantYearMonth, tenantYmd } from "@/lib/dates/tenant-time";
import { formatMoneyWithCurrency, DEFAULT_CURRENCY } from "@/lib/money/money";
import { useCurrentLocale } from "@/hooks/use-current-locale";

// ─── Helpers ─────────────────────────────────────────────────────────────────

const COMPLETED_STATUSES = new Set(["delivered", "cod_settled"]);
const RETURN_STATUSES = new Set(["failed_delivery", "returned"]);
const REJECTED_STATUSES = new Set(["cancelled"]);

// Status chip comes from components/shared/order-badges.tsx (VB#7). The status
// SETS above stay — they drive this page's Completed/Return/Rejected tab filter,
// which is a lifecycle question, not a display one.

function relativeTime(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60_000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

type DateRange = "today" | "week" | "month" | null;
const RANGE_LABEL_MAP: Record<"today" | "week" | "month", "today" | "thisWeek" | "thisMonth"> = {
  today: "today",
  week: "thisWeek",
  month: "thisMonth",
};
type TabKey = "all" | "completed" | "return" | "rejected";

/**
 * Client-side day filter for the rider's order list.
 *
 * "Today" and "this month" are PAKISTAN days/months, not the browser's — the
 * same business day the settlement screens and the rider's own app use. This
 * used to compare `d.toDateString()` and `d.getMonth()/getFullYear()`, which is
 * the viewer's calendar: an admin on a UTC laptop looking at the screen at
 * 02:00 PKT saw "Today" resolve to yesterday, and the monthly earnings figure
 * disagreed with the settlement screens for the first five hours of every 1st.
 */
function isInRange(dateStr: string | null, range: DateRange): boolean {
  if (!range || !dateStr) return true;
  if (range === "today") {
    return tenantYmd(dateStr) === tenantTodayYmd();
  }
  if (range === "week") {
    // A rolling 7×24 h window, not a calendar one — a duration, so it is
    // timezone-independent and stays on instants.
    return new Date(dateStr).getTime() >= Date.now() - 7 * 24 * 60 * 60 * 1000;
  }
  if (range === "month") {
    return tenantYearMonth(dateStr) === tenantYearMonth();
  }
  return true;
}

// ─── Stat Card ────────────────────────────────────────────────────────────────

function StatCard({
  label,
  value,
  colorClass,
}: {
  label: string;
  value: string | number;
  colorClass: string;
}) {
  return (
    <div className={cn("rounded-[var(--radius)] border p-4", colorClass)}>
      <p className="text-2xl font-bold tabular-nums">{value}</p>
      <p className="text-xs mt-0.5 opacity-80">{label}</p>
    </div>
  );
}

// ─── Page ────────────────────────────────────────────────────────────────────

export default function RiderOrdersPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = use(params);
  const t = useTranslations("admin.riderOrders");
  const tCommon = useTranslations("admin.common");
  const router = useRouter();

  const [search, setSearch] = useState("");
  const [dateRange, setDateRange] = useState<DateRange>(null);
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [activeTab, setActiveTab] = useState<TabKey>("all");

  const { data: rider } = useRiderById(id);
  const { data: ordersData, isLoading } = useOrdersList({ riderId: id, limit: 200 });
  const allOrders: Order[] = useMemo(() => ordersData?.orders ?? [], [ordersData]);

  const breadcrumbItems = [
    { title: t("breadcrumb.dashboard"), link: `/${locale}/admin` },
    { title: t("breadcrumb.allRiders"), link: `/${locale}/admin/riders` },
    { title: t("breadcrumb.detail"), link: `/${locale}/admin/riders/${id}` },
    { title: t("breadcrumb.orders"), link: `/${locale}/admin/riders/${id}/orders` },
  ];

  // Derived aggregates
  const totalEarning = allOrders
    .filter((o) => COMPLETED_STATUSES.has(o.status))
    .reduce((sum, o) => sum + Number(o.deliveryCharge), 0);
  const completedCount = allOrders.filter((o) => COMPLETED_STATUSES.has(o.status)).length;
  const returnCount = allOrders.filter((o) => RETURN_STATUSES.has(o.status)).length;
  const rejectedCount = allOrders.filter((o) => REJECTED_STATUSES.has(o.status)).length;

  // Filtered orders
  const filtered = useMemo(() => {
    return allOrders.filter((o) => {
      // Tab filter
      if (activeTab === "completed" && !COMPLETED_STATUSES.has(o.status)) return false;
      if (activeTab === "return" && !RETURN_STATUSES.has(o.status)) return false;
      if (activeTab === "rejected" && !REJECTED_STATUSES.has(o.status)) return false;

      // Date range toggle
      if (dateRange && !isInRange(o.updatedAt, dateRange)) return false;

      // Custom date range
      if (fromDate) {
        const from = new Date(fromDate);
        if (new Date(o.updatedAt) < from) return false;
      }
      if (toDate) {
        const to = new Date(toDate);
        to.setHours(23, 59, 59, 999);
        if (new Date(o.updatedAt) > to) return false;
      }

      // Search
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          o.orderNumber.toLowerCase().includes(q) ||
          o.customerAddress.toLowerCase().includes(q) ||
          o.status.toLowerCase().includes(q)
        );
      }

      return true;
    });
  }, [allOrders, activeTab, dateRange, fromDate, toDate, search]);

  const TAB_KEYS: TabKey[] = ["all", "completed", "return", "rejected"];
  const RANGE_KEYS = ["today", "week", "month"] as const;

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

      <h1 className="text-xl font-bold text-foreground">
        {t("title")}
        {rider && (
          <span className="text-base font-normal text-muted-foreground ms-2">
            — {rider.fullName}
          </span>
        )}
      </h1>

      {/* Stat cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard
          label={t("stats.totalEarning")}
          value={formatMoneyWithCurrency(totalEarning, locale, DEFAULT_CURRENCY)}
          colorClass="bg-blue-500/10 text-blue-700 border-blue-500/20 dark:text-blue-400"
        />
        <StatCard
          label={t("stats.completed")}
          value={completedCount}
          colorClass="bg-[#00AA2F]/10 text-[#00AA2F] border-[#00AA2F]/20"
        />
        <StatCard
          label={t("stats.return")}
          value={returnCount}
          colorClass="bg-amber-500/10 text-amber-600 border-amber-500/20"
        />
        <StatCard
          label={t("stats.rejected")}
          value={rejectedCount}
          colorClass="bg-destructive/10 text-destructive border-destructive/20"
        />
      </div>

      {/* Filter bar */}
      <div className="flex flex-wrap items-center gap-3">
        {/* Search */}
        <div className="relative flex-1 min-w-52">
          <Search className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
          <Input
            className="ps-9 bg-background"
            placeholder={t("search")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        {/* Quick range toggles */}
        <div className="flex items-center gap-1 bg-muted/50 rounded-[var(--radius-pill)] p-0.5">
          {RANGE_KEYS.map((r) => (
            <button
              key={r}
              onClick={() => setDateRange((prev) => (prev === r ? null : r))}
              className={cn(
                "text-xs px-3 py-1.5 rounded-[var(--radius-pill)] font-medium transition-colors",
                dateRange === r
                  ? "bg-card text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              {t(RANGE_LABEL_MAP[r])}
            </button>
          ))}
        </div>

        {/* Custom date range */}
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground">{t("from")}</span>
          <Input
            type="date"
            className="w-36 bg-background text-xs"
            value={fromDate}
            onChange={(e) => {
              setFromDate(e.target.value);
              setDateRange(null);
            }}
          />
          <span className="text-xs text-muted-foreground">{t("to")}</span>
          <Input
            type="date"
            className="w-36 bg-background text-xs"
            value={toDate}
            onChange={(e) => {
              setToDate(e.target.value);
              setDateRange(null);
            }}
          />
        </div>
      </div>

      {/* Table with tabs */}
      <Card className="gap-0 py-0">
        <CardHeader className="px-5 py-4 border-b border-border">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <CardTitle className="text-sm font-semibold">{t("title")}</CardTitle>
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
          {isLoading ? (
            <p className="text-center py-8 text-muted-foreground text-sm">{tCommon("loading")}</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="text-start">{t("columns.order")}</TableHead>
                    <TableHead className="text-start">{t("columns.deliveryLocation")}</TableHead>
                    <TableHead className="text-start">{t("columns.status")}</TableHead>
                    <TableHead className="text-start">{t("columns.deliveryFees")}</TableHead>
                    <TableHead className="text-end">{t("columns.action")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.length === 0 ? (
                    <TableRow>
                      <TableCell
                        colSpan={5}
                        className="text-center py-10 text-muted-foreground text-sm"
                      >
                        {t("empty")}
                      </TableCell>
                    </TableRow>
                  ) : (
                    filtered.map((order) => (
                      <TableRow key={order.id} className="hover:bg-muted/30">
                        <TableCell>
                          <p className="font-mono text-xs font-semibold">{order.orderNumber}</p>
                          <p className="text-[10px] text-muted-foreground mt-0.5">
                            {t("lastUpdated", { time: relativeTime(order.updatedAt) })}
                          </p>
                        </TableCell>
                        <TableCell>
                          <p className="text-xs text-foreground max-w-48 truncate">
                            {order.customerAddress}
                          </p>
                        </TableCell>
                        <TableCell>
                          <OrderStatusBadge order={order} />
                        </TableCell>
                        <TableCell>
                          <p className="text-xs tabular-nums font-medium">
                            {order.currency} {Number(order.deliveryCharge).toLocaleString()}
                          </p>
                        </TableCell>
                        <TableCell className="text-end">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7"
                            aria-label={t("viewOrder")}
                            onClick={() => router.push(`/${locale}/admin/orders/${order.id}`)}
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
