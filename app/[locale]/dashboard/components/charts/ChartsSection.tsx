"use client";
import { useTranslations } from "next-intl";
import Heading from "@/components/shared/heading";
import { BaseGrid } from "@/components/shared/base-grid";
import { RevenueChart } from "./RevenueChart";
import { SalesChart } from "./SalesChart";
import { TrafficChart } from "./TrafficChart";
import type {
  DailyOrderPoint,
  TopBranchPoint,
  StatusBreakdownPoint,
} from "@/hooks/use-dashboard-report";

interface ChartsSectionProps {
  data?: {
    dailyOrders?: DailyOrderPoint[];
    topBranches?: TopBranchPoint[];
    statusBreakdown?: StatusBreakdownPoint[];
  };
  isLoading?: boolean;
}

export function ChartsSection({ data, isLoading = false }: ChartsSectionProps) {
  const t = useTranslations("dashboard");

  return (
    <section className="space-y-6">
      <Heading
        title={t("sections.charts")}
        description={t("sections.chartsDescription")}
        className="mb-8"
      />

      <div className="space-y-6">
        {/* Daily Orders — full width area chart */}
        <RevenueChart data={data?.dailyOrders} isLoading={isLoading} />

        {/* Top Branches + Status Breakdown — two columns */}
        <BaseGrid columns={{ sm: 1, md: 2 }}>
          <SalesChart data={data?.topBranches} isLoading={isLoading} />
          <TrafficChart data={data?.statusBreakdown} isLoading={isLoading} />
        </BaseGrid>
      </div>
    </section>
  );
}
