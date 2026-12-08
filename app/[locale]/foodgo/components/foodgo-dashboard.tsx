// FoodGo operations dashboard — main shell.
//
// Wires the React Query hooks from /hooks/use-foodgo.ts to a live operational
// view: status counters, recent orders table, platform revenue + penalty
// income, fleet count, and a live audit-log feed. All requests flow through
// axiosInstance so the X-Subdomain/tenant header is auto-attached.

"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import {
  useOrdersList,
  useVendorsList,
  useRidersList,
  useTenantRevenue,
  useAuditLog,
  type Order,
} from "@/hooks/use-foodgo";
import { useTenant } from "@/contexts/tenant-context";
import { FoodgoHeader } from "./foodgo-header";
import { FoodgoCounters } from "./foodgo-counters";
import { FoodgoRevenueCards } from "./foodgo-revenue-cards";
import { FoodgoFleetCard } from "./foodgo-fleet-card";
import { FoodgoOrdersTable } from "./foodgo-orders-table";
import { FoodgoAuditFeed } from "./foodgo-audit-feed";
import { DEFAULT_CURRENCY } from "@/lib/money/money";

export function FoodgoDashboard() {
  const t = useTranslations("foodgo");
  const { branding } = useTenant();

  // Filter state for the orders list (status + free-text search).
  const [statusFilter, setStatusFilter] = useState("all");
  const [search, setSearch] = useState("");

  // Counters always reflect the FULL recent set — they must not change when the
  // user filters the table below, so this query stays unfiltered.
  const orders = useOrdersList({ limit: 25 });
  // The orders table runs its own status-filtered query (server-side), then we
  // narrow by search client-side.
  const ordersTable = useOrdersList({
    limit: 50,
    status: statusFilter === "all" ? undefined : statusFilter,
  });
  const vendors = useVendorsList();
  const riders = useRidersList();
  const revenue = useTenantRevenue();
  const audit = useAuditLog({ limit: 25 });

  const counters = useMemo(() => deriveCounters(orders.data?.orders ?? []), [orders.data]);

  const tableOrders = useMemo(() => {
    const list = ordersTable.data?.orders ?? [];
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (o) =>
        o.orderNumber.toLowerCase().includes(q) || (o.customerName ?? "").toLowerCase().includes(q)
    );
  }, [ordersTable.data, search]);

  const isLoading = orders.isLoading || vendors.isLoading || riders.isLoading || revenue.isLoading;

  return (
    <div className="space-y-8 p-2 md:p-4">
      <FoodgoHeader
        tenantName={branding.name}
        isLoading={isLoading}
        onRefresh={() => {
          void orders.refetch();
          void ordersTable.refetch();
          void vendors.refetch();
          void riders.refetch();
          void revenue.refetch();
          void audit.refetch();
        }}
      />

      <FoodgoCounters counters={counters} />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <FoodgoRevenueCards
            revenue={revenue.data?.revenue ?? 0}
            penalty={revenue.data?.penalty ?? 0}
            currency={revenue.data?.currency ?? DEFAULT_CURRENCY}
            isLoading={revenue.isLoading}
            error={revenue.isError ? t("errors.loadFailed") : null}
          />
        </div>
        <FoodgoFleetCard
          vendorsCount={vendors.data?.count ?? 0}
          ridersCount={riders.data?.count ?? 0}
          isLoading={vendors.isLoading || riders.isLoading}
        />
      </div>

      <FoodgoOrdersTable
        orders={tableOrders}
        isLoading={ordersTable.isLoading}
        error={ordersTable.isError ? t("errors.loadFailed") : null}
        status={statusFilter}
        onStatusChange={setStatusFilter}
        search={search}
        onSearchChange={setSearch}
      />

      <FoodgoAuditFeed
        items={audit.data?.items ?? []}
        isLoading={audit.isLoading}
        error={audit.isError ? t("errors.loadFailed") : null}
      />
    </div>
  );
}

// ─── Counter derivation ────────────────────────────────────────────────
type Counters = {
  pending: number;
  assigned: number;
  onRoute: number;
  deliveredToday: number;
  failed: number;
  conflicted: number;
};

function deriveCounters(orders: Order[]): Counters {
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const todayMs = startOfDay.getTime();

  const c: Counters = {
    pending: 0,
    assigned: 0,
    onRoute: 0,
    deliveredToday: 0,
    failed: 0,
    conflicted: 0,
  };

  for (const o of orders) {
    switch (o.status) {
      case "pending_assignment":
        c.pending += 1;
        break;
      case "assigned":
      case "on_route_to_pickup":
      case "arrived_at_vendor":
      case "payment_confirmed_at_pickup":
      case "order_picked_up":
        c.assigned += 1;
        break;
      case "on_the_way":
      case "arrived_at_customer":
        c.onRoute += 1;
        break;
      case "delivered":
      case "cod_settled":
        if (o.deliveredAt && new Date(o.deliveredAt).getTime() >= todayMs) {
          c.deliveredToday += 1;
        }
        break;
      case "failed_delivery":
      case "cancelled":
      case "returned":
        c.failed += 1;
        break;
      case "conflicted":
        c.conflicted += 1;
        break;
    }
  }
  return c;
}
