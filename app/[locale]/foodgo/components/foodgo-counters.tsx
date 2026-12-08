"use client";

import { Card, CardContent } from "@/components/ui/card";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Navigation2,
  PackageCheck,
  XCircle,
} from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

interface CountersProps {
  counters: {
    pending: number;
    assigned: number;
    onRoute: number;
    deliveredToday: number;
    failed: number;
    conflicted: number;
  };
}

export function FoodgoCounters({ counters }: CountersProps) {
  const t = useTranslations("foodgo.counters");

  const tiles: Array<{
    key: keyof CountersProps["counters"];
    icon: ReactNode;
    accent: string;
  }> = [
    { key: "pending", icon: <Clock className="h-5 w-5" />, accent: "text-amber-500" },
    { key: "assigned", icon: <PackageCheck className="h-5 w-5" />, accent: "text-blue-500" },
    { key: "onRoute", icon: <Navigation2 className="h-5 w-5" />, accent: "text-indigo-500" },
    {
      key: "deliveredToday",
      icon: <CheckCircle2 className="h-5 w-5" />,
      accent: "text-emerald-500",
    },
    { key: "failed", icon: <XCircle className="h-5 w-5" />, accent: "text-rose-500" },
    {
      key: "conflicted",
      icon: <AlertTriangle className="h-5 w-5" />,
      accent: "text-orange-500",
    },
  ];

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
      {tiles.map((tile) => (
        <Card key={tile.key}>
          <CardContent className="flex items-center justify-between gap-3 px-4">
            <div>
              <p className="text-xs text-muted-foreground uppercase tracking-wide">{t(tile.key)}</p>
              <p className="text-2xl font-semibold mt-1">{counters[tile.key]}</p>
            </div>
            <div className={tile.accent}>{tile.icon}</div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
