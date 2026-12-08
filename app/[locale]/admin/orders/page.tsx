"use client";

import { useTranslations } from "next-intl";
import {
  Search,
  Filter,
  Plus,
  KeyRound,
  Layers,
  User,
  MapPin,
  MapPinOff,
  AlertTriangle,
} from "lucide-react";
import { useRouter } from "next/navigation";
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
  OrderStatusBadge,
  SettlementSourceTag,
  useLifecycleStatusLabel,
} from "@/components/shared/order-badges";
import { AutoAssignToggleBar } from "@/components/shared/auto-assign-toggle";
import { isOrderAssignable } from "@/lib/orders/order-display";
import { isAwaitingArea } from "@/lib/orders/awaiting-area";
import { isFallbackPriced } from "@/lib/orders/price-source";
import { cn } from "@/lib/tailwindUtils/utils";
import { ORDER_STATUS_FILTERS } from "@/lib/orders/status-filters";
import { useOrdersList, useZonesList, type Order } from "@/hooks/use-foodgo";
import { useState } from "react";
import { useCurrentLocale } from "@/hooks/use-current-locale";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatTenantDateTime } from "@/lib/dates/tenant-time";
import { OrderStageClock } from "@/components/shared/order-stage-clock";

// Status + payment chips come from components/shared/order-badges.tsx (VB#7).
// The private orderStatusColor()/formatOrderStatus() pair that used to live here
// rendered the RAW status, so an online-prepaid order read "Delivered" instead
// of "Completed" and never showed a localized label.

// Raw lifecycle values — this is what GET /order?status= accepts, so the filter
// keeps the fine-grained list even though several collapse to one display chip.
const STATUS_OPTIONS = ["all", ...ORDER_STATUS_FILTERS] as const;

