"use client";

// Pricing a partner order that arrived without a map pin.
//
// Orders from the Indolj edge can carry no coordinates (a phone order, a
// WhatsApp order, a customer who typed an address). The backend accepts them —
// refusing would cost the restaurant a large slice of real orders — but parks
// them unpriced, and refuses assignment with 422 delivery_area_required until an
// operator chooses the area here.
//
// The operator picks a ROW from this vendor's own rate card, so the price shown
// beside each option is exactly what the vendor will be billed. Nothing is
// computed in this component; the number comes from the card and the write
// echoes back what was applied.

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { MapPinOff, Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { SearchCombobox } from "@/components/shared/search-combobox";
import { serverErrorMessage } from "@/lib/axios/server-error";
import { partnerQuotedFee } from "@/lib/orders/awaiting-area";
import { useSetOrderDeliveryArea, useVendorAreaRatesAdmin, type Order } from "@/hooks/use-foodgo";

interface DeliveryAreaPickerProps {
  order: Order;
}

export function DeliveryAreaPicker({ order }: DeliveryAreaPickerProps) {
  const t = useTranslations("admin.orderDetail.deliveryArea");
  const [areaRateId, setAreaRateId] = useState<string>("");

  // Branch tier first, vendor fallback second — the same precedence the backend
  // applies, so the list cannot offer a row the server would then refuse.
  const { data: rates, isLoading } = useVendorAreaRatesAdmin(order.vendorId, order.branchId);
  const setArea = useSetOrderDeliveryArea();

  const options = useMemo(() => {
    const rows = rates ?? [];
    return [...rows].sort(
      (a, b) =>
        // Branch-specific rows above the vendor-wide fallback…
        (a.branchId ? 0 : 1) - (b.branchId ? 0 : 1) ||
        // …then alphabetically, which is how an operator scans for an area name.
        a.area.localeCompare(b.area)
    );
  }, [rates]);

  const quoted = partnerQuotedFee(order);
  const selected = options.find((o) => o.id === areaRateId);

  function handleApply() {
    if (!areaRateId) return;
    setArea.mutate(
      { orderId: order.id, areaRateId },
      {
        onSuccess: (data) => {
          toast.success(
            t("applied", {
              area: data.customerArea ?? selected?.area ?? "",
              amount: `${order.currency} ${Number(data.deliveryCharge ?? 0).toLocaleString()}`,
            })
          );
        },
        // Surface the SERVER's reason: "belongs to a different vendor", "no
        // longer active", "already priced" are all things the operator needs to
        // read, not a generic failure.
        onError: (err: unknown) => toast.error(serverErrorMessage(err) || t("error")),
      }
    );
  }

  return (
    <Card className="gap-0 py-0 border-warning/40 bg-warning/5">
      <CardHeader className="px-5 py-4 border-b border-warning/30">
        <CardTitle className="flex items-center gap-2 text-sm font-semibold">
          <MapPinOff className="h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
          {t("title")}
        </CardTitle>
      </CardHeader>

      <CardContent className="space-y-3 p-4">
        <p className="text-xs text-muted-foreground">{t("description")}</p>

        {/* The address the customer gave, which is all the operator has to go on. */}
        {order.customerAddress && (
          <div className="rounded-[var(--radius)] border border-border bg-background p-3">
            <p className="text-[11px] uppercase tracking-wide text-muted-foreground">
              {t("customerAddress")}
            </p>
            <p className="mt-1 text-xs font-medium">{order.customerAddress}</p>
          </div>
        )}

        {isLoading ? (
          <Skeleton className="h-9 w-full" />
        ) : options.length === 0 ? (
          // No card means nothing can be priced here at all — say so plainly and
          // name the fix, rather than showing an empty dropdown.
          <p className="rounded-[var(--radius)] border border-destructive/30 bg-destructive/5 p-3 text-xs text-destructive">
            {t("noRates")}
          </p>
        ) : (
          <>
            {/* Searchable: a rate card can run to dozens of areas, and the
                operator is matching a name from the customer's address. */}
            <SearchCombobox
              value={areaRateId}
              onChange={setAreaRateId}
              ariaLabel={t("selectLabel")}
              placeholder={t("placeholder")}
              searchPlaceholder={t("searchPlaceholder")}
              emptyText={t("noMatch")}
              options={options.map((rate) => ({
                value: rate.id,
                label: rate.area,
                render: (
                  <span className="flex w-full items-center justify-between gap-3">
                    <span>{rate.area}</span>
                    {/* Money keeps LTR + tabular figures so it does not mirror
                        or jitter inside an RTL layout. */}
                    <span className="text-muted-foreground tabular-nums" dir="ltr">
                      {order.currency} {rate.price.toLocaleString()}
                      {!rate.branchId ? ` · ${t("tierVendor")}` : ""}
                    </span>
                  </span>
                ),
              }))}
            />

            {/* Their number vs ours, shown only when they differ. Identical fees
                are noise; a gap is what an operator needs to notice. */}
            {selected && quoted !== null && quoted !== selected.price && (
              <p className="text-[11px] text-muted-foreground">
                {t("quotedDiffers", {
                  quoted: `${order.currency} ${quoted.toLocaleString()}`,
                  ours: `${order.currency} ${selected.price.toLocaleString()}`,
                })}
              </p>
            )}

            <Button
              size="sm"
              onClick={handleApply}
              disabled={!areaRateId || setArea.isPending}
              className="h-8 w-full rounded-[var(--radius-pill)] text-xs"
            >
              {setArea.isPending && (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              )}
              {setArea.isPending ? t("applying") : t("apply")}
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}
