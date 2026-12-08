"use client";

// The vendor's view of a COD settlement claim: rider, amount, the snapshot
// orders and the SERVER's outcome. Replaces the Trip ID row a claim does not
// have (orderId is NULL) — never link to /vendor/orders/null.
//
// Order NUMBERS: the claim read model carries order ids only. They are named
// from the vendor-orders list the settlements page already caches (same query
// key, no extra round trip on a warm cache); an id outside that page falls back
// to its short form rather than a guess.

import Link from "next/link";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/tailwindUtils/utils";
import type { CodSettlementOutcome, Conflict } from "@/hooks/use-conflicts";
import { useCurrentLocale } from "@/hooks/use-current-locale";
import { codClaimOutcome } from "@/lib/conflicts/cod-settlement";
import { formatMoneyWithCurrency, isolateLtr } from "@/lib/money/money";
import { formatTenantDateTime } from "@/lib/dates/tenant-time";

export function codOutcomeBadgeClass(outcome: CodSettlementOutcome): string {
  switch (outcome) {
    case "cleared":
      return "bg-success/10 text-success border-success/20";
    case "rejected":
      return "bg-destructive/10 text-destructive border-destructive/20";
    default:
      return "bg-warning/10 text-warning border-warning/20";
  }
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-xs font-medium text-foreground text-end">{children}</span>
    </div>
  );
}

export function CodClaimSummary({ conflict }: { conflict: Conflict }) {
  const t = useTranslations("vendor.codClaim");
  const tConflicts = useTranslations("vendor.conflicts");
  const locale = useCurrentLocale();
  const claim = conflict.codSettlement;
  const outcome = codClaimOutcome(conflict);

  if (!claim) return null;

  const outcomeText =
    outcome === "cleared"
      ? t("outcome.cleared", {
          amount: isolateLtr(
            formatMoneyWithCurrency(claim.clearedAmount ?? claim.claimAmount, locale)
          ),
        })
      : outcome
        ? t(`outcome.${outcome}`)
        : null;

  return (
    <div className="space-y-4">
      {conflict.riderName && <Row label={tConflicts("detail.rider")}>{conflict.riderName}</Row>}

      <Row label={t("detail.claimAmount")}>
        <span className="tabular-nums" dir="ltr">
          {formatMoneyWithCurrency(claim.claimAmount, locale)}
        </span>
      </Row>

      <Row label={t("detail.orderCount")}>
        <span className="tabular-nums" dir="ltr">
          {claim.orderCount}
        </span>
      </Row>

      <Row label={t("detail.claimedAt")}>
        <span className="text-muted-foreground tabular-nums" dir="ltr">
          {formatTenantDateTime(claim.snapshotAt)}
        </span>
      </Row>

      {outcome && outcomeText && (
        <Row label={t("detail.outcome")}>
          <Badge
            className={cn(
              "text-[10px] px-2 py-0.5 rounded-full border font-medium",
              codOutcomeBadgeClass(outcome)
            )}
          >
            {outcomeText}
          </Badge>
        </Row>
      )}

      {claim.orderIds.length > 0 && (
        <div className="space-y-1.5">
          <span className="text-xs text-muted-foreground">{t("detail.orders")}</span>
          <ul className="flex flex-wrap gap-1.5">
            {claim.orderIds.map((id, i) => (
              <li key={id}>
                <Link
                  href={`/${locale}/vendor/orders/${id}`}
                  className="inline-block rounded-full border border-border bg-muted/30 px-2 py-0.5 font-mono text-[11px] text-primary hover:bg-muted"
                  dir="ltr"
                >
                  {claim.orderNumbers?.[i] ?? id.slice(0, 8)}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
