"use client";

// One of the normal_wallet flow cards — COD received, or fees deducted — with
// its OWN date filter. The two cards deliberately don't share a range: a vendor
// reconciling last month's COD may be looking at this week's fees.

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ArrowDownLeft, ArrowUpRight } from "lucide-react";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/tailwindUtils/utils";
import { useVendorWalletFlows } from "@/hooks/use-vendor-wallet";
import { formatMoneyWithCurrency } from "@/lib/money/money";
import {
  FLOW_PRESETS,
  isValidRange,
  presetRange,
  type FlowPreset,
  type FlowRange,
} from "@/lib/wallet/flow-range";

export function WalletFlowCard({
  kind,
  branchId,
  locale,
  currency,
}: {
  kind: "codIn" | "feesOut";
  branchId: string | null;
  locale: string;
  currency: string;
}) {
  const t = useTranslations("vendor.wallet.flows");
  const [preset, setPreset] = useState<FlowPreset>("thisMonth");
  const [custom, setCustom] = useState<FlowRange>({ from: null, to: null });

  const range = preset === "custom" ? custom : presetRange(preset);
  const valid = isValidRange(range);
  const { data, isLoading, isError } = useVendorWalletFlows(branchId, range, { enabled: valid });
  const flow = data?.[kind];

  const isIn = kind === "codIn";
  const Icon = isIn ? ArrowDownLeft : ArrowUpRight;

  return (
    <div
      className="flex flex-col gap-3 rounded-[var(--radius)] border border-border bg-card p-4"
      data-testid={`wallet-flow-${kind}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-muted-foreground">{t(`${kind}.label`)}</p>
          <p
            className={cn(
              "mt-1 text-2xl font-bold tabular-nums",
              isIn ? "text-success" : "text-destructive"
            )}
          >
            <bdi dir="ltr">
              {!valid
                ? "—"
                : isLoading
                  ? "—"
                  : isError
                    ? "—"
                    : formatMoneyWithCurrency(flow?.amount ?? 0, locale, currency)}
            </bdi>
          </p>
          <p className="text-[11px] leading-snug text-muted-foreground">
            {isError ? t("error") : t("orders", { count: flow?.orders ?? 0 })}
          </p>
        </div>
        <span
          className={cn(
            "flex h-10 w-10 shrink-0 items-center justify-center rounded-full",
            isIn ? "bg-success/10 text-success" : "bg-destructive/10 text-destructive"
          )}
          aria-hidden
        >
          <Icon className="h-5 w-5" />
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Select value={preset} onValueChange={(v) => setPreset(v as FlowPreset)}>
          <SelectTrigger
            className="h-8 w-40 text-xs"
            aria-label={t("rangeLabel")}
            data-testid={`wallet-flow-${kind}-preset`}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {FLOW_PRESETS.map((p) => (
              <SelectItem key={p} value={p}>
                {t(`presets.${p}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {preset === "custom" && (
          <>
            <Input
              type="date"
              dir="ltr"
              aria-label={t("from")}
              value={custom.from ?? ""}
              max={custom.to ?? undefined}
              onChange={(e) => setCustom((c) => ({ ...c, from: e.target.value || null }))}
              className="h-8 w-36 text-xs"
            />
            <Input
              type="date"
              dir="ltr"
              aria-label={t("to")}
              value={custom.to ?? ""}
              min={custom.from ?? undefined}
              onChange={(e) => setCustom((c) => ({ ...c, to: e.target.value || null }))}
              className="h-8 w-36 text-xs"
            />
          </>
        )}
      </div>
      {!valid && <p className="text-[11px] text-destructive">{t("invalidRange")}</p>}
      <p className="text-[11px] leading-snug text-muted-foreground">{t(`${kind}.hint`)}</p>
    </div>
  );
}
