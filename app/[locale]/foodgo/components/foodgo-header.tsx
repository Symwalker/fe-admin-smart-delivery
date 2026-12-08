"use client";

import { Button } from "@/components/ui/button/button";
import { RefreshCw } from "lucide-react";
import { useTranslations } from "next-intl";

interface FoodgoHeaderProps {
  tenantName: string;
  onRefresh?: () => void;
  isLoading?: boolean;
}

export function FoodgoHeader({ tenantName, onRefresh, isLoading = false }: FoodgoHeaderProps) {
  const t = useTranslations("foodgo");
  const tDash = useTranslations("dashboard");
  return (
    <div className="flex flex-col gap-4 pt-2 sm:flex-row sm:items-start sm:gap-6 md:pt-4">
      <div className="flex-1">
        <h1 className="text-3xl font-bold tracking-tight">{t("title")}</h1>
        <p className="text-muted-foreground">{t("description", { tenant: tenantName })}</p>
      </div>
      <div className="flex items-center gap-3">
        <Button
          variant="outline"
          size="sm"
          onClick={onRefresh}
          disabled={isLoading}
          aria-label={tDash("tooltips.refresh")}
        >
          <RefreshCw className={`h-4 w-4 me-2 ${isLoading ? "animate-spin" : ""}`} />
          {isLoading ? tDash("loading.refreshing") : tDash("actions.refresh")}
        </Button>
      </div>
    </div>
  );
}
