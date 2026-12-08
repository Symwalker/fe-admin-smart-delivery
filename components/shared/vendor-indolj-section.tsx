"use client";

// Vendor ↔ Indolj merchant id.
//
// The Add-Vendor form captures this at onboarding, which only covers a vendor we
// knew was an Indolj client on day one. The common real case is the reverse — a
// vendor already trading with us signs up with Indolj later — and this section
// is the only place that can be fixed without hand-written SQL.
//
// DELIBERATELY ITS OWN SECTION, outside the vendor profile <form>, exactly like
// VendorAreaRatesSection: it owns its own mutation, and its button must never
// submit the profile form.
//
// Clearing the input UNMAPS the vendor. That is a real operation (a restaurant
// leaves Indolj) rather than a mistake to guard against, so it is offered
// plainly — but it stops their orders being accepted, so the button says so.
//
// The branch ids Indolj need are NOT here. Reading them off is an ops lookup,
// not an edit, so they live on the vendor DETAIL page
// (vendor-indolj-branch-ids.tsx) where nobody has to open Edit to find them.

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Link2, Link2Off, Loader2, Plug } from "lucide-react";

import { Button } from "@/components/ui/button/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { serverErrorMessage } from "@/lib/axios/server-error";
import { useSetVendorIndoljMerchant, useVendorIndoljMerchant } from "@/hooks/use-foodgo";

interface VendorIndoljSectionProps {
  vendorId: string;
}

export function VendorIndoljSection({ vendorId }: VendorIndoljSectionProps) {
  const t = useTranslations("admin.vendorIndolj");
  const { data, isLoading } = useVendorIndoljMerchant(vendorId);
  const setMerchant = useSetVendorIndoljMerchant();

  const saved = data?.indoljMerchantId ?? null;
  const [value, setValue] = useState("");
  const trimmed = value.trim();
  const next = trimmed === "" ? null : trimmed;
  const dirty = next !== saved;
  const unmapping = saved !== null && next === null;

  function handleSave() {
    setMerchant.mutate(
      { vendorId, indoljMerchantId: next },
      {
        onSuccess: (res) =>
          toast.success(
            res.indoljMerchantId ? t("mapped", { id: res.indoljMerchantId }) : t("unmapped")
          ),
        // The server knows WHICH vendor holds a clashing id; a generic message
        // would send the operator hunting for it.
        onError: (err: unknown) => toast.error(serverErrorMessage(err) || t("error")),
      }
    );
  }

  return (
    <Card className="gap-0 py-0">
      <CardHeader className="px-5 py-4 border-b border-border">
        <div className="flex items-center justify-between gap-3">
          <CardTitle className="flex items-center gap-2 text-sm font-semibold">
            <Plug className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            {t("title")}
          </CardTitle>
          {!isLoading &&
            (saved ? (
              <Badge className="rounded-full border border-success/30 bg-success/10 text-success text-[10px] font-medium">
                <Link2 className="h-3 w-3 me-1 shrink-0" aria-hidden="true" />
                {t("statusMapped")}
              </Badge>
            ) : (
              <Badge variant="secondary" className="rounded-full text-[10px]">
                {t("statusUnmapped")}
              </Badge>
            ))}
        </div>
      </CardHeader>

      <CardContent className="space-y-3 p-4">
        <p className="text-xs text-muted-foreground">{t("description")}</p>

        {isLoading ? (
          <Skeleton className="h-9 w-full max-w-sm" />
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <Input
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder={t("placeholder")}
              aria-label={t("inputLabel")}
              maxLength={64}
              // Their ids are numeric strings — keep them LTR so they do not
              // mirror inside an RTL form.
              dir="ltr"
              className="h-9 max-w-xs bg-background text-xs tabular-nums"
            />
            <Button
              size="sm"
              variant={unmapping ? "outline" : "default"}
              onClick={handleSave}
              disabled={!dirty || setMerchant.isPending}
              className={
                unmapping
                  ? "h-9 rounded-[var(--radius-pill)] border-destructive/30 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
                  : "h-9 rounded-[var(--radius-pill)] text-xs"
              }
            >
              {setMerchant.isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : unmapping ? (
                <Link2Off className="h-3.5 w-3.5" aria-hidden="true" />
              ) : null}
              {setMerchant.isPending ? t("saving") : unmapping ? t("unmap") : t("save")}
            </Button>
          </div>
        )}

        {/* Named while the operator can still change their mind, not after. */}
        {unmapping && !setMerchant.isPending && (
          <p className="text-xs text-destructive">{t("unmapWarning")}</p>
        )}
      </CardContent>
    </Card>
  );
}
