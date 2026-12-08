// Dashboard stats hook — calls GET /api/v1/admin/dashboard/stats.
// The endpoint is being added in parallel; falls back to undefined gracefully.

import { useQuery } from "@tanstack/react-query";
import { axiosInstance } from "@/lib/axios/axios-instance";

export type DashboardStats = {
  totalRiders: number;
  activeRiders: number;
  codPending: number;
  pickedOrders: number;
  statusCounts: {
    unassigned: number;
    onTheWay: number;
    arrived: number;
    onDelivery: number;
  };
};

export function useDashboardStats() {
  return useQuery({
    queryKey: ["dashboard-stats"],
    queryFn: async () => {
      const res = await axiosInstance.get<DashboardStats>("/api/v1/admin/dashboard/stats");
      return res.data;
    },
    staleTime: 30_000,
    refetchInterval: 30_000,
    retry: false, // endpoint may not exist yet — don't spam retries
  });
}
