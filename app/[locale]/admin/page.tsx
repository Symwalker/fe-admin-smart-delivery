"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import {
  Users,
  Bike,
  DollarSign,
  PackageCheck,
  Clock,
  Navigation,
  MapPin,
  Truck,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/tailwindUtils/utils";
import { Button } from "@/components/ui/button/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { OrderStatusBadge, SettlementSourceTag } from "@/components/shared/order-badges";
import { useOrdersList, useRidersList, useVendorsList, type Order } from "@/hooks/use-foodgo";
import { useDashboardStats } from "@/hooks/use-dashboard-stats";
import { useCurrentLocale } from "@/hooks/use-current-locale";
import { useCurrentActor } from "@/hooks/use-current-actor";
import { FleetMapLoader } from "@/components/shared/fleet-map-loader";
import { FleetMapFilters } from "@/components/shared/fleet-map-filters";
import { ALL_STAGES, type FleetStageFilter } from "@/lib/map/fleet-stage-filter";
import { StorageUsageCard } from "@/components/shared/storage-usage-card";
import { formatTenantDateTime } from "@/lib/dates/tenant-time";
import { formatMoneyWithCurrency, DEFAULT_CURRENCY } from "@/lib/money/money";

// ─── Dashboard tile ──────────────────────────────────────────────────────────
// ONE tile for both rows (headline stats + order-status counts) so every card
// on the dashboard has the same anatomy: label, value, caption, icon — and the
// same size on both rows (h-full in a grid cell). Captions are i18n and describe what the SERVER counts
// (dashboard.service getStats); the tiles once carried hard-coded placeholder
// "deltas" ("+29 this week", "+700 TBD Counter") styled as real trends.

type DashboardTileProps = {
  label: string;
  value: number | string;
  caption: string;
  icon: React.ReactNode;
  /** Tint for the icon chip, e.g. "bg-primary/10 text-primary". */
  tone: string;
};

function DashboardTile({ label, value, caption, icon, tone }: DashboardTileProps) {
  return (
    <div className="h-full bg-card rounded-[var(--radius)] border border-border p-5 flex items-start justify-between gap-3">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-muted-foreground truncate">{label}</p>
        <p className="mt-2 text-3xl font-bold text-foreground tabular-nums truncate leading-tight">
          {/* Numbers read LTR, but the line stays aligned to the page's start
              edge (a dir="ltr" on the <p> would pin it left in ur / ar). */}
          <bdi dir="ltr">{value}</bdi>
        </p>
        <p className="mt-1 text-xs text-muted-foreground line-clamp-2">{caption}</p>
      </div>
      <div
        className={cn(
          "flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius)] [&_svg]:h-5 [&_svg]:w-5",
          tone
        )}
        aria-hidden
      >
        {icon}
      </div>
    </div>
  );
}

// ─── Order status badge ───────────────────────────────────────────────────────
// Comes from components/shared/order-badges.tsx (VB#7). The local copy here was
// missing `resolved` entirely, so a resolved order showed blue on this dashboard
// and green on the orders list.

// ─── Dashboard page ─────────────────────────────────────────────────────────

