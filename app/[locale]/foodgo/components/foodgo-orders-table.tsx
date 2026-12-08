"use client";

import { Search, Filter } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
import { useTranslations } from "next-intl";
import {
  OrderPaymentBadge,
  OrderStatusBadge,
  PaymentSubflowBadge,
  SettlementSourceTag,
} from "@/components/shared/order-badges";
import type { Order } from "@/hooks/use-foodgo";
import { formatTenantDateTime } from "@/lib/dates/tenant-time";

// Same status set the admin orders list filters by — keeps the two surfaces
// consistent. "all" clears the server-side status filter.
const STATUS_OPTIONS = [
  "all",
  "pending_assignment",
  "assigned",
  "on_route_to_pickup",
  "arrived_at_vendor",
  "order_picked_up",
  "on_the_way",
  "arrived_at_customer",
  "delivered",
  "cod_settled",
  "cancelled",
  "returned",
  "failed_delivery",
  "conflicted",
] as const;

interface OrdersTableProps {
  orders: Order[];
  isLoading?: boolean;
  error?: string | null;
  /** Selected status filter ("all" = no filter). */
  status: string;
  onStatusChange: (status: string) => void;
  /** Free-text search over order # / customer name. */
  search: string;
  onSearchChange: (search: string) => void;
}

export function FoodgoOrdersTable({
  orders,
  isLoading,
  error,
  status,
  onStatusChange,
  search,
  onSearchChange,
}: OrdersTableProps) {
  const t = useTranslations("foodgo.orders");
  const tStatus = useTranslations("foodgo.status");

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <CardTitle>{t("title")}</CardTitle>
            <CardDescription>{t("description")}</CardDescription>
          </div>

          {/* Search + status filter — mirrors the admin All Orders header. */}
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
              <Input
                placeholder={t("searchPlaceholder")}
                value={search}
                onChange={(e) => onSearchChange(e.target.value)}
                className="ps-9 h-9 w-44 text-sm"
              />
            </div>
            <Select value={status} onValueChange={onStatusChange}>
              <SelectTrigger className="h-9 w-44 text-sm gap-2">
                <Filter className="h-4 w-4 text-muted-foreground" />
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {STATUS_OPTIONS.map((s) => (
                  <SelectItem key={s} value={s}>
                    {s === "all" ? t("allStatuses") : safeStatus(tStatus, s)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {error ? (
          <p className="text-sm text-destructive">{error}</p>
        ) : isLoading ? (
          <p className="text-sm text-muted-foreground">…</p>
        ) : orders.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {status !== "all" || search ? t("noMatch") : t("empty")}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("columns.number")}</TableHead>
                  <TableHead>{t("columns.status")}</TableHead>
                  <TableHead>{t("columns.subflow")}</TableHead>
                  <TableHead>{t("columns.payment")}</TableHead>
                  <TableHead className="text-end">{t("columns.total")}</TableHead>
                  <TableHead>{t("columns.customer")}</TableHead>
                  <TableHead>{t("columns.placed")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {orders.map((o) => (
                  <TableRow key={o.id}>
                    <TableCell className="font-mono text-xs">{o.orderNumber}</TableCell>
                    <TableCell>
                      <div className="space-y-1">
                        <OrderStatusBadge order={o} />
                        {/* VB#4 — settlement source on completed COD trips. */}
                        <SettlementSourceTag order={o} />
                      </div>
                    </TableCell>
                    <TableCell>
                      {/* Sub-flow is settlement mechanics, shown for ops only. It is
                          NOT the payment method — that is the next column (VB#7).
                          The chip keeps the wire letter for density but always
                          carries the human label + meaning in its tooltip. */}
                      {o.paymentSubflow ? (
                        <PaymentSubflowBadge subflow={o.paymentSubflow} />
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <OrderPaymentBadge order={o} />
                    </TableCell>
                    <TableCell className="text-end tabular-nums">
                      {o.currency} {Number(o.orderTotal).toLocaleString()}
                    </TableCell>
                    <TableCell className="max-w-[200px] truncate">{o.customerName}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {formatTime(o.createdAt)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// Use a fallback when the status doesn't have a translation yet — keeps the UI
// from crashing if the backend ever introduces a new status before i18n catches up.
function safeStatus(t: (key: string) => string, status: string): string {
  try {
    return t(status);
  } catch {
    return status.replaceAll("_", " ");
  }
}

function formatTime(iso: string): string {
  try {
    return formatTenantDateTime(iso);
  } catch {
    return iso;
  }
}
