"use client";

// Vendor Order History — read-only list of the vendor's COMPLETED orders only
// (delivered or COD-settled). Mirrors the Flutter vendor_order_history_screen.
// Cancelled / returned / failed / conflicted are intentionally excluded — this
// view is the record of successfully fulfilled deliveries. Row → order detail.

import { useTranslations } from "next-intl";
import { Search, AlertCircle } from "lucide-react";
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
import { Skeleton } from "@/components/ui/skeleton";
import { useCurrentLocale } from "@/hooks/use-current-locale";
import { OrderStatusBadge, SettlementSourceTag } from "@/components/shared/order-badges";
import { useVendorOrders, type VendorOrder } from "@/hooks/use-vendor";
import { useVendorBranchScope } from "@/contexts/branch-context";
import { formatTenantDate } from "@/lib/dates/tenant-time";

// "Completed" = a successfully finished delivery. COD-settled is still completed.
const COMPLETED_STATUSES = new Set(["delivered", "cod_settled"]);

// Status chip comes from components/shared/order-badges.tsx (VB#7). The badge
// here used to be hard-coded green with a Title-Cased raw status, so a completed
// ONLINE order still read "Delivered".

export default function VendorOrderHistoryPage() {
  const t = useTranslations("vendor.orders");
  const tHist = useTranslations("vendor.history");
  const locale = useCurrentLocale();
  const router = useRouter();
  const [search, setSearch] = useState("");

  // The backend list has no "completed-only" filter param, so pull a generous
  // page and narrow to delivered + cod_settled client-side (same as the app).
  // Branch scope (spec §B) — history follows the header switcher.
  const { branchId } = useVendorBranchScope();
  const { data, isLoading, isError } = useVendorOrders({ limit: 200, branchId });

  const orders: VendorOrder[] = (data?.items ?? [])
    .filter((o) => COMPLETED_STATUSES.has(o.status))
    .filter((o) =>
      search
        ? o.orderNumber.toLowerCase().includes(search.toLowerCase()) ||
          o.customerName.toLowerCase().includes(search.toLowerCase())
        : true
    );

  return (
    <div className="space-y-5">
      {/* Header + search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-foreground">{tHist("title")}</h1>
          <p className="text-xs text-muted-foreground mt-0.5">{tHist("subtitle")}</p>
        </div>
        <div className="relative">
          <Search className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
          <Input
            placeholder={t("search")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="ps-9 h-9 w-48 text-sm bg-card"
          />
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
                <TableHead className="text-start">{t("columns.assignedTo")}</TableHead>
                <TableHead className="text-start">{t("columns.status")}</TableHead>
                <TableHead className="text-start">{t("columns.total")}</TableHead>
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
                    {tHist("empty")}
                  </TableCell>
                </TableRow>
              ) : (
                orders.map((order) => (
                  <TableRow
                    key={order.id}
                    className="hover:bg-muted/30 cursor-pointer"
                    onClick={() => router.push(`/${locale}/vendor/orders/${order.id}`)}
                  >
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
                      <p className="text-xs font-medium">{order.rider?.name || "-"}</p>
                    </TableCell>
                    <TableCell>
                      <div className="space-y-1">
                        <OrderStatusBadge order={order} />
                        {/* VB#4 — history is where the settlement source matters most. */}
                        <SettlementSourceTag order={order} />
                      </div>
                    </TableCell>
                    <TableCell>
                      <p className="text-xs font-medium tabular-nums ltr">
                        {order.currency} {Number(order.orderTotal).toLocaleString()}
                      </p>
                    </TableCell>
                    <TableCell>
                      <p className="text-xs text-muted-foreground">
                        {formatTenantDate(order.createdAt)}
                      </p>
                    </TableCell>
                    <TableCell className="text-end">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 text-xs text-primary hover:text-primary/80"
                        onClick={(e) => {
                          e.stopPropagation();
                          router.push(`/${locale}/vendor/orders/${order.id}`);
                        }}
                      >
                        {t("viewDetail")}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
        <div className="flex items-center justify-between px-6 py-3 border-t border-border">
          <p className="text-xs text-muted-foreground">{orders.length}</p>
        </div>
      </div>
    </div>
  );
}
