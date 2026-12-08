"use client";

// Vendor BRANCH WALLET (spec §C) — the portal had no wallet surface at all
// (wallet-issues #11), so the app and the portal could not agree on a number
// they never both showed.
//
// WHAT THIS SCREEN REFUSES TO DO: show one merged "balance". Three figures live
// here and they mean different things:
//
//   AVAILABLE — the branch's ledger payable. A claim on the company, and the
//               ONLY tier a withdrawal can draw on.
//   PENDING   — money from delivered COD orders whose cash a RIDER is still
//               physically holding. It is not the vendor's to withdraw and it
//               may never become company cash at all (a settle-with-vendor
//               hands it over at the counter instead).
//   RESERVED  — already-requested withdrawals, parked out of AVAILABLE until an
//               admin marks them done or rejects them (wallet-issues #10). It is
//               shown separately and never added back to Available.
//
// Merging AVAILABLE and PENDING is exactly wallet-issues #1: the app's
// withdrawal screen validated against rider-held cash and every rejection came
// back as a generic toast.
//
// SCOPE: the header branch switcher drives this page. "All branches" (owner
// only) shows the roll-up plus the VENDOR-TIER wallet; a branch selection shows
// that branch alone. A sub-user may read a branch it is assigned to — the
// vendor tier and the roll-up stay owner-only, and the server 403s regardless of
// what this page renders.
//
// The rider-level cod_float account is internal and is NEVER surfaced here.

