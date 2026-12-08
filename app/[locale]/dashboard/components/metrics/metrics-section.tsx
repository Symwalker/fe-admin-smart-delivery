"use client";

import { useMemo } from "react";
import {
  ShoppingCart,
  CheckCircle2,
  Clock,
  Truck,
  DollarSign,
  Bike,
  Store,
  AlertTriangle,
  XCircle,
  RotateCcw,
} from "lucide-react";
import { useTranslations } from "next-intl";
import {
  useOrdersList,
  useVendorsList,
  useRidersList,
  useTenantRevenue,
  type Order,
} from "@/hooks/use-foodgo";
import { useVendorDashboardStats } from "@/hooks/use-vendor";
import { useCurrentActor } from "@/hooks/use-current-actor";
import { MetricCard } from "./metrics-card";
import { BaseGrid } from "@/components/shared/base-grid";
import { MetricCardSkeleton } from "../loading/dashboard-loading";
import { DEFAULT_CURRENCY } from "@/lib/money/money";

// ─── Operator counter derivation ──────────────────────────────────────────────

type OperatorCounters = {
  total: number;
  pending: number;
  assigned: number;
  onRoute: number;
  deliveredToday: number;
  failed: number;
  conflicted: number;
};

function deriveCounters(orders: Order[]): OperatorCounters {
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const todayMs = startOfDay.getTime();

  const c: OperatorCounters = {
    total: orders.length,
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

// ─── Operator metrics ─────────────────────────────────────────────────────────

function OperatorMetrics() {
  const t = useTranslations("dashboard");

  const ordersQuery = useOrdersList({ limit: 100 });
  const vendorsQuery = useVendorsList();
  const ridersQuery = useRidersList();
  const revenueQuery = useTenantRevenue();

  const counters = useMemo(
    () => deriveCounters(ordersQuery.data?.orders ?? []),
    [ordersQuery.data]
  );

  const isLoading =
    (ordersQuery.isLoading ||
      vendorsQuery.isLoading ||
      ridersQuery.isLoading ||
      revenueQuery.isLoading) &&
    !ordersQuery.data &&
    !vendorsQuery.data &&
    !ridersQuery.data &&
    !revenueQuery.data;

  const currency = revenueQuery.data?.currency ?? DEFAULT_CURRENCY;
  const revenueValue = revenueQuery.data?.revenue ?? 0;

  const metrics = [
    {
      title: t("metrics.totalOrders"),
      value: counters.total,
      icon: ShoppingCart,
      color: "info" as const,
      description: t("metrics.descriptions.totalOrders"),
    },
    {
      title: t("metrics.deliveredToday"),
      value: counters.deliveredToday,
      icon: CheckCircle2,
      color: "success" as const,
      description: t("metrics.descriptions.deliveredToday"),
    },
    {
      title: t("metrics.pending"),
      value: counters.pending,
      icon: Clock,
      color: "warning" as const,
      description: t("metrics.descriptions.pending"),
    },
    {
      title: t("metrics.onTheWay"),
      value: counters.onRoute,
      icon: Truck,
      color: "info" as const,
      description: t("metrics.descriptions.onTheWay"),
    },
    {
      title: t("metrics.revenue"),
      value: revenueValue,
      icon: DollarSign,
      prefix: `${currency} `,
      color: "success" as const,
      description: t("metrics.descriptions.revenue"),
    },
    {
      title: t("metrics.riders"),
      value: ridersQuery.data?.count ?? 0,
      icon: Bike,
      color: "default" as const,
      description: t("metrics.descriptions.riders"),
    },
    {
      title: t("metrics.vendors"),
      value: vendorsQuery.data?.count ?? 0,
      icon: Store,
      color: "default" as const,
      description: t("metrics.descriptions.vendors"),
    },
    {
      title: t("metrics.conflicted"),
      value: counters.conflicted,
      icon: AlertTriangle,
      color: "danger" as const,
      description: t("metrics.descriptions.conflicted"),
    },
  ];

  return (
    <BaseGrid columns={{ sm: 1, md: 2, lg: 4 }}>
      {isLoading
        ? Array.from({ length: 8 }).map((_, index) => <MetricCardSkeleton key={index} />)
        : metrics.map((metric, index) => (
            <MetricCard
              key={index}
              title={metric.title}
              value={metric.value}
              icon={metric.icon}
              prefix={metric.prefix}
              description={metric.description}
              color={metric.color}
              fromLastMonthText={t("metrics.fromLastMonth")}
            />
          ))}
    </BaseGrid>
  );
}

// ─── Vendor metrics ───────────────────────────────────────────────────────────

function VendorMetrics() {
  const t = useTranslations("vendor");

  const { data: stats, isLoading } = useVendorDashboardStats();

  const metrics = [
    {
      title: t("dashboard.totalOrders"),
      value: stats?.totalOrders ?? 0,
      icon: ShoppingCart,
      color: "info" as const,
    },
    {
      title: t("dashboard.deliveredOrders"),
      value: stats?.deliveredOrders ?? 0,
      icon: CheckCircle2,
      color: "success" as const,
    },
    {
      title: t("dashboard.pendingOrders"),
      value: stats?.pendingOrders ?? 0,
      icon: Clock,
      color: "warning" as const,
    },
    {
      title: t("dashboard.codPending"),
      value: stats?.codPending ?? 0,
      icon: DollarSign,
      color: "default" as const,
    },
    {
      title: t("dashboard.cancelledOrders"),
      value: stats?.cancelledOrders ?? 0,
      icon: XCircle,
      color: "danger" as const,
    },
    // #11 — daily tiles: today's returns + delivery charges collected.
    {
      title: t("dashboard.returnOrdersToday"),
      value: stats?.returnOrdersToday ?? 0,
      icon: RotateCcw,
      color: "danger" as const,
    },
    {
      title: t("dashboard.deliveryChargesToday"),
      value: stats?.deliveryChargesToday ?? 0,
      icon: Truck,
      color: "info" as const,
    },
  ];

  return (
    <BaseGrid columns={{ sm: 1, md: 2, lg: 4 }}>
      {isLoading && !stats
        ? Array.from({ length: 7 }).map((_, index) => <MetricCardSkeleton key={index} />)
        : metrics.map((metric, index) => (
            <MetricCard
              key={index}
              title={metric.title}
              value={metric.value}
              icon={metric.icon}
              color={metric.color}
              fromLastMonthText=""
            />
          ))}
    </BaseGrid>
  );
}

// ─── Role-aware wrapper ────────────────────────────────────────────────────────

export function MetricsSection() {
  const t = useTranslations("dashboard");
  const { isVendor, isOperator } = useCurrentActor();

  return (
    <section className="space-y-6">
      <div className="mb-8">
        <h2 className="text-2xl font-bold tracking-tight">{t("sections.metrics")}</h2>
        <p className="text-muted-foreground">{t("sections.metricsDescription")}</p>
      </div>

      {isVendor && !isOperator ? <VendorMetrics /> : <OperatorMetrics />}
    </section>
  );
}
