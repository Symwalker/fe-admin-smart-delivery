"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Bike, Store } from "lucide-react";
import { useTranslations } from "next-intl";

interface FleetProps {
  vendorsCount: number;
  ridersCount: number;
  isLoading?: boolean;
}

export function FoodgoFleetCard({ vendorsCount, ridersCount, isLoading = false }: FleetProps) {
  const t = useTranslations("foodgo.fleet");

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("title")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <Row
          icon={<Store className="h-5 w-5 text-blue-500" />}
          label={t("vendorsActive")}
          value={isLoading ? "—" : t("vendorsCount", { count: vendorsCount })}
          number={vendorsCount}
          isLoading={isLoading}
        />
        <Row
          icon={<Bike className="h-5 w-5 text-emerald-500" />}
          label={t("ridersOnline")}
          value={isLoading ? "—" : t("ridersCount", { count: ridersCount })}
          number={ridersCount}
          isLoading={isLoading}
        />
      </CardContent>
    </Card>
  );
}

function Row({
  icon,
  label,
  value,
  number,
  isLoading,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  number: number;
  isLoading?: boolean;
}) {
  return (
    <div className="flex items-center justify-between rounded-md border bg-card p-3">
      <div className="flex items-center gap-3">
        <div className="flex h-9 w-9 items-center justify-center rounded-md bg-muted">{icon}</div>
        <div>
          <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
          <p className="text-sm">{value}</p>
        </div>
      </div>
      <p className="text-2xl font-semibold tabular-nums">{isLoading ? "—" : number}</p>
    </div>
  );
}
