"use client";

// The branch IDs Indolj need — READ ONLY, for the vendor detail page.
//
// Our branch id is a UUID that Indolj send back as `?branch_id=…` on every
// order, so they cannot place one until someone hands them this list. That is an
// ops LOOKUP, not an edit, which is why it lives on the detail page while the
// merchant-id field itself stays behind Edit (vendor-indolj-section.tsx).
//
// Nothing here writes. The only actions are copy and download.

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Check, Copy, Download, Loader2, Plug } from "lucide-react";

import { Button } from "@/components/ui/button/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { tenantTodayYmd } from "@/lib/dates/tenant-time";
import {
  useIndoljHandover,
  useVendorBranchesAdmin,
  useVendorIndoljMerchant,
} from "@/hooks/use-foodgo";

interface VendorIndoljBranchIdsProps {
  vendorId: string;
}

export function VendorIndoljBranchIds({ vendorId }: VendorIndoljBranchIdsProps) {
  const t = useTranslations("admin.vendorIndolj");
  const { data, isLoading } = useVendorIndoljMerchant(vendorId);
  const { data: branches } = useVendorBranchesAdmin(vendorId);

  const [copied, setCopied] = useState<string | null>(null);
  // The all-vendors sheet is only fetched when the operator asks for it.
  const [wantSheet, setWantSheet] = useState(false);
  const { data: handover, isFetching: sheetLoading } = useIndoljHandover({ enabled: wantSheet });

  const merchantId = data?.indoljMerchantId ?? null;

  async function copy(text: string, key: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied((c) => (c === key ? null : c)), 1500);
    } catch {
      // Clipboard is blocked outside a secure context and in some browsers. The
      // id is on screen and selectable, so say what happened rather than
      // failing silently.
      toast.error(t("copyFailed"));
    }
  }

  // Built client-side: the sheet is a handful of rows, and a CSV endpoint would
  // be a second contract to keep in step with the JSON one.
  function buildAndDownload(rowsSource: NonNullable<typeof handover>) {
    const quote = (v: string) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
    const rows = rowsSource.flatMap((v) =>
      v.branches.map((b) =>
        [
          quote(v.vendorName ?? ""),
          quote(v.indoljMerchantId),
          quote(b.name),
          b.branchId,
          b.isActive ? "active" : "inactive",
        ].join(",")
      )
    );
    const csv = [
      "Vendor,Indolj Merchant ID,Branch,Branch ID (send as branch_id),Status",
      ...rows,
    ].join("\r\n");
    // ﻿: without the BOM Excel reads the file as the system codepage and
    // mangles non-ASCII vendor and branch names.
    const blob = new Blob([`﻿${csv}`], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    // tenantTodayYmd, not toISOString(): the latter is UTC, so a file saved at
    // 01:00 PKT would be stamped with the previous day.
    a.download = `indolj-branch-ids-${tenantTodayYmd()}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast.success(t("sheetDownloaded", { count: rows.length }));
  }

  function handleDownload() {
    if (handover) buildAndDownload(handover);
    else setWantSheet(true);
  }

  // The fetch is lazy, so the click that triggered it has to complete once the
  // data lands.
  useEffect(() => {
    if (wantSheet && handover && !sheetLoading) {
      buildAndDownload(handover);
      setWantSheet(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantSheet, handover, sheetLoading]);

  // An unmapped vendor has nothing to hand over, and showing ids would imply
  // Indolj can already use them.
  if (isLoading) return <Skeleton className="h-28 w-full" />;
  if (!merchantId) return null;

  return (
    <Card className="gap-0 py-0">
      <CardHeader className="px-5 py-4 border-b border-border">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-sm font-semibold">
            <Plug className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            {t("branchIdsTitle")}
            <Badge className="rounded-full border border-success/30 bg-success/10 text-success text-[10px] font-medium">
              {t("merchantIdBadge", { id: merchantId })}
            </Badge>
          </CardTitle>
          <Button
            variant="outline"
            size="sm"
            onClick={handleDownload}
            disabled={sheetLoading}
            className="h-8 rounded-[var(--radius-pill)] text-xs"
          >
            {sheetLoading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {t("downloadSheet")}
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-3 p-4">
        <p className="text-xs text-muted-foreground">{t("branchIdsHint")}</p>

        {!branches || branches.length === 0 ? (
          <p className="text-xs text-muted-foreground">{t("noBranches")}</p>
        ) : (
          <ul className="space-y-1">
            {branches.map((b) => (
              <li
                key={b.id}
                className="flex items-center justify-between gap-2 rounded-[var(--radius)] bg-muted/30 px-3 py-2"
              >
                <div className="min-w-0">
                  <p className="truncate text-xs font-medium">{b.name}</p>
                  {/* A UUID must never mirror or re-wrap inside an RTL layout. */}
                  <p className="truncate text-[11px] text-muted-foreground" dir="ltr">
                    {b.id}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => copy(b.id, b.id)}
                  aria-label={t("copyBranchId", { name: b.name })}
                  className="h-7 w-7 shrink-0"
                >
                  {copied === b.id ? (
                    <Check className="h-3.5 w-3.5 text-success" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
