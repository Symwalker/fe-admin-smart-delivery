"use client";

// Vendor "My delivery areas" page — READ-ONLY view of the vendor's own
// area-rate card (the vendor must be able to SEE its zones). The card is
// managed by the admin (CSV import on the vendor edit page); this page only
// renders what GET /api/v1/vendor/area-rates returns for the JWT vendor.

import { useTranslations } from "next-intl";
import { AlertCircle, MapPinned } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useMyAreaRates } from "@/hooks/use-vendor";

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function VendorDeliveryAreasPage() {
  const t = useTranslations("vendor.deliveryAreas");

  const { data: rates, isLoading, isError } = useMyAreaRates();

  return (
    <div className="space-y-5">
      {/* Page header */}
      <div>
        <h1 className="text-xl font-bold text-foreground">{t("title")}</h1>
        <p className="text-sm text-muted-foreground mt-0.5">{t("description")}</p>
      </div>

      <Card className="gap-0 py-0 max-w-2xl">
        <CardHeader className="px-5 py-4 border-b border-border">
          <div className="flex items-center justify-between gap-3">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <MapPinned className="h-4 w-4 text-muted-foreground" />
              {t("cardTitle")}
            </CardTitle>
            {rates && rates.length > 0 && (
              <Badge variant="secondary" className="text-xs">
                {t("count", { count: rates.length })}
              </Badge>
            )}
          </div>
        </CardHeader>
        <CardContent className="p-5">
          {isLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
            </div>
          ) : isError ? (
            <div className="flex items-center gap-2 text-sm text-destructive">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {t("error")}
            </div>
          ) : !rates || rates.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("empty")}</p>
          ) : (
            <div className="max-h-[32rem] overflow-y-auto rounded-[var(--radius)] border border-border">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-muted/60 backdrop-blur">
                  <tr className="text-muted-foreground text-xs">
                    <th className="px-4 py-2.5 text-start font-medium">{t("columns.tier")}</th>
                    <th className="px-4 py-2.5 text-start font-medium">{t("columns.area")}</th>
                    <th className="px-4 py-2.5 text-end font-medium">{t("columns.price")}</th>
                  </tr>
                </thead>
                <tbody>
                  {rates.map((rate) => {
                    // Which tier this row belongs to: one branch's own rate, or
                    // the vendor-wide fallback that covers every branch without
                    // its own. `tier` is server-declared; derive it from
                    // branchId on a backend that has not shipped the field.
                    const tier = rate.tier ?? (rate.branchId ? "branch" : "vendor");
                    return (
                      <tr key={rate.id} className="border-t border-border/60">
                        <td className="px-4 py-2">
                          <Badge
                            variant={tier === "branch" ? "default" : "secondary"}
                            className="text-[10px] font-medium"
                          >
                            {tier === "branch" ? t("tier.branch") : t("tier.vendor")}
                          </Badge>
                        </td>
                        <td className="px-4 py-2">{rate.area}</td>
                        <td className="px-4 py-2 text-end tabular-nums" dir="ltr">
                          {rate.price}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
