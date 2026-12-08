"use client";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from "recharts";

import { TrendingUpIcon } from "@/lib/icons/icons";
import { useTranslations } from "next-intl";
import { ChartCard } from "./ChartCard";
import type { DailyOrderPoint } from "@/hooks/use-dashboard-report";

interface RevenueChartProps {
  data?: DailyOrderPoint[];
  isLoading?: boolean;
}

export function RevenueChart({ data, isLoading = false }: RevenueChartProps) {
  const t = useTranslations("dashboard");

  // Empty placeholder when no data yet (avoids rendering a broken chart)
  const chartData = data ?? [];

  return (
    <ChartCard
      title={t("charts.dailyOrders.title")}
      description={t("charts.dailyOrders.description")}
      icon={TrendingUpIcon}
      badge={t("charts.dailyOrders.badge")}
      isLoading={isLoading}
    >
      <ResponsiveContainer width="100%" height={300}>
        <AreaChart data={chartData}>
          <defs>
            <linearGradient id="colorOrders" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.8} />
              <stop offset="95%" stopColor="#3b82f6" stopOpacity={0.1} />
            </linearGradient>
            <linearGradient id="colorDelivered" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#10b981" stopOpacity={0.8} />
              <stop offset="95%" stopColor="#10b981" stopOpacity={0.1} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" />
          <XAxis dataKey="date" tick={{ fontSize: 11 }} />
          <YAxis allowDecimals={false} />
          <Tooltip />
          <Legend />
          <Area
            type="monotone"
            dataKey="orders"
            stroke="#3b82f6"
            fillOpacity={1}
            fill="url(#colorOrders)"
            name={t("charts.dailyOrders.seriesOrders")}
          />
          <Area
            type="monotone"
            dataKey="delivered"
            stroke="#10b981"
            fillOpacity={1}
            fill="url(#colorDelivered)"
            name={t("charts.dailyOrders.seriesDelivered")}
          />
        </AreaChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}
