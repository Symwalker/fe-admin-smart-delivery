"use client";

// Vendor self-service Top-ups page. Owner-only.
//
// The INVERSE of vendor/withdrawals: money coming IN rather than out. Built as a
// deliberate mirror of that page — same balance tiles, same form shape, same
// history table with a reason column from day one (#11 had to be retrofitted
// there; there is no excuse to repeat it) — because the two flows are one
// account read from opposite directions and a vendor should not have to learn
// two layouts.
//
// ─── THE THREE WAYS THIS IS NOT A WITHDRAWAL ─────────────────────────────────
//
// 1. NOTHING MOVES WHEN YOU FILE ONE. A withdrawal RESERVES its amount out of
//    Available immediately (`wallet.withdrawal.reserved`), so the vendor sees
//    their balance drop. A top-up writes no ledger entry at all until an admin
//    approves. So a vendor blocked by the order-placement floor is STILL
//    BLOCKED after submitting, and this page has to say so in words — the
//    success copy is "an admin will review it", never "your balance has been
//    updated". Promising relief that has not happened is the one thing this
//    screen must not do.
// 2. THERE IS NO CEILING. A withdrawal is capped by the available balance and
//    the client checks it as a courtesy. You cannot top up "too much", so there
//    is no max hint and no pre-flight amount check — only "> 0".
// 3. ONE PENDING AT A TIME. Because nothing is reserved, nothing stops a vendor
//    filing five requests and two admins approving several. The server refuses
//    a second pending request with 409 `topup_request_pending` and hands back
//    the one that already exists; this page renders that constructively instead
//    of as a red "conflict" — see `pendingRequest` below.
//
// Approving and rejecting are operator-only actions in /admin/topup-requests;
// this view is read-only beyond submitting.

import { useMemo } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useForm, type FieldErrors } from "react-hook-form";
import { firstErrorMessage } from "@/lib/forms/first-error-message";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { ArrowUpToLine, AlertCircle, AlertTriangle, Coins, Clock } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/tailwindUtils/utils";
import {
  useTopupRequests,
  useCreateTopup,
  type TopupRequest,
  type TopupRequestStatus,
} from "@/hooks/use-foodgo";
import { VendorWalletTypeBadge } from "@/components/shared/order-badges";
import { useVendorBranchScope } from "@/contexts/branch-context";
import { selectWalletBranch, useVendorWallet } from "@/hooks/use-vendor-wallet";
import {
  createTopupSchema,
  type CreateTopupInput,
  type CreateTopupValues,
} from "@/validations/topup";
import { formatTenantDateTime } from "@/lib/dates/tenant-time";
import { formatMoneyWithCurrency, DEFAULT_CURRENCY } from "@/lib/money/money";
import { serverErrorMessage } from "@/lib/axios/server-error";
import { useCurrentLocale } from "@/hooks/use-current-locale";

// ─── Status badge colours (shared with admin) ────────────────────────────────
const STATUS_CLASSES: Record<TopupRequestStatus, string> = {
  pending: "bg-yellow-500/10 text-yellow-700 border-yellow-400/30 dark:text-yellow-400",
  approved: "bg-green-500/10 text-green-700 border-green-400/30 dark:text-green-400",
  rejected: "bg-destructive/10 text-destructive border-destructive/20",
};

