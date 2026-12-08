"use client";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Coins, ShieldAlert } from "lucide-react";
import { useTranslations } from "next-intl";

interface RevenueProps {
  revenue: number;
  penalty: number;
  currency: string;
  isLoading?: boolean;
  error?: string | null;
}

export function FoodgoRevenueCards({
  revenue,
  penalty,
  currency,
  isLoading = false,
  error,
}: RevenueProps) {
  const t = useTranslations("foodgo.revenue");

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("title")}</CardTitle>
        <CardDescription>{t("description")}</CardDescription>
      </CardHeader>
      <CardContent>
        {error ? (
          <p className="text-sm text-destructive">{error}</p>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Tile
              icon={<Coins className="h-5 w-5 text-emerald-500" />}
              label={t("revenue")}
              value={formatAmount(revenue, currency)}
              isLoading={isLoading}
            />
            <Tile
              icon={<ShieldAlert className="h-5 w-5 text-amber-500" />}
              label={t("penalty")}
              value={formatAmount(penalty, currency)}
              isLoading={isLoading}
            />
            <Tile
              icon={<span className="text-xl font-mono">{currency}</span>}
              label={t("currency")}
              value={currency}
              isLoading={isLoading}
            />
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function Tile({
  icon,
  label,
  value,
  isLoading,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  isLoading?: boolean;
}) {
  return (
    <div className="flex items-center gap-3 rounded-lg border bg-card p-4">
      <div className="flex h-10 w-10 items-center justify-center rounded-md bg-muted">{icon}</div>
      <div>
        <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
        <p className="text-xl font-semibold">{isLoading ? "—" : value}</p>
      </div>
    </div>
  );
}

function formatAmount(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency,
      maximumFractionDigits: 0,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toLocaleString()}`;
  }
}
