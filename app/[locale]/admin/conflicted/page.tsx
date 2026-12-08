"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { AlertTriangle, Search } from "lucide-react";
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
import { cn } from "@/lib/tailwindUtils/utils";
import { useConflictedOrders, type Order } from "@/hooks/use-foodgo";
import { ResolveConflictModal } from "@/components/shared/resolve-conflict-modal";
import { useCurrentLocale } from "@/hooks/use-current-locale";
import { formatTenantDate } from "@/lib/dates/tenant-time";

export default function ConflictedOrdersPage() {
  const t = useTranslations("admin.conflicted");
  const tCommon = useTranslations("admin.common");
  const locale = useCurrentLocale();
  const router = useRouter();

  const [search, setSearch] = useState("");
  const [resolveTarget, setResolveTarget] = useState<Pick<Order, "id" | "orderNumber"> | null>(
    null
  );

  const { data, isLoading, isError } = useConflictedOrders();

  const orders = (data?.orders ?? []).filter((o) =>
    search
      ? o.orderNumber.toLowerCase().includes(search.toLowerCase()) ||
        o.customerName.toLowerCase().includes(search.toLowerCase())
      : true
  );

  return (
    <div className="space-y-4">
      {/* Page header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <AlertTriangle className="h-5 w-5 text-destructive" />
          <h1 className="text-xl font-bold text-foreground">{t("title")}</h1>
          {(data?.count ?? 0) > 0 && (
            <Badge className="bg-destructive/10 text-destructive border-destructive/20 text-[10px] px-1.5 py-0 h-5 rounded-full">
              {data!.count}
            </Badge>
          )}
        </div>
        <div className="relative">
          <Search className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
          <Input
            placeholder={tCommon("search")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="ps-9 h-9 w-48 text-sm bg-card"
          />
        </div>
      </div>

      {/* Helper note */}
      <p className="text-sm text-muted-foreground bg-muted/30 rounded-[var(--radius)] border border-border px-4 py-2.5">
        {t("helperNote")}
      </p>

      {/* Table */}
      <div className="bg-card rounded-[var(--radius)] border border-border overflow-hidden">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="text-start">{t("columns.orderId")}</TableHead>
                <TableHead className="text-start">{t("columns.vendor")}</TableHead>
                <TableHead className="text-start">{t("columns.rider")}</TableHead>
                <TableHead className="text-start">{t("columns.codAmount")}</TableHead>
                <TableHead className="text-start">{t("columns.reason")}</TableHead>
                <TableHead className="text-end">{t("columns.action")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">
                    {tCommon("loading")}
                  </TableCell>
                </TableRow>
              ) : isError ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-8 text-destructive">
                    {tCommon("error")}
                  </TableCell>
                </TableRow>
              ) : orders.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">
                    {t("empty")}
                  </TableCell>
                </TableRow>
              ) : (
                orders.map((order) => (
                  <ConflictedOrderRow
                    key={order.id}
                    order={order}
                    resolveLabel={t("resolveBtn")}
                    onViewDetail={() => router.push(`/${locale}/admin/orders/${order.id}`)}
                    onResolve={() =>
                      setResolveTarget({ id: order.id, orderNumber: order.orderNumber })
                    }
                  />
                ))
              )}
            </TableBody>
          </Table>
        </div>

        {/* Pagination footer */}
        <div className="flex items-center justify-between px-6 py-3 border-t border-border">
          <p className="text-xs text-muted-foreground">
            {orders.length} / {data?.count ?? 0}
          </p>
        </div>
      </div>

      {/* Resolve modal */}
      {resolveTarget && (
        <ResolveConflictModal
          orderId={resolveTarget.id}
          orderNumber={resolveTarget.orderNumber}
          open={!!resolveTarget}
          onOpenChange={(open) => {
            if (!open) setResolveTarget(null);
          }}
          onResolved={() => setResolveTarget(null)}
        />
      )}
    </div>
  );
}

function ConflictedOrderRow({
  order,
  resolveLabel,
  onViewDetail,
  onResolve,
}: {
  order: Order;
  resolveLabel: string;
  onViewDetail: () => void;
  onResolve: () => void;
}) {
  const codAmountNum = order.codAmount ?? Number(order.payableToVendor ?? 0);

  return (
    <TableRow className="hover:bg-muted/30">
      {/* Order ID */}
      <TableCell className="cursor-pointer" onClick={onViewDetail}>
        <div>
          <p className="font-mono text-xs font-semibold">{order.orderNumber}</p>
          <p className="text-xs text-muted-foreground mt-0.5">
            {formatTenantDate(order.createdAt)}
          </p>
        </div>
      </TableCell>

      {/* Vendor */}
      <TableCell>
        <p className="text-xs font-medium text-foreground">{order.vendorId}</p>
      </TableCell>

      {/* Rider */}
      <TableCell>
        <p
          className={cn(
            "text-xs",
            order.riderId ? "font-medium text-foreground" : "text-muted-foreground"
          )}
        >
          {order.riderId ?? "—"}
        </p>
      </TableCell>

      {/* COD Amount — always LTR for numbers */}
      <TableCell>
        <p className="text-xs font-semibold text-foreground tabular-nums" dir="ltr">
          {order.currency} {codAmountNum.toLocaleString()}
        </p>
      </TableCell>

      {/* Conflict reason */}
      <TableCell className="max-w-xs">
        <p className="text-xs text-muted-foreground truncate">{order.conflictReason ?? "—"}</p>
      </TableCell>

      {/* Resolve action */}
      <TableCell className="text-end">
        <Button
          size="sm"
          onClick={(e) => {
            e.stopPropagation();
            onResolve();
          }}
          className="bg-destructive text-destructive-foreground hover:bg-destructive/90 rounded-[var(--radius-pill)] text-xs px-4"
        >
          {resolveLabel}
        </Button>
      </TableCell>
    </TableRow>
  );
}