export default function VendorTopupsPage() {
  const t = useTranslations("vendor.topups");
  const tWallet = useTranslations("vendor.wallet");
  const tCommon = useTranslations("admin.common");
  const locale = useCurrentLocale();

  const { branchId, branchName, branches } = useVendorBranchScope();
  const { data: wallet } = useVendorWallet(branchId);
  const currency = wallet?.currency ?? DEFAULT_CURRENCY;

  // Which branch balance the credit lands in. Identical reasoning to the
  // withdrawals page: a single-branch vendor never has to choose because the
  // server resolves the only branch itself, and only a MULTI-branch vendor on
  // the roll-up has no single balance to target — the server answers 400
  // `branch_required` there, so the form asks first.
  const effectiveBranchId = branchId ?? (branches.length === 1 ? branches[0].id : null);
  const walletBranch = selectWalletBranch(wallet, effectiveBranchId);
  const available = walletBranch?.available ?? 0;
  const mustPickBranch = !effectiveBranchId && branches.length > 1;

  // Is this vendor currently blocked from placing orders? That is the reason
  // most vendors arrive on this page, and it is also the thing filing a request
  // does NOT fix — so the banner states the gap and that a decision is needed.
  const placement = wallet?.placement;
  const blocked = placement?.gateEnabled === true && placement.blocked === true;

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<CreateTopupInput, unknown, CreateTopupValues>({
    resolver: zodResolver(createTopupSchema),
    defaultValues: { amount: "", note: "" },
  });

  const createMutation = useCreateTopup();

  // Vendor's own list — the backend auto-scopes to the calling owner from the
  // JWT, so there is no id to pass and no way to read anyone else's.
  const { data, isLoading, isError } = useTopupRequests();
  const rows = useMemo(() => {
    const all = data?.rows ?? [];
    // Rows carry the branch the credit targets; narrow to the active scope so
    // the list agrees with the balance shown above it.
    return effectiveBranchId
      ? all.filter((r) => !r.branchId || r.branchId === effectiveBranchId)
      : all;
  }, [data, effectiveBranchId]);

  // The one pending request, if any. The server allows exactly one per branch,
  // so this both explains a 409 before it happens and disables the submit.
  const pendingRequest = useMemo(() => rows.find((r) => r.status === "pending") ?? null, [rows]);

  const branchNameOfRequest = useMemo(() => {
    const byId = new Map(branches.map((b) => [b.id, b.name]));
    return (id: string | null | undefined) => (id ? (byId.get(id) ?? null) : null);
  }, [branches]);

  function onSubmit(values: CreateTopupValues) {
    if (!(values.amount > 0)) {
      toast.error(t("validation.amountPositive"));
      return;
    }

    // The server picks the branch for a single-branch vendor; for everyone else
    // it answers 400 `branch_required`.
    if (mustPickBranch) {
      toast.error(t("validation.branchRequired"));
      return;
    }

    // NO ceiling check here, deliberately — see the header. A top-up cannot
    // overdraw anything, so the only invalid amount is a non-positive one.

    createMutation.mutate(
      {
        amount: values.amount.toFixed(2),
        note: values.note?.trim() || undefined,
        branchId: effectiveBranchId ?? undefined,
      },
      {
        onSuccess: () => {
          // "Submitted for review", NOT "credited". Nothing has moved.
          toast.success(t("submitSuccess"), { description: t("submitSuccessHint") });
          reset({ amount: "", note: "" });
        },
        onError: (err) => {
          // The server's own words. `topup_request_pending` carries the existing
          // request, and `branch_required` names the real problem — a generic
          // toast would throw both away (#1 / #18).
          toast.error(serverErrorMessage(err) ?? t("submitError"));
        },
      }
    );
  }

  // Without onInvalid, handleSubmit swallows an invalid form — no request, no
  // toast, a submit that "does nothing". Same latent class as vendor-create.
  function onInvalid(invalidErrors: FieldErrors<CreateTopupInput>) {
    toast.error(t("submitError"), { description: firstErrorMessage(invalidErrors) });
  }

  return (
    <div className="space-y-5">
      {/* Page header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <ArrowUpToLine className="h-5 w-5 text-primary shrink-0" />
          <h1 className="text-xl font-bold text-foreground">{t("title")}</h1>
          {branchName && (
            <Badge variant="outline" className="rounded-full text-[11px]">
              {branchName}
            </Badge>
          )}
          {/* Which rules this balance follows — the same badge the wallet page
              and the admin vendor header carry. */}
          <VendorWalletTypeBadge walletType={wallet?.walletType ?? "cash_wallet"} />
        </div>
        <Button asChild variant="outline" className="gap-2 rounded-[var(--radius-pill)]">
          <Link href={`/${locale}/vendor/wallet`}>
            <Coins className="h-4 w-4" />
            {t("openWallet")}
          </Link>
        </Button>
      </div>

      <p className="text-sm text-muted-foreground">{t("description")}</p>

      {/* Blocked from placing orders. The reason most vendors are here — and
          filing a request does NOT lift it, so the copy says what will. */}
      {blocked && (
        <div className="flex items-start gap-3 rounded-[var(--radius)] border border-destructive/30 bg-destructive/5 p-4">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
          <div className="space-y-1">
            <p className="text-sm font-semibold text-destructive">{t("blocked.title")}</p>
            <p className="text-xs text-muted-foreground">
              {t("blocked.body", {
                shortfall: formatMoneyWithCurrency(placement!.shortfall, locale, currency),
                limit: formatMoneyWithCurrency(placement!.limit, locale, currency),
              })}
            </p>
          </div>
        </div>
      )}

      {/* One pending request already exists — explain the refusal BEFORE the
          vendor hits it, and hand them the row rather than a bare conflict. */}
      {pendingRequest && (
        <div className="flex items-start gap-3 rounded-[var(--radius)] border border-warning/30 bg-warning/5 p-4">
          <Clock className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
          <div className="space-y-1">
            <p className="text-sm font-semibold text-warning">{t("pendingBlocked.title")}</p>
            <p className="text-xs text-muted-foreground">
              {t("pendingBlocked.body", {
                amount: formatMoneyWithCurrency(pendingRequest.amount, locale, currency),
                requestedAt: formatTenantDateTime(pendingRequest.requestedAt),
              })}
            </p>
          </div>
        </div>
      )}

      {/* Balance context. No "reserved" tile: a top-up reserves nothing. */}
      <div className="grid gap-4 sm:grid-cols-2">
        <BalanceTile
          label={tWallet("tiles.available")}
          hint={tWallet("tiles.availableHint")}
          value={formatMoneyWithCurrency(available, locale, currency)}
          tone="primary"
        />
        <BalanceTile
          label={t("pendingRequests")}
          hint={t("pendingRequestsHint")}
          value={formatMoneyWithCurrency(
            rows
              .filter((r) => r.status === "pending")
              .reduce((sum, r) => sum + Number(r.amount), 0),
            locale,
            currency
          )}
          tone="muted"
        />
      </div>

      {/* Submit form */}
      <form
        onSubmit={handleSubmit(onSubmit, onInvalid)}
        className="bg-card rounded-[var(--radius)] border border-border overflow-hidden"
      >
        <div className="px-6 py-3 border-b border-border">
          <h2 className="text-sm font-semibold text-foreground">{t("formTitle")}</h2>
        </div>
        <div className="p-6 space-y-4">
          {mustPickBranch && (
            <p className="flex items-center gap-2 rounded-[var(--radius)] border border-border bg-muted/30 p-3 text-xs text-muted-foreground">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              {t("pickBranchHint")}
            </p>
          )}

          {/* Amount — no max hint, because there is no ceiling. */}
          <div className="space-y-1.5">
            <Label htmlFor="topup-amount" className="text-sm font-medium">
              {t("fields.amount")} <span className="text-destructive">*</span>
            </Label>
            <Input
              id="topup-amount"
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0"
              dir="ltr"
              placeholder={t("placeholders.amount")}
              aria-invalid={!!errors.amount}
              className="tabular-nums"
              {...register("amount")}
            />
            {errors.amount ? (
              <p className="flex items-center gap-1 text-xs text-destructive">
                <AlertCircle className="h-3 w-3 shrink-0" />
                {t("validation.amountPositive")}
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">{t("amountHint")}</p>
            )}
          </div>

          {/* Note — the reference an admin reconciles against. */}
          <div className="space-y-1.5">
            <Label htmlFor="topup-note" className="text-sm font-medium">
              {t("fields.note")}
            </Label>
            <Textarea
              id="topup-note"
              rows={3}
              maxLength={500}
              placeholder={t("placeholders.note")}
              className="resize-none text-sm"
              {...register("note")}
            />
          </div>

          {/* The honest expectation: money arrives offline, an admin decides. */}
          <p className="text-xs text-muted-foreground bg-muted/30 rounded-[var(--radius)] border border-border p-3">
            {t("helperNote")}
          </p>

          <div className="flex justify-end">
            <Button
              type="submit"
              disabled={createMutation.isPending || mustPickBranch || !!pendingRequest}
              className="bg-primary text-primary-foreground hover:bg-primary/90 rounded-[var(--radius-pill)]"
            >
              {createMutation.isPending ? t("submitting") : t("submit")}
            </Button>
          </div>
        </div>
      </form>

      {/* Vendor's own requests */}
      <div className="bg-card rounded-[var(--radius)] border border-border overflow-hidden">
        <div className="px-6 py-3 border-b border-border">
          <h2 className="text-sm font-semibold text-foreground">{t("listTitle")}</h2>
        </div>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="text-start">{t("columns.amount")}</TableHead>
                <TableHead className="text-start">{t("columns.branch")}</TableHead>
                <TableHead className="text-start">{t("columns.note")}</TableHead>
                <TableHead className="text-start">{t("columns.status")}</TableHead>
                <TableHead className="text-start">{t("columns.decisionNote")}</TableHead>
                <TableHead className="text-start">{t("columns.requestedAt")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">
                    {tCommon("loading")}
                  </TableCell>
                </TableRow>
              ) : isError ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-8 text-destructive">
                    {tCommon("error")}
                  </TableCell>
                </TableRow>
              ) : rows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">
                    {t("empty")}
                  </TableCell>
                </TableRow>
              ) : (
                rows.map((req) => (
                  <VendorTopupRow
                    key={req.id}
                    request={req}
                    t={t}
                    locale={locale}
                    currency={currency}
                    branchName={branchNameOfRequest(req.branchId)}
                  />
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </div>
    </div>
  );
}

// ─── Pieces ───────────────────────────────────────────────────────────────────

function BalanceTile({
  label,
  hint,
  value,
  tone,
}: {
  label: string;
  hint: string;
  value: string;
  tone: "primary" | "muted";
}) {
  return (
    <div className="flex flex-col gap-1 rounded-[var(--radius)] border border-border bg-card p-4">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p
        className={cn(
          "text-xl font-bold tabular-nums",
          tone === "primary" ? "text-primary" : "text-foreground"
        )}
        dir="ltr"
      >
        {value}
      </p>
      <p className="text-[11px] leading-snug text-muted-foreground">{hint}</p>
    </div>
  );
}

function VendorTopupRow({
  request,
  t,
  locale,
  currency,
  branchName,
}: {
  request: TopupRequest;
  t: ReturnType<typeof useTranslations<"vendor.topups">>;
  locale: string;
  currency: string;
  branchName: string | null;
}) {
  return (
    <TableRow className="hover:bg-muted/30">
      <TableCell>
        <p className="text-sm font-semibold tabular-nums" dir="ltr">
          {formatMoneyWithCurrency(request.amount, locale, currency)}
        </p>
      </TableCell>
      <TableCell>
        <p className="text-xs text-muted-foreground">{branchName ?? "—"}</p>
      </TableCell>
      <TableCell className="max-w-xs">
        <p className="text-xs text-muted-foreground truncate">{request.note ?? "—"}</p>
      </TableCell>
      <TableCell>
        <Badge
          variant="outline"
          className={cn("text-[10px] px-2 py-0.5 rounded-full", STATUS_CLASSES[request.status])}
        >
          {t(`status.${request.status}`)}
        </Badge>
      </TableCell>
      {/* The reason column exists from day one here. On the withdrawals page it
          had to be retrofitted (#11): a rejected request with no reason is an
          unanswerable support ticket. */}
      <TableCell className="max-w-xs">
        <p
          className={cn(
            "text-xs",
            request.status === "rejected" ? "text-destructive" : "text-muted-foreground"
          )}
        >
          {request.decisionNote ?? "—"}
        </p>
      </TableCell>
      <TableCell>
        <p className="text-xs text-muted-foreground" dir="ltr">
          {formatTenantDateTime(request.requestedAt)}
        </p>
      </TableCell>
    </TableRow>
  );
}
