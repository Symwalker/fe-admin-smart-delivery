"use client";

// Reusable pending-COD table used by both /vendor/cods and the Individual tab
// inside /vendor/settlements. All props come in from the parent so this
// component has zero data-fetching concerns.

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Search, AlertCircle, Wallet } from "lucide-react";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/tailwindUtils/utils";
import { OrderStatusBadge } from "@/components/shared/order-badges";
import { orderDisplayStatus, orderPaymentLabel } from "@/lib/orders/order-display";
import type { VendorOrder } from "@/hooks/use-vendor";
import { formatTenantDate } from "@/lib/dates/tenant-time";
import { DEFAULT_CURRENCY } from "@/lib/money/money";

// ─── Helpers ─────────────────────────────────────────────────────────────────

/**
 * This table deliberately DISAGREES with the global status tone (VB#7): here a
 * finished-but-unsettled trip is a warning, because the point of the screen is
 * "the rider is still holding this cash". Only the tone is overridden — the
 * label still comes from OrderStatusBadge, so it stays localized and correct.
 */
function pendingCodToneOverride(order: VendorOrder): string | undefined {
  const display = String(orderDisplayStatus(order));
  if (display === "settled") return undefined; // settled is already green
  if (display === "delivered" || display === "completed") {
    return "bg-warning/10 text-warning border-warning/20";
  }
  return undefined;
}

// The statuses where COD cash is pending collection from the rider
const PENDING_COD_STATUSES = new Set([
  "delivered",
  "on_the_way",
  "arrived_at_customer",
  "order_picked_up",
  "on_route_to_pickup",
  "arrived_at_vendor",
  "assigned",
]);

// ─── Props ────────────────────────────────────────────────────────────────────

type Props = {
  items: VendorOrder[];
  isLoading: boolean;
  isError: boolean;
  /** Optional: called when a row is clicked. Useful for navigation from the vendor settlements page. */
  onRowClick?: (order: VendorOrder) => void;
  /**
   * Orders an ACTIVE COD settlement claim covers (the server's `codClaim`
   * overlay on GET /vendor/cods/pending). Those rows carry a "Claim with
   * admin" badge so the vendor does not chase the rider for cash admin is
   * already recovering.
   */
  claimedOrderIds?: ReadonlySet<string>;
};

// ─── Component ────────────────────────────────────────────────────────────────

export function PendingCodsTable({
  items,
  isLoading,
  isError,
  onRowClick,
  claimedOrderIds,
}: Props) {
  const t = useTranslations("vendor.cods");
  const tClaim = useTranslations("vendor.codClaim");
  const [search, setSearch] = useState("");

  const pendingCodOrders = useMemo<VendorOrder[]>(() => {
    // VB#7 — the COD test goes through the payment LABEL so an order whose
    // subflow looks cash-like but was paid online never lands in this queue.
    return items.filter(
      (o) => orderPaymentLabel(o) === "cod" && PENDING_COD_STATUSES.has(o.status)
    );
  }, [items]);

  const filtered = useMemo<VendorOrder[]>(() => {
    const q = search.trim().toLowerCase();
    if (!q) return pendingCodOrders;
    // Search by trip #, the vendor's own order #, customer name or phone.
    return pendingCodOrders.filter(
      (o) =>
        o.orderNumber.toLowerCase().includes(q) ||
        (o.vendorOrderNo ?? "").toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        (o.customerPhone ?? "").toLowerCase().includes(q)
    );
  }, [pendingCodOrders, search]);

  const pendingTotal = useMemo(
    () => pendingCodOrders.reduce((sum, o) => sum + Number(o.orderTotal), 0),
    [pendingCodOrders]
  );

  const currency = pendingCodOrders[0]?.currency ?? DEFAULT_CURRENCY;

  return (
    <div className="space-y-5">
      {/* Search + summary row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Summary card */}
        <div className="bg-card rounded-[var(--radius)] border border-border p-4 flex items-center gap-4">
          <Wallet className="h-8 w-8 text-warning shrink-0" />
          <div>
            <p className="text-xs text-muted-foreground">{t("totalPending")}</p>
            <p className="text-xl font-bold tabular-nums ltr">
              {currency} {pendingTotal.toLocaleString()}
            </p>
            <p className="text-xs text-muted-foreground">
              {pendingCodOrders.length} {t("ordersCount")}
            </p>
          </div>
        </div>

        {/* Search input */}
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
                <TableHead className="text-start">{t("columns.status")}</TableHead>
                <TableHead className="text-start">{t("columns.total")}</TableHead>
                <TableHead className="text-start">{t("columns.date")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <TableRow key={i}>
                    {Array.from({ length: 5 }).map((__, j) => (
                      <TableCell key={j}>
                        <Skeleton className="h-4 w-full" />
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              ) : isError ? (
                <TableRow>
                  <TableCell colSpan={5} className="py-12">
                    <div className="flex flex-col items-center gap-2 text-destructive">
                      <AlertCircle className="h-6 w-6" />
                      <p className="text-sm">{t("error")}</p>
                    </div>
                  </TableCell>
                </TableRow>
              ) : filtered.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={5}
                    className="text-center py-12 text-muted-foreground text-sm"
                  >
                    {t("empty")}
                  </TableCell>
                </TableRow>
              ) : (
                filtered.map((order) => (
                  <TableRow
                    key={order.id}
                    className={cn("hover:bg-muted/30", onRowClick ? "cursor-pointer" : "")}
                    onClick={onRowClick ? () => onRowClick(order) : undefined}
                  >
                    <TableCell>
                      <p className="font-mono text-xs font-semibold" dir="ltr">
                        {order.orderNumber}
                      </p>
                      {claimedOrderIds?.has(order.id) && (
                        <Badge className="mt-1 text-[10px] px-2 py-0 rounded-full border font-medium bg-warning/10 text-warning border-warning/20">
                          {tClaim("badge")}
                        </Badge>
                      )}
                      {order.vendorOrderNo && (
                        <p className="font-mono text-[10px] text-muted-foreground">
                          #{order.vendorOrderNo}
                        </p>
                      )}
                    </TableCell>
                    <TableCell>
                      <div>
                        <p className="text-xs font-medium">{order.customerName}</p>
                        <p className="text-xs text-muted-foreground">{order.customerPhone}</p>
                      </div>
                    </TableCell>
                    <TableCell>
                      <OrderStatusBadge order={order} className={pendingCodToneOverride(order)} />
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
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>

        <div className="flex items-center justify-between px-6 py-3 border-t border-border">
          <p className="text-xs text-muted-foreground">
            {filtered.length} / {pendingCodOrders.length}
          </p>
        </div>
      </div>
    </div>
  );
}