export default function AllOrdersPage() {
  const t = useTranslations("admin.orders");
  const tCommon = useTranslations("admin.common");
  const tPills = useTranslations("admin.pills");
  const tBadge = useTranslations("admin.orders.badge");
  const statusFilterLabel = useLifecycleStatusLabel();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  // WS3f — zone filter, wired to the server-side ?zoneId= (order.service.js
  // already honours it; this toolbar just never offered it).
  const [zoneFilter, setZoneFilter] = useState<string>("all");
  const locale = useCurrentLocale();
  const router = useRouter();

  const { data: zonesData } = useZonesList();
  const { data, isLoading, isError } = useOrdersList({
    limit: 50,
    status: statusFilter === "all" ? undefined : statusFilter,
    zoneId: zoneFilter === "all" ? undefined : zoneFilter,
  });
  const orders = (data?.orders ?? []).filter((o) =>
    search
      ? o.orderNumber.toLowerCase().includes(search.toLowerCase()) ||
        o.customerName.toLowerCase().includes(search.toLowerCase())
      : true
  );

  return (
    <div className="space-y-4">
      {/* Auto Order Assign master toggle — same component, same query key as the
          dashboard, so flipping it here updates that board too. Operator-only
          (it returns null for a vendor). */}
      <AutoAssignToggleBar />

      {/* Page header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold text-foreground">{t("title")}</h1>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
            <Input
              placeholder={tCommon("search")}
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
                  {s === "all" ? t("allStatuses") : statusFilterLabel(s)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {/* WS3f — zone filter (server-side ?zoneId=). */}
          <Select value={zoneFilter} onValueChange={setZoneFilter}>
            <SelectTrigger
              className="h-9 w-40 text-sm bg-card gap-2"
              aria-label={t("columns.zone")}
            >
              <MapPin className="h-4 w-4 text-muted-foreground" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("allZones")}</SelectItem>
              {(zonesData?.items ?? []).map((z) => (
                <SelectItem key={z.id} value={z.id}>
                  {z.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            size="sm"
            className="h-9 gap-2 bg-primary text-primary-foreground hover:bg-primary/90 rounded-[var(--radius-pill)]"
            onClick={() => router.push(`/${locale}/admin/orders/new`)}
          >
            <Plus className="h-4 w-4" />
            {t("addNew")}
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
                {/* WS3f — Zone gets its own labeled column; it used to hide as
                    the first line of the Delivery Location cell. */}
                <TableHead className="text-start">{t("columns.zone")}</TableHead>
                <TableHead className="text-start">{t("columns.deliveryLocation")}</TableHead>
                <TableHead className="text-start">{t("columns.vendorName")}</TableHead>
                <TableHead className="text-start">{t("columns.riderName")}</TableHead>
                <TableHead className="text-start">{t("columns.status")}</TableHead>
                {/* How long the order has been in the stage the Status badge names. */}
                <TableHead className="text-start">{t("columns.inStage")}</TableHead>
                <TableHead className="text-start">{t("columns.deliveryCharge")}</TableHead>
                <TableHead className="text-start">{t("columns.codPending")}</TableHead>
                <TableHead className="text-end">{t("columns.action")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={10} className="text-center py-8 text-muted-foreground">
                    Loading…
                  </TableCell>
                </TableRow>
              ) : isError ? (
                <TableRow>
                  <TableCell colSpan={10} className="text-center py-8 text-destructive">
                    Failed to load orders.
                  </TableCell>
                </TableRow>
              ) : orders.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={10} className="text-center py-8 text-muted-foreground">
                    {t("empty")}
                  </TableCell>
                </TableRow>
              ) : (
                orders.map((order) => (
                  <OrderRow
                    key={order.id}
                    order={order}
                    assignLabel={t("assignOrder")}
                    viewLabel={t("viewOrder")}
                    pinLabel={t("settlementPin.label")}
                    unassignedLabel={tPills("unassigned")}
                    batchLabel={tBadge("batch")}
                    singleLabel={tBadge("single")}
                    areaRequiredLabel={tBadge("areaRequired")}
                    fallbackPriceLabel={tBadge("fallbackPrice")}
                    onRowClick={() => router.push(`/${locale}/admin/orders/${order.id}`)}
                    onAssignClick={() => router.push(`/${locale}/admin/orders/${order.id}`)}
                  />
                ))
              )}
            </TableBody>
          </Table>
        </div>

        {/* Pagination footer */}
        <div className="flex items-center justify-between px-6 py-3 border-t border-border">
          <p className="text-xs text-muted-foreground">
            1-{orders.length} of {data?.count ?? 0}
          </p>
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            {tCommon("resultsPerPage")}
            <select className="border border-border rounded px-2 py-1 bg-card text-foreground text-xs">
              <option>10</option>
              <option>20</option>
              <option>50</option>
            </select>
          </div>
        </div>
      </div>
    </div>
  );
}

function OrderRow({
  order,
  assignLabel,
  viewLabel,
  pinLabel,
  unassignedLabel,
  batchLabel,
  singleLabel,
  areaRequiredLabel,
  fallbackPriceLabel,
  onRowClick,
  onAssignClick,
}: {
  order: Order;
  assignLabel: string;
  viewLabel: string;
  pinLabel: string;
  unassignedLabel: string;
  batchLabel: string;
  singleLabel: string;
  areaRequiredLabel: string;
  fallbackPriceLabel: string;
  onRowClick: () => void;
  onAssignClick: () => void;
}) {
  const activePin =
    order.activeSettlementPin && new Date(order.activeSettlementPin.expiresAt) > new Date()
      ? order.activeSettlementPin
      : null;

  return (
    <TableRow
      // Red when the fee was a fallback (vendor-wide card or the area's base
      // price, not this branch's own row) — the operator checks it before
      // settlement. The detail page says which rule applied and why.
      className={cn(
        "cursor-pointer",
        isFallbackPriced(order) ? "bg-destructive/15 hover:bg-destructive/25" : "hover:bg-muted/30"
      )}
      onClick={onRowClick}
    >
      <TableCell>
        <div>
          <p className="font-mono text-xs font-semibold">{order.orderNumber}</p>
          <p className="text-xs text-muted-foreground mt-0.5">
            {formatTenantDateTime(order.createdAt)}
          </p>
        </div>
      </TableCell>
      {/* WS3f — Zone in its own column (was the first line of Delivery Location,
          where it read as a place name and left orders un-filterable by zone). */}
      <TableCell>
        <p className="text-xs font-medium">{order.zoneName ?? "—"}</p>
      </TableCell>
      <TableCell>
        <div>
          <p className="text-xs font-medium">{order.customerName ?? "—"}</p>
          <p className="text-xs text-muted-foreground truncate max-w-[200px]">
            {order.customerAddress}
          </p>
        </div>
      </TableCell>
      <TableCell>
        <p className="text-xs font-medium">{order.vendorName ?? "—"}</p>
        {order.pickupName && (
          <p className="text-xs text-muted-foreground truncate max-w-[160px]">{order.pickupName}</p>
        )}
      </TableCell>
      <TableCell>
        <p className="text-xs font-medium">{order.riderName ?? unassignedLabel}</p>
      </TableCell>
      <TableCell>
        <div className="space-y-1">
          <OrderStatusBadge order={order} />
          {/* A partner order that arrived with no map pin cannot be assigned
              until an operator prices it (backend answers 422
              delivery_area_required). Surfaced here so the board shows the
              blocker without anyone opening the order to find out. Placed
              directly under the status because it is the one badge that means
              "this row needs you". */}
          {isAwaitingArea(order) && (
            <Badge className="flex w-fit items-center gap-1 rounded-full border border-warning/40 bg-warning/10 px-2 py-0.5 text-[10px] font-medium text-warning">
              <MapPinOff className="h-3 w-3 shrink-0" aria-hidden="true" />
              {areaRequiredLabel}
            </Badge>
          )}
          {/* The fee did not come from this branch's rate card. Not a blocker —
              the order dispatches — but a number nobody chose for this branch,
              so it is called out beside the status where the red tint is
              explained. */}
          {isFallbackPriced(order) && (
            <Badge className="flex w-fit items-center gap-1 rounded-full border border-destructive/40 bg-destructive/10 px-2 py-0.5 text-[10px] font-medium text-destructive">
              <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
              {fallbackPriceLabel}
            </Badge>
          )}
          {/* VB#4 — completed COD trips state who the rider settles the cash with. */}
          <SettlementSourceTag order={order} />
          {/* Settlement type badge — only for settled orders */}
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
        <OrderStageClock order={order} />
      </TableCell>
      <TableCell>
        <p className="text-xs font-medium">
          {order.currency} {Number(order.deliveryCharge ?? 0).toLocaleString()}
        </p>
      </TableCell>
      <TableCell>
        <div className="space-y-1">
          <p className="text-xs font-medium">
            {order.currency} {Number(order.orderTotal).toLocaleString()}
          </p>
          {activePin && (
            <Badge
              title={pinLabel}
              className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full border border-primary/30 bg-primary/10 text-primary font-medium"
            >
              <KeyRound className="h-3 w-3 shrink-0" />
              {activePin.pinMasked ? (
                <span className="font-mono tracking-wider select-none">•••••</span>
              ) : (
                <span className="font-mono tracking-wider">{activePin.pin}</span>
              )}
              {activePin.orderCount > 1 && (
                <span className="opacity-70">·{activePin.orderCount}</span>
              )}
            </Badge>
          )}
        </div>
      </TableCell>
      <TableCell className="text-end">
        {/* "Assign Order" only when assignment is genuinely possible (pending,
            no rider — see isOrderAssignable). A delivered/cancelled/in-flight
            order gets "View Order" instead; both land on the detail page,
            which is where assignment happens for the assignable ones. */}
        <Button
          size="sm"
          onClick={(e) => {
            e.stopPropagation();
            onAssignClick();
          }}
          className="bg-primary text-primary-foreground hover:bg-primary/90 rounded-[var(--radius-pill)] text-xs px-4"
        >
          {isOrderAssignable(order) ? assignLabel : viewLabel}
        </Button>
      </TableCell>
    </TableRow>
  );
}
