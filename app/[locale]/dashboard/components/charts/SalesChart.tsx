"use client";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from "recharts";
import { BarChartIcon } from "@/lib/icons/icons";
import { useTranslations } from "next-intl";
import type { TopBranchPoint } from "@/hooks/use-dashboard-report";
import { ChartCard } from "./ChartCard";

interface SalesChartProps {
  data?: TopBranchPoint[];
  isLoading?: boolean;
}

export function SalesChart({ data, isLoading = false }: SalesChartProps) {
  const t = useTranslations("dashboard");

  const chartData = data ?? [];

  return (
    <ChartCard
      title={t("charts.topBranches.title")}
      description={t("charts.topBranches.description")}
      icon={BarChartIcon}
      isLoading={isLoading}
    >
      <ResponsiveContainer width="100%" height={300}>
        <BarChart data={chartData}>
          <CartesianGrid strokeDasharray="3 3" />
          <XAxis
            dataKey="name"
            tick={{ fontSize: 11 }}
            tickFormatter={(v: string) => (v.length > 12 ? `${v.slice(0, 12)}…` : v)}
          />
          <YAxis allowDecimals={false} />
          <Tooltip
            formatter={(value: number, name: string) => [value, name]}
            labelFormatter={(label: string) => label}
          />
          <Legend />
          <Bar
            dataKey="orders"
            fill="#3b82f6"
            name={t("charts.topBranches.seriesOrders")}
            radius={[4, 4, 0, 0]}
          />
          <Bar
            dataKey="delivered"
            fill="#10b981"
            name={t("charts.topBranches.seriesDelivered")}
            radius={[4, 4, 0, 0]}
          />
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}