import Link from "next/link";
import { useTranslations } from "next-intl";
import { Coins, ArrowDownToLine, Info, AlertTriangle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { VendorWalletTypeBadge } from "@/components/shared/order-badges";
import { Button } from "@/components/ui/button/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/tailwindUtils/utils";
import { useCurrentLocale } from "@/hooks/use-current-locale";
import { useFoodgoMe } from "@/hooks/use-foodgo";
import { useVendorBranchScope } from "@/contexts/branch-context";
import {
  selectWalletBranch,
  useVendorWallet,
  type VendorWalletTransaction,
} from "@/hooks/use-vendor-wallet";
import { useWithdrawalsLive } from "@/hooks/use-withdrawals-live";
import { formatLedgerAmount, formatMoneyWithCurrency, DEFAULT_CURRENCY } from "@/lib/money/money";
import { isKnownWalletEvent, walletEventMessageKey } from "@/lib/wallet/wallet-events";
import { formatTenantDateTime } from "@/lib/dates/tenant-time";
import { serverErrorStatus } from "@/lib/axios/server-error";
import { WalletFlowCard } from "./components/wallet-flow-card";

export default function VendorWalletPage() {
  const t = useTranslations("vendor.wallet");
  const tCommon = useTranslations("admin.common");
  const locale = useCurrentLocale();

  const { isVendorOwner } = useFoodgoMe();
  const { branchId, branchName, canRollUp } = useVendorBranchScope();
  const { data, isLoading, isError, error } = useVendorWallet(branchId);
  useWithdrawalsLive();

  const currency = data?.currency ?? DEFAULT_CURRENCY;
  const branch = selectWalletBranch(data, branchId);
  // Roll-up is owner-only: a sub-user is always pinned to a branch by the
  // switcher, so `isRollUp` can only be true for the Main Account.
  const isRollUp = !branchId && canRollUp;

  const available = isRollUp ? (data?.totals.available ?? 0) : (branch?.available ?? 0);
  const pending = isRollUp ? (data?.totals.pending ?? 0) : (branch?.pending ?? 0);
  const reserved = isRollUp
    ? (data?.branches ?? []).reduce((sum, b) => sum + b.reserved, 0)
    : (branch?.reserved ?? 0);

  const forbidden = serverErrorStatus(error) === 403;

  // ── ORDER-PLACEMENT FLOOR ──────────────────────────────────────────────
  //
  // The server already decides this (vendor.service.getWallet reads the same
  // getEntityAvailable the gate calls), so the figures here cannot disagree
  // with a refusal. Shown as a WARNING BEFORE the floor is reached, because the
  // alternative is a vendor discovering it from a failed order.
  //
  // Only on the roll-up view: the floor is an ENTITY rule, so showing it beside
  // one branch's balance would imply that branch is what's blocking.
  const placement = data?.placement;
  const showPlacement = isRollUp && placement?.gateEnabled === true;
  // "Close to the limit" = within one typical order's margin of it. Deliberately
  // generous: a warning that only appears at the floor is not a warning.
  const nearLimit =
    showPlacement && !placement.blocked && placement.available - placement.limit <= 500;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Coins className="h-5 w-5 text-primary shrink-0" />
          <h1 className="text-xl font-bold text-foreground">{t("title")}</h1>
          <Badge variant="outline" className="rounded-full text-[11px]">
            {isRollUp ? t("scopeAll") : (branchName ?? t("scopeBranch"))}
          </Badge>
          {/* WHICH RULES THESE NUMBERS FOLLOW. A vendor cannot reconcile their
              own wallet without it: under normal_wallet the rider hands over
              the full order total and the delivery fee is withheld from the
              vendor's inbound money, so "available" is reached a different way
              than under cash_wallet. The badge's tooltip carries that
              explanation — one owner, shared with both admin vendor forms.
              Falls back to cash_wallet, the backend default, exactly as the
              server and both mobile clients fold an absent value. */}
          <VendorWalletTypeBadge walletType={data?.walletType ?? "cash_wallet"} />
        </div>
        {/* Withdrawals stay owner-only (the WS1a guard) — no dead link for a sub-user. */}
        {isVendorOwner && (
          <Button
            asChild
            className="gap-2 rounded-[var(--radius-pill)] bg-primary text-primary-foreground hover:bg-primary/90"
          >
            <Link href={`/${locale}/vendor/withdrawals`}>
              <ArrowDownToLine className="h-4 w-4" />
              {t("requestWithdrawal")}
            </Link>
          </Button>
        )}
      </div>

      <p className="text-sm text-muted-foreground">{t("description")}</p>

      {/* Blocked, or close to it. Destructive when orders are actually paused,
          amber while there is still headroom — a vendor needs to tell those
          apart at a glance. */}
      {showPlacement && (placement.blocked || nearLimit) && (
        <div
          className={cn(
            "flex items-start gap-3 rounded-[var(--radius)] border p-4",
            placement.blocked
              ? "border-destructive/30 bg-destructive/5"
              : "border-warning/30 bg-warning/5"
          )}
        >
          <AlertTriangle
            className={cn(
              "mt-0.5 h-5 w-5 shrink-0",
              placement.blocked ? "text-destructive" : "text-warning"
            )}
          />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-foreground">
              {placement.blocked ? t("placement.blockedTitle") : t("placement.nearTitle")}
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {placement.blocked
                ? t("placement.blockedBody", {
                    available: formatMoneyWithCurrency(placement.available, locale, currency),
                    limit: formatMoneyWithCurrency(placement.limit, locale, currency),
                    shortfall: formatMoneyWithCurrency(placement.shortfall, locale, currency),
                  })
                : t("placement.nearBody", {
                    available: formatMoneyWithCurrency(placement.available, locale, currency),
                    limit: formatMoneyWithCurrency(placement.limit, locale, currency),
                  })}
            </p>
          </div>
        </div>
      )}

      {forbidden ? (
        <EmptyCard message={t("forbidden")} tone="error" />
      ) : isError ? (
        <EmptyCard message={tCommon("error")} tone="error" />
      ) : (
        <>
          {/* ── The three figures ─────────────────────────────────────────── */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <WalletTile
              label={t("tiles.available")}
              hint={t("tiles.availableHint")}
              value={formatMoneyWithCurrency(available, locale, currency)}
              loading={isLoading}
              tone="primary"
            />
            <WalletTile
              label={t("tiles.pending")}
              hint={t("tiles.pendingHint")}
              value={formatMoneyWithCurrency(pending, locale, currency)}
              loading={isLoading}
              tone="muted"
            />
            <WalletTile
              label={t("tiles.reserved")}
              hint={t("tiles.reservedHint")}
              value={formatMoneyWithCurrency(reserved, locale, currency)}
              loading={isLoading}
              tone="muted"
            />
          </div>

          {/* ── normal_wallet flows: COD in / fees out, each with its own range ──
              Under normal_wallet the vendor's money arrives as settled COD and
              leaves as delivery fees, so these two totals are what a vendor
              reconciles against. Other wallet types settle differently. */}
          {data?.walletType === "normal_wallet" && (
            <div className="grid gap-4 sm:grid-cols-2">
              <WalletFlowCard
                kind="codIn"
                branchId={branchId}
                locale={locale}
                currency={currency}
              />
              <WalletFlowCard
                kind="feesOut"
                branchId={branchId}
                locale={locale}
                currency={currency}
              />
            </div>
          )}

          {/* ── Owner roll-up: vendor tier + per-branch breakdown ─────────── */}
          {isRollUp && (
            <>
              <div className="rounded-[var(--radius)] border border-border bg-card p-4">
                <div className="flex items-start gap-2">
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-foreground">{t("vendorTier.title")}</p>
                    <p className="text-xs text-muted-foreground">{t("vendorTier.hint")}</p>
                    <p className="text-lg font-bold tabular-nums text-foreground" dir="ltr">
                      {formatMoneyWithCurrency(data?.payable ?? 0, locale, currency)}
                    </p>
                  </div>
                </div>
              </div>

              <div className="overflow-hidden rounded-[var(--radius)] border border-border bg-card">
                <div className="border-b border-border px-6 py-3">
                  <h2 className="text-sm font-semibold text-foreground">{t("byBranch")}</h2>
                </div>
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="text-start">{t("columns.branch")}</TableHead>
                        <TableHead className="text-end">{t("tiles.available")}</TableHead>
                        <TableHead className="text-end">{t("tiles.pending")}</TableHead>
                        <TableHead className="text-end">{t("tiles.reserved")}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {isLoading ? (
                        <TableRow>
                          <TableCell colSpan={4} className="py-8 text-center text-muted-foreground">
                            {tCommon("loading")}
                          </TableCell>
                        </TableRow>
                      ) : (data?.branches ?? []).length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={4} className="py-8 text-center text-muted-foreground">
                            {t("noBranches")}
                          </TableCell>
                        </TableRow>
                      ) : (
                        (data?.branches ?? []).map((b) => (
                          <TableRow key={b.branchId} className="hover:bg-muted/30">
                            <TableCell className="text-sm font-medium text-foreground">
                              {b.name}
                            </TableCell>
                            <MoneyCell value={b.available} locale={locale} currency={currency} />
                            <MoneyCell value={b.pending} locale={locale} currency={currency} />
                            <MoneyCell value={b.reserved} locale={locale} currency={currency} />
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </div>
              </div>
            </>
          )}

          {/* ── Transactions ──────────────────────────────────────────────── */}
          <div className="overflow-hidden rounded-[var(--radius)] border border-border bg-card">
            <div className="border-b border-border px-6 py-3">
              <h2 className="text-sm font-semibold text-foreground">{t("transactions")}</h2>
            </div>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="text-start">{t("columns.date")}</TableHead>
                    <TableHead className="text-start">{t("columns.event")}</TableHead>
                    <TableHead className="text-end">{t("columns.amount")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {isLoading ? (
                    <TableRow>
                      <TableCell colSpan={3} className="py-8 text-center text-muted-foreground">
                        {tCommon("loading")}
                      </TableCell>
                    </TableRow>
                  ) : (data?.transactions ?? []).length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={3} className="py-8 text-center text-muted-foreground">
                        {t("noTransactions")}
                      </TableCell>
                    </TableRow>
                  ) : (
                    (data?.transactions ?? []).map((txn) => (
                      <TransactionRow
                        key={txn.id}
                        txn={txn}
                        locale={locale}
                        fallbackCurrency={currency}
                      />
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

// ─── Pieces ───────────────────────────────────────────────────────────────────

function WalletTile({
  label,
  hint,
  value,
  loading,
  tone,
}: {
  label: string;
  hint: string;
  value: string;
  loading: boolean;
  tone: "primary" | "muted";
}) {
  return (
    <div className="flex flex-col gap-1 rounded-[var(--radius)] border border-border bg-card p-4">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p
        className={cn(
          "text-2xl font-bold tabular-nums",
          tone === "primary" ? "text-primary" : "text-foreground"
        )}
        dir="ltr"
      >
        {loading ? "—" : value}
      </p>
      {/* The hint is what stops these three numbers being read as one balance. */}
      <p className="text-[11px] leading-snug text-muted-foreground">{hint}</p>
    </div>
  );
}

function MoneyCell({
  value,
  locale,
  currency,
}: {
  value: number;
  locale: string;
  currency: string;
}) {
  return (
    <TableCell className="text-end">
      <span className="text-sm tabular-nums text-foreground" dir="ltr">
        {formatMoneyWithCurrency(value, locale, currency)}
      </span>
    </TableCell>
  );
}

function TransactionRow({
  txn,
  locale,
  fallbackCurrency,
}: {
  txn: VendorWalletTransaction;
  locale: string;
  fallbackCurrency: string;
}) {
  const t = useTranslations("vendor.wallet");
  // A known eventKey gets a vendor-worded label; anything else falls back to the
  // server `reason` and only then to the raw key (wallet-issues #9).
  const label = isKnownWalletEvent(txn.eventKey)
    ? t(`events.${walletEventMessageKey(txn.eventKey)}`)
    : (txn.reason ?? txn.eventKey);

  // Anything that is neither a credit nor a debit for this vendor is
  // INFORMATIONAL — no sign, no red (wallet-issues #3 / #5).
  const isCredit = txn.direction === "credit";
  const isDebit = txn.direction === "debit";

  return (
    <TableRow className="hover:bg-muted/30">
      <TableCell>
        <span className="text-xs text-muted-foreground" dir="ltr">
          {formatTenantDateTime(txn.occurredAt)}
        </span>
      </TableCell>
      <TableCell className="max-w-md">
        <p className="text-sm text-foreground">{label}</p>
        {!isCredit && !isDebit && (
          <p className="text-[11px] text-muted-foreground">{t("informationalRow")}</p>
        )}
      </TableCell>
      <TableCell className="text-end">
        <span
          className={cn(
            "text-sm font-semibold tabular-nums",
            isCredit && "text-green-600 dark:text-green-400",
            isDebit && "text-destructive",
            !isCredit && !isDebit && "text-muted-foreground"
          )}
          dir="ltr"
        >
          {formatLedgerAmount(txn.amount, txn.direction, locale, txn.currency || fallbackCurrency)}
        </span>
      </TableCell>
    </TableRow>
  );
}

function EmptyCard({ message, tone }: { message: string; tone: "error" | "muted" }) {
  return (
    <div
      className={cn(
        "rounded-[var(--radius)] border border-border bg-card p-8 text-center text-sm",
        tone === "error" ? "text-destructive" : "text-muted-foreground"
      )}
    >
      {message}
    </div>
  );
}
