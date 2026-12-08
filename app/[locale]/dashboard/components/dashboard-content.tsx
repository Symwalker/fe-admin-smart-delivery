"use client";

import { DashboardProps } from "../types";
import { ChartsSection } from "./charts/ChartsSection";
import { DashboardHeader } from "./dashboard-header";
import { DataSection } from "./data/data-section";
import { MetricsSection } from "./metrics/metrics-section";
import { PerformanceStats } from "./performance/performance-stats";
import { DashboardOrders } from "./dashboard-orders";
import { useDashboardReport } from "@/hooks/use-dashboard-report";
import { logger } from "@/logger/logger";

export function DashboardContent({ isLoading: externalLoading = false }: DashboardProps) {
  // Live FoodGo analytics from the backend.
  // The hook is role-aware: vendors hit /vendor/reports/overview,
  // operators hit /admin/reports/overview.
  const { data: report, isLoading, isFetching, refetch } = useDashboardReport();

  const combinedLoading = (isLoading || externalLoading) && !report;

  const handleRefresh = async () => {
    await refetch();
  };

  const handleSettings = () => {
    logger.info("Settings clicked");
  };

  return (
    <div className="space-y-10 p-6">
      {/* Dashboard Header with Actions */}
      <DashboardHeader
        onRefresh={handleRefresh}
        onSettings={handleSettings}
        isLoading={isFetching}
      />

      {/* Orders — list + create (the operational core of the dashboard) */}
      <DashboardOrders />

      {/* Metrics Cards Section — role-aware, self-fetches real FoodGo data */}
      <MetricsSection />

      {/* Charts Section — three real series from the backend */}
      <ChartsSection
        data={
          report
            ? {
                dailyOrders: report.dailyOrders,
                topBranches: report.topBranches,
                statusBreakdown: report.statusBreakdown,
              }
            : undefined
        }
        isLoading={combinedLoading}
      />

      {/* Data Tables Section */}
      <DataSection
        data={{
          products: report?.products,
          orders: report?.orders,
        }}
        isLoading={combinedLoading}
      />

      {/* Quick Stats Footer */}
      <PerformanceStats isLoading={combinedLoading} />
    </div>
  );
}
