"use client";

// "Riders holding your COD" — one card per rider currently holding pending COD
// for this vendor, with the claim CTA. Owner-only: the caller renders this only
// when canRaiseCodSettlement() is true, and the query is gated the same way, so
// a sub-user never fires a request the server must 403.
//
// Amounts are the SERVER's (`pendingAmount`, from pendingCodSumSql) — this strip
// never adds order money up. A rider with an active claim shows the badge and a
// link to it instead of a second CTA.

import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { HandCoins } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button/button";
import {
  RaiseCodSettlementDialog,
  candidateLabel,
} from "@/components/shared/raise-cod-settlement-dialog";
import { useCodSettlementCandidates } from "@/hooks/use-conflicts";
import { useCurrentLocale } from "@/hooks/use-current-locale";
import { formatMoneyWithCurrency } from "@/lib/money/money";
import { formatTenantDate } from "@/lib/dates/tenant-time";

export function CodClaimCandidatesStrip() {
  const t = useTranslations("vendor.codClaim");
  const locale = useCurrentLocale();
  const { data: candidates = [] } = useCodSettlementCandidates();
  const [riderId, setRiderId] = useState<string | null>(null);

  // Nothing to claim is not news — no empty card on a vendor's main screen.
  if (candidates.length === 0) return null;

  return (
    <section className="mb-4 space-y-2" aria-labelledby="cod-claim-strip-title">
      <div className="flex items-center gap-2">
        <HandCoins className="h-4 w-4 text-warning shrink-0" />
        <h2 id="cod-claim-strip-title" className="text-sm font-semibold text-foreground">
          {t("stripTitle")}
        </h2>
      </div>
      <p className="text-xs text-muted-foreground">{t("stripHint")}</p>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {candidates.map((c) => (
          <div
            key={c.riderId}
            className="bg-card rounded-[var(--radius)] border border-border p-4 flex flex-col gap-3"
          >
            <div className="flex items-start justify-between gap-2 min-w-0">
              <div className="min-w-0">
                <p className="text-sm font-medium text-foreground truncate">{candidateLabel(c)}</p>
                {c.riderPhone && (
                  <p className="text-xs text-muted-foreground tabular-nums" dir="ltr">
                    {c.riderPhone}
                  </p>
                )}
              </div>
              <div className="text-end shrink-0">
                <p className="text-sm font-bold tabular-nums" dir="ltr">
                  {formatMoneyWithCurrency(c.pendingAmount, locale)}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {t("orders", { count: c.orderCount })}
                </p>
              </div>
            </div>

            {c.oldestDeliveredAt && (
              <p className="text-[11px] text-muted-foreground">
                {t("oldest", { date: formatTenantDate(c.oldestDeliveredAt) })}
              </p>
            )}

            {c.openConflictId ? (
              <div className="flex items-center justify-between gap-2">
                <Badge className="text-[10px] px-2 py-0.5 rounded-full border font-medium bg-warning/10 text-warning border-warning/20">
                  {t("badge")}
                </Badge>
                <Link
                  href={`/${locale}/vendor/conflicts/${c.openConflictId}`}
                  className="text-xs font-medium text-primary underline underline-offset-2"
                >
                  {t("viewClaim")}
                </Link>
              </div>
            ) : (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setRiderId(c.riderId)}
                className="rounded-[var(--radius-pill)] text-xs h-8 border-primary text-primary hover:bg-primary/10"
              >
                {t("cta")}
              </Button>
            )}
          </div>
        ))}
      </div>

      <RaiseCodSettlementDialog
        open={riderId !== null}
        onOpenChange={(open) => !open && setRiderId(null)}
        initialRiderId={riderId}
      />
    </section>
  );
}