export default function AdminDashboardPage() {
  const t = useTranslations("admin");
  const tStats = useTranslations("admin.stats");
  const tPills = useTranslations("admin.pills");
  const tLoadBoard = useTranslations("admin.loadBoard");
  const tMap = useTranslations("admin.map");
  const locale = useCurrentLocale();
  const router = useRouter();
  // Operator-only widgets (storage usage) — vendors must not see them.
  const { isOperator } = useCurrentActor();

  // Zone + order-stage + rider-name filters for the live map
  const [selectedZone, setSelectedZone] = useState<string | undefined>(undefined);
  const [mapStage, setMapStage] = useState<FleetStageFilter>(ALL_STAGES);
  const [mapSearch, setMapSearch] = useState("");

  const { data: serverStats } = useDashboardStats();
  const { data: ridersData } = useRidersList();
  const { data: vendorsData } = useVendorsList();
  const { data: ordersData } = useOrdersList({ limit: 50 });

  const orders = ordersData?.orders ?? [];

  // Derive counts from orders if the server endpoint is absent.
  //
  // These buckets MIRROR dashboard.service.js (getStats) exactly, including the
  // fact that its buckets OVERLAP — an `on_the_way` order legitimately counts
  // toward both onTheWay and onDelivery there, so a per-order if/else chain
  // cannot reproduce it. The old chain filed `arrived_at_vendor` under
  // onDelivery while the server files it under arrived, so the Arrived tile
  // silently changed meaning the moment /dashboard/stats errored.
  //
  // Server definitions (the source of truth):
  //   unassigned  = pending_assignment
  //   onTheWay    = on_the_way
  //   arrived     = arrived_at_vendor + arrived_at_customer   ← ONE tile for
  //                 both arrivals, matching Figma; the orders board is where
  //                 the vendor/customer distinction is read.
  //   onDelivery  = order_picked_up + on_the_way
  //   picked      = order_picked_up + on_the_way + arrived_at_customer
  const derivedCounts = useMemo(() => {
    const counts = { unassigned: 0, onTheWay: 0, arrived: 0, onDelivery: 0, picked: 0 };
    for (const o of orders) {
      if (o.status === "pending_assignment") counts.unassigned += 1;
      if (o.status === "on_the_way") counts.onTheWay += 1;
      if (o.status === "arrived_at_vendor" || o.status === "arrived_at_customer")
        counts.arrived += 1;
      if (o.status === "order_picked_up" || o.status === "on_the_way") counts.onDelivery += 1;
      if (
        o.status === "order_picked_up" ||
        o.status === "on_the_way" ||
        o.status === "arrived_at_customer"
      )
        counts.picked += 1;
    }
    return counts;
  }, [orders]);

  const totalRiders = serverStats?.totalRiders ?? ridersData?.count ?? 0;
  const activeRiders = serverStats?.activeRiders ?? 0;
  const codPending = serverStats?.codPending ?? 0;
  const pickedOrders = serverStats?.pickedOrders ?? derivedCounts.picked;
  const unassigned = serverStats?.statusCounts?.unassigned ?? derivedCounts.unassigned;
  const onTheWay = serverStats?.statusCounts?.onTheWay ?? derivedCounts.onTheWay;
  const arrived = serverStats?.statusCounts?.arrived ?? derivedCounts.arrived;
  const onDelivery = serverStats?.statusCounts?.onDelivery ?? derivedCounts.onDelivery;

  // Load board: pending_assignment orders
  const loadBoardOrders = orders.filter((o) => o.status === "pending_assignment").slice(0, 10);

  return (
    <div className="space-y-6">
      {/* Headline stats */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <DashboardTile
          label={tStats("totalRiders")}
          value={totalRiders}
          caption={tStats("captions.totalRiders")}
          icon={<Users />}
          tone="bg-primary/10 text-primary"
        />
        <DashboardTile
          label={tStats("activeRiders")}
          value={activeRiders}
          caption={tStats("captions.activeRiders")}
          icon={<Bike />}
          tone="bg-success/10 text-success"
        />
        {/* 3F — the platform-wide pending-COD total. The FIGURE is the server's
            (dashboard.service): the admin must not derive it here, or this tile
            becomes yet another definition. Money goes through the one formatter
            with the page's locale, never `toLocaleString()` on the browser's. */}
        <DashboardTile
          label={tStats("codPendings")}
          value={formatMoneyWithCurrency(codPending, locale, DEFAULT_CURRENCY)}
          caption={tStats("captions.codPendings")}
          icon={<DollarSign />}
          tone="bg-warning/10 text-warning"
        />
        <DashboardTile
          label={tStats("pickedOrder")}
          value={pickedOrders}
          caption={tStats("captions.pickedOrder")}
          icon={<PackageCheck />}
          tone="bg-info/10 text-info"
        />
      </div>

      {/* Order-status counts — same tile, same grid as the row above. */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <DashboardTile
          label={tPills("unassigned")}
          value={unassigned}
          caption={tPills("captions.unassigned")}
          icon={<Clock />}
          tone="bg-muted text-foreground"
        />
        <DashboardTile
          label={tPills("onTheWay")}
          value={onTheWay}
          caption={tPills("captions.onTheWay")}
          icon={<Navigation />}
          tone="bg-info/10 text-info"
        />
        <DashboardTile
          label={tPills("arrived")}
          value={arrived}
          caption={tPills("captions.arrived")}
          icon={<MapPin />}
          tone="bg-warning/10 text-warning"
        />
        <DashboardTile
          label={tPills("onDelivery")}
          value={onDelivery}
          caption={tPills("captions.onDelivery")}
          icon={<Truck />}
          tone="bg-primary/10 text-primary"
        />
      </div>

      {/* Live fleet map — full width, filters in its header. */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-foreground">{tMap("liveRiders")}</h2>
          <FleetMapFilters
            zoneId={selectedZone}
            onZoneChange={setSelectedZone}
            stage={mapStage}
            onStageChange={setMapStage}
            search={mapSearch}
            onSearchChange={setMapSearch}
          />
        </div>
        <FleetMapLoader zoneId={selectedZone} stage={mapStage} search={mapSearch} height={560} />
      </div>

      {/* Operator-only overview widgets */}
      {isOperator && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <StorageUsageCard />
        </div>
      )}

      {/* Load board */}
      <div className="bg-card rounded-[var(--radius)] border border-border overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-6 py-4 border-b border-border">
          <h2 className="text-base font-semibold text-foreground">{tLoadBoard("title")}</h2>
        </div>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="text-start">{tLoadBoard("columns.orderId")}</TableHead>
                <TableHead className="text-start">
                  {tLoadBoard("columns.deliveryLocation")}
                </TableHead>
                <TableHead className="text-start">{tLoadBoard("columns.vendorName")}</TableHead>
                <TableHead className="text-start">{tLoadBoard("columns.riderName")}</TableHead>
                <TableHead className="text-start">{tLoadBoard("columns.status")}</TableHead>
                <TableHead className="text-start">{tLoadBoard("columns.codPending")}</TableHead>
                <TableHead className="text-end">{tLoadBoard("columns.action")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loadBoardOrders.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center text-muted-foreground py-8">
                    {tLoadBoard("empty")}
                  </TableCell>
                </TableRow>
              ) : (
                loadBoardOrders.map((order) => (
                  <LoadBoardRow
                    key={order.id}
                    order={order}
                    assignLabel={tLoadBoard("assignOrder")}
                    unassignedLabel={tPills("unassigned")}
                    onRowClick={() => router.push(`/${locale}/admin/orders/${order.id}`)}
                  />
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </div>
    </div>
  );
}

function LoadBoardRow({
  order,
  assignLabel,
  unassignedLabel,
  onRowClick,
}: {
  order: Order;
  assignLabel: string;
  unassignedLabel: string;
  onRowClick: () => void;
}) {
  return (
    <TableRow className="hover:bg-muted/30 cursor-pointer" onClick={onRowClick}>
      <TableCell>
        <div>
          <p className="font-mono text-xs font-semibold">{order.orderNumber}</p>
          <p className="text-xs text-muted-foreground mt-0.5">
            {formatTenantDateTime(order.createdAt)}
          </p>
        </div>
      </TableCell>
      <TableCell>
        <div>
          <p className="text-xs font-medium">{order.zoneName ?? order.customerName ?? "—"}</p>
          <p className="text-xs text-muted-foreground truncate max-w-[200px]">
            {order.customerAddress}
          </p>
        </div>
      </TableCell>
      <TableCell>
        <div>
          <p className="text-xs font-medium">{order.vendorName ?? "—"}</p>
          {order.pickupName && (
            <p className="text-xs text-muted-foreground truncate max-w-[160px]">
              {order.pickupName}
            </p>
          )}
        </div>
      </TableCell>
      <TableCell>
        <div>
          <p className="text-xs font-medium">{order.riderName ?? unassignedLabel}</p>
        </div>
      </TableCell>
      <TableCell>
        <div className="space-y-1">
          <OrderStatusBadge order={order} />
          {/* VB#4 — completed COD trips carry their settlement source here too. */}
          <SettlementSourceTag order={order} />
        </div>
      </TableCell>
      <TableCell>
        <div>
          <p className="text-xs font-medium">
            {order.currency} {Number(order.orderTotal).toLocaleString()}
          </p>
          <p className="text-xs text-muted-foreground">PKR 500</p>
        </div>
      </TableCell>
      <TableCell className="text-end">
        <Button
          size="sm"
          onClick={(e) => {
            e.stopPropagation();
            onRowClick();
          }}
          className="bg-primary text-primary-foreground hover:bg-primary/90 rounded-[var(--radius-pill)] text-xs px-4"
        >
          {assignLabel}
        </Button>
      </TableCell>
    </TableRow>
  );
}
