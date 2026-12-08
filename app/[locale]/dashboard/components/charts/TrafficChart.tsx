"use client";
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip, Legend } from "recharts";

import { PieChartIcon } from "@/lib/icons/icons";
import { useTranslations } from "next-intl";
import type { StatusBreakdownPoint } from "@/hooks/use-dashboard-report";
import { ChartCard } from "./ChartCard";

interface TrafficChartProps {
  data?: StatusBreakdownPoint[];
  isLoading?: boolean;
}

export function TrafficChart({ data, isLoading = false }: TrafficChartProps) {
  const t = useTranslations("dashboard");

  const chartData = data ?? [];

  return (
    <ChartCard
      title={t("charts.statusBreakdown.title")}
      description={t("charts.statusBreakdown.description")}
      icon={PieChartIcon}
      isLoading={isLoading}
    >
      <ResponsiveContainer width="100%" height={300}>
        <PieChart>
          <Pie
            data={chartData}
            cx="50%"
            cy="50%"
            innerRadius={60}
            outerRadius={100}
            paddingAngle={5}
            dataKey="value"
            nameKey="label"
          >
            {chartData.map((entry, index) => (
              <Cell key={`cell-${index}`} fill={entry.color} />
            ))}
          </Pie>
          <Tooltip formatter={(value: number, name: string) => [value, name]} />
          <Legend />
        </PieChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}
