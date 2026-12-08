"use client";

import { useTranslations } from "next-intl";
import { Plus, Search, AlertCircle, Filter, Layers, User, MessageCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button/button";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  OrderPaymentBadge,
  OrderStatusBadge,
  SettlementSourceTag,
  useLifecycleStatusLabel,
} from "@/components/shared/order-badges";
import { useCurrentLocale } from "@/hooks/use-current-locale";
import { useVendorOrdersPaged, type VendorOrder } from "@/hooks/use-vendor";
import { useDebounce } from "@/hooks/use-debounce";
import { LoadMore } from "@/components/shared/load-more";
import { flattenPages } from "@/lib/query/paged";
import { useVendorBranchScope } from "@/contexts/branch-context";
import { useVendorDashboardStats } from "@/hooks/use-vendor";
import { formatTenantDate } from "@/lib/dates/tenant-time";
import { ORDER_STATUS_FILTERS } from "@/lib/orders/status-filters";

// ─── Helpers (mirroring admin/orders style) ──────────────────────────────────
//
// Status + payment chips come from components/shared/order-badges.tsx (VB#7).
// This file used to carry byte-identical copies of the admin page's
// orderStatusColor()/formatOrderStatus(), which is exactly how the two portals
// drifted: raw statuses, Title-Cased English, and a raw `paymentType` string
// that printed "COD" on an online order.

// ─── Stat card ───────────────────────────────────────────────────────────────

function StatCard({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="bg-card rounded-[var(--radius)] border border-border p-4 flex flex-col gap-1">
      <p className="text-2xl font-bold text-foreground tabular-nums">{value}</p>
      <p className="text-xs text-muted-foreground">{label}</p>
    </div>
  );
}

// ─── Status options (mirrors admin/orders page) ───────────────────────────────

const STATUS_OPTIONS = ["all", ...ORDER_STATUS_FILTERS] as const;

// ─── Page ────────────────────────────────────────────────────────────────────

export default function VendorOrdersPage() {
  const t = useTranslations("vendor.orders");
  const tDash = useTranslations("vendor.dashboard");
  const tBadge = useTranslations("vendor.orders.badge");
  const statusFilterLabel = useLifecycleStatusLabel();
  const locale = useCurrentLocale();
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");

  // Branch scope (spec §B) — the header switcher narrows the board without a
  // re-login. null = the owner's "All branches" roll-up.
  const { branchId } = useVendorBranchScope();

  // Search runs SERVER-side over every order (Trip ID / own ref / customer name
  // / phone) and the table pages with "Load more". It used to load 100 rows and
  // filter them in the browser, so the 101st order was unfindable.
  const debouncedSearch = useDebounce(search, 300);
  const { data, isLoading, isError, hasNextPage, fetchNextPage, isFetchingNextPage } =
    useVendorOrdersPaged({
      status: statusFilter === "all" ? undefined : statusFilter,
      q: debouncedSearch,
      branchId,
    });
  const { data: stats } = useVendorDashboardStats();

  const orders: VendorOrder[] = flattenPages(data?.pages, (o) => o.id);
  const total = data?.pages[0]?.count ?? 0;

  return (
    <div className="space-y-5">
      {/* Stats row */}
      {stats && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <StatCard label={tDash("totalOrders")} value={stats.totalOrders} />
          <StatCard label={tDash("pendingOrders")} value={stats.pendingOrders} />
          <StatCard label={tDash("deliveredOrders")} value={stats.deliveredOrders} />
          <StatCard label={tDash("cancelledOrders")} value={stats.cancelledOrders} />
        </div>
      )}

      {/* Page header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold text-foreground">{t("title")}</h1>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
            <Input
              placeholder={t("search")}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="ps-9 h-9 w-48 text-sm bg-card"
            />
          </div>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="h-9 w-44 text-sm bg-card gap-2">
              <Filter className="h-4 w-4 text-muted-foreground" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {STATUS_OPTIONS.map((s) => (
                <SelectItem key={s} value={s}>
                  {s === "all" ? t("filterAll") : statusFilterLabel(s)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            size="sm"
            className="h-9 gap-2 bg-primary text-primary-foreground hover:bg-primary/90 rounded-[var(--radius-pill)]"
            onClick={() => router.push(`/${locale}/vendor/orders/new`)}
          >
            <Plus className="h-4 w-4" />
            {t("newOrder")}
          </Button>
        </div>
      </div>

      {/* Table */}
      <div className="bg-card rounded-[var(--radius)] border border-border overflow-hidden">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="text-start">{t("columns.orderId")}</TableHead>
                <TableHead className="text-start">{t("columns.customer")}</TableHead>
                <TableHead className="text-start">{t("columns.address")}</TableHead>
                <TableHead className="text-start">{t("columns.status")}</TableHead>
                <TableHead className="text-start">{t("columns.total")}</TableHead>
                <TableHead className="text-start">{t("columns.payment")}</TableHead>
                <TableHead className="text-start">{t("columns.date")}</TableHead>
                <TableHead className="text-end">{t("columns.action")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <TableRow key={i}>
                    {Array.from({ length: 8 }).map((__, j) => (
                      <TableCell key={j}>
                        <Skeleton className="h-4 w-full" />
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              ) : isError ? (
                <TableRow>
                  <TableCell colSpan={8} className="py-12">
                    <div className="flex flex-col items-center gap-2 text-destructive">
                      <AlertCircle className="h-6 w-6" />
                      <p className="text-sm">{t("error")}</p>
                    </div>
                  </TableCell>
                </TableRow>
              ) : orders.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={8}
                    className="text-center py-12 text-muted-foreground text-sm"
                  >
                    {t("empty")}
                  </TableCell>
                </TableRow>
              ) : (
                orders.map((order) => (
                  <VendorOrderRow
                    key={order.id}
                    order={order}
                    viewLabel={t("viewDetail")}
                    chatLabel={t("chat")}
                    batchLabel={tBadge("batch")}
                    singleLabel={tBadge("single")}
                    onRowClick={() => router.push(`/${locale}/vendor/orders/${order.id}`)}
                    // A vendor starts an order chat from the order, not by
                    // recalling a Trip ID — Order Chats opens this order's thread.
                    onChatClick={() =>
                      router.push(`/${locale}/vendor/order-chats?order=${order.id}`)
                    }
                  />
                ))
              )}
            </TableBody>
          </Table>
        </div>

        {/* Footer — count + "Load more" (auto-loads when scrolled into view) */}
        <div className="border-t border-border">
          <LoadMore
            shown={orders.length}
            total={total}
            hasMore={!!hasNextPage}
            isLoading={isFetchingNextPage}
            onLoadMore={() => void fetchNextPage()}
          />
        </div>
      </div>
    </div>
  );
}

