// Dashboard reporting hook — real FoodGo order analytics for /[locale]/dashboard.
// Backed by:
//   - operators: GET /api/v1/admin/reports/overview?days=N[&vendorId=]
//   - vendors:   GET /api/v1/vendor/reports/overview?days=N
// Goes through axiosInstance (auth + subdomain auto-attached) like every other
// data hook here.

import { useQuery } from "@tanstack/react-query";
import { axiosInstance } from "@/lib/axios/axios-instance";
import type { ChartDataPoint, MetricData, Order, Product } from "@/app/[locale]/dashboard/types";
import { useCurrentActor } from "@/hooks/use-current-actor";

// ─── Real chart series from the backend ─────────────────────────────────────

/** One data point in the gapless daily-orders series. */
export type DailyOrderPoint = {
  date: string;
  orders: number;
  delivered: number;
};

/** One branch in the top-branches ranking. */
export type TopBranchPoint = {
  branchId: string;
  name: string;
  vendorName: string;
  orders: number;
  delivered: number;
};

/** One slice in the status-breakdown donut. */
export type StatusBreakdownPoint = {
  status: "pending" | "assigned" | "on_the_way" | "delivered" | "cancelled";
  value: number;
  color: string;
  label: string;
};

export type DashboardReport = {
  // Legacy generic fields (still returned by backend, kept for DataSection)
  metrics: MetricData;
  revenue: ChartDataPoint[];
  sales: ChartDataPoint[];
  traffic: ChartDataPoint[];
  activity: ChartDataPoint[];
  performance: ChartDataPoint[];
  orders: Order[];
  products: Product[];
  // Real chart series
  dailyOrders: DailyOrderPoint[];
  topBranches: TopBranchPoint[];
  statusBreakdown: StatusBreakdownPoint[];
  pendingOrders: number;
};

/**
 * Role-aware dashboard report hook.
 *
 * - vendors  → GET /api/v1/vendor/reports/overview
 * - operators → GET /api/v1/admin/reports/overview (+ optional vendorId drill-down)
 *
 * `role` and `vendorId` are included in the queryKey so the two caches never
 * collide when the same browser has both roles in different tabs / sessions.
 */
export function useDashboardReport(days = 14, filterVendorId?: string) {
  const { isVendor, isOperator, role, vendorId: actorVendorId } = useCurrentActor();

  const endpoint =
    isVendor && !isOperator ? "/api/v1/vendor/reports/overview" : "/api/v1/admin/reports/overview";

  // Only pass vendorId to the admin endpoint when an operator explicitly filters
  const params: Record<string, string | number> = { days };
  if (isOperator && filterVendorId) {
    params.vendorId = filterVendorId;
  }

  return useQuery<DashboardReport>({
    queryKey: ["dashboard-report", days, role, actorVendorId ?? null, filterVendorId ?? null],
    queryFn: async () => {
      const r = await axiosInstance.get<{ success: boolean; data: DashboardReport }>(endpoint, {
        params,
      });
      return r.data.data;
    },
    // Reporting tolerates mild staleness; refresh every minute so the page
    // reflects new orders without hammering the aggregation queries.
    staleTime: 30_000,
    refetchInterval: 60_000,
  });
}