// ─── Row component ─────────────────────────────────────────────────────────

function VendorOrderRow({
  order,
  viewLabel,
  chatLabel,
  batchLabel,
  singleLabel,
  onRowClick,
  onChatClick,
}: {
  order: VendorOrder;
  viewLabel: string;
  chatLabel: string;
  batchLabel: string;
  singleLabel: string;
  onRowClick: () => void;
  onChatClick: () => void;
}) {
  return (
    <TableRow className="hover:bg-muted/30 cursor-pointer" onClick={onRowClick}>
      <TableCell>
        <p className="font-mono text-xs font-semibold">{order.orderNumber}</p>
      </TableCell>
      <TableCell>
        <div>
          <p className="text-xs font-medium">{order.customerName}</p>
          <p className="text-xs text-muted-foreground">{order.customerPhone}</p>
        </div>
      </TableCell>
      <TableCell>
        <p className="text-xs text-muted-foreground max-w-[160px] truncate">
          {order.customerAddress}
        </p>
      </TableCell>
      <TableCell>
        <div className="space-y-1">
          <OrderStatusBadge order={order} />
          {/* VB#4 — the vendor portal needs the same "settle with …" tag as admin. */}
          <SettlementSourceTag order={order} />
          {/* Settlement type badge */}
          {order.settlementType === "batch" && (
            <Badge className="flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full border border-info/30 bg-info/10 text-info font-medium w-fit">
              <Layers className="h-3 w-3 shrink-0" />
              {batchLabel}
            </Badge>
          )}
          {order.settlementType === "single" && (
            <Badge className="flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full border border-primary/30 bg-primary/10 text-primary font-medium w-fit">
              <User className="h-3 w-3 shrink-0" />
              {singleLabel}
            </Badge>
          )}
        </div>
      </TableCell>
      <TableCell>
        <p className="text-xs font-medium tabular-nums ltr">
          {order.currency} {Number(order.orderTotal).toLocaleString()}
        </p>
      </TableCell>
      <TableCell>
        {/* VB#7 — was a raw uppercase `paymentType`, so it printed an untranslated
            "COD"/"ONLINE" and ignored the server-derived payment label. */}
        <OrderPaymentBadge order={order} />
      </TableCell>
      <TableCell>
        <p className="text-xs text-muted-foreground">{formatTenantDate(order.createdAt)}</p>
      </TableCell>
      <TableCell className="text-end">
        <div className="flex items-center justify-end gap-1">
          <Button
            variant="ghost"
            size="sm"
            className="h-7 gap-1 text-xs text-muted-foreground hover:text-foreground"
            onClick={(e) => {
              e.stopPropagation();
              onChatClick();
            }}
          >
            <MessageCircle className="h-3.5 w-3.5" />
            {chatLabel}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="h-7 text-xs text-primary hover:text-primary/80"
            onClick={(e) => {
              e.stopPropagation();
              onRowClick();
            }}
          >
            {viewLabel}
          </Button>
        </div>
      </TableCell>
    </TableRow>
  );
}
