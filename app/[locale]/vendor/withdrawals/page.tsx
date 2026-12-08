"use client";

// Vendor self-service Withdrawals (cash-out) page. Owner-only.
//
// A withdrawal draws on ONE branch's AVAILABLE balance — the branch ledger
// payable — and nothing else. This page is scoped by the header branch switcher
// and sends that `branchId`, because the server refuses to guess for a
// multi-branch vendor (400 `branch_required`).
//
// ─── WHAT WAS WRONG HERE ─────────────────────────────────────────────────────
//
// #1  The app validated the amount against UNSETTLED COD — cash the RIDERS are
//     holding — while the server gates on the ledger payable. The ceiling and
//     the banner were both a number the server never honours, and the resulting
//     409 was swallowed into a generic toast. Both surfaces now read the same
//     GET /vendor/wallet available balance, and the server's own message is what
//     the vendor sees.
// #10 A pending request already RESERVES its amount out of Available
//     (`wallet.withdrawal.reserved`), but nothing showed it, so a vendor could
//     not tell why their balance had dropped. Reserved is now its own figure.
// #11 The portal showed no balance at all and never rendered `decisionNote`, so
//     a rejected request read as "rejected" with no reason — while the Flutter
//     app showed one. The reason now has a column.
// #21 Money rendered through `toLocaleString(undefined, …)` — the BROWSER's
//     locale, not the page's. All money goes through lib/money/money.ts now.
//
// Marking a request done (the DEBIT) and rejecting it are operator-only actions
// in /admin/withdrawal-requests; this view is read-only beyond submitting.

import { useMemo, useState, type ComponentProps, type ReactNode } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Controller, useForm, type FieldErrors } from "react-hook-form";
import { firstErrorMessage } from "@/lib/forms/first-error-message";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { ArrowDownToLine, AlertCircle, Coins, DownloadCloud } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button/button";
import { Label } from "@/components/ui/label";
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
  useWithdrawalRequests,
  useCreateWithdrawal,
  useWithdrawalPayoutDetails,
  type WithdrawalRequest,
  type WithdrawalRequestStatus,
} from "@/hooks/use-foodgo";
import { BankAccountSummary } from "@/components/shared/bank-account-summary";
import { BankNamePicker } from "@/components/shared/bank-name-picker";
import { useVendorBranchScope } from "@/contexts/branch-context";
import { selectWalletBranch, useVendorWallet } from "@/hooks/use-vendor-wallet";
import { useWithdrawalsLive } from "@/hooks/use-withdrawals-live";
import {
  createWithdrawalSchema,
  type CreateWithdrawalInput,
  type CreateWithdrawalValues,
} from "@/validations/withdrawal";
import { formatTenantDateTime } from "@/lib/dates/tenant-time";
import { formatMoneyWithCurrency, DEFAULT_CURRENCY } from "@/lib/money/money";
import { serverErrorMessage } from "@/lib/axios/server-error";
import { useCurrentLocale } from "@/hooks/use-current-locale";

// ─── Status badge colours (shared with admin) ────────────────────────────────
const STATUS_CLASSES: Record<WithdrawalRequestStatus, string> = {
  pending: "bg-yellow-500/10 text-yellow-700 border-yellow-400/30 dark:text-yellow-400",
  done: "bg-green-500/10 text-green-700 border-green-400/30 dark:text-green-400",
  rejected: "bg-destructive/10 text-destructive border-destructive/20",
};

export default function VendorWithdrawalsPage() {
  const t = useTranslations("vendor.withdrawals");
  const tWallet = useTranslations("vendor.wallet");
  const tCommon = useTranslations("admin.common");
  const locale = useCurrentLocale();

  const { branchId, branchName, branches } = useVendorBranchScope();
  const { data: wallet } = useVendorWallet(branchId);
  const currency = wallet?.currency ?? DEFAULT_CURRENCY;
  useWithdrawalsLive();

  // THE withdrawable number — the branch ledger payable, the same field the
  // server gates on.
  //
  // A single-branch vendor never has to choose: the server resolves the only
  // branch itself, so the roll-up view still shows (and withdraws from) that
  // branch. It is only a MULTI-branch vendor sitting on the roll-up that has no
  // single balance to draw on — the server answers 400 `branch_required` there,
  // so the form asks first instead of posting a request that cannot succeed.
  const effectiveBranchId = branchId ?? (branches.length === 1 ? branches[0].id : null);
  const walletBranch = selectWalletBranch(wallet, effectiveBranchId);
  const available = walletBranch?.available ?? 0;
  const reserved = walletBranch?.reserved ?? 0;
  const mustPickBranch = !effectiveBranchId && branches.length > 1;

  // useForm is parametrized with the raw input shape, an unknown context, and the
  // parsed output type so zodResolver lines up (z.coerce makes input ≠ output) —
  // this keeps the submit handler typed as CreateWithdrawalValues with no `any`.
  const {
    register,
    control,
    handleSubmit,
    reset,
    setValue,
    formState: { errors },
  } = useForm<CreateWithdrawalInput, unknown, CreateWithdrawalValues>({
    resolver: zodResolver(createWithdrawalSchema),
    defaultValues: { amount: "", bankName: "", accountTitle: "", iban: "" },
  });

  const createMutation = useCreateWithdrawal();
  const [pickerKey, setPickerKey] = useState(0);
  const payoutDetails = useWithdrawalPayoutDetails();

  // "Prefetch" — fill the bank fields from the vendor's saved payout account
  // (set on the Add-Vendor form), else the last request that carried one. The
  // amount is never touched: it is a per-request decision.
  async function prefetchPayout() {
    const { data, isError } = await payoutDetails.refetch();
    if (isError) {
      toast.error(t("prefetch.error"));
      return;
    }
    if (!data?.iban) {
      toast.info(t("prefetch.none"));
      return;
    }
    const opts = { shouldValidate: true, shouldDirty: true } as const;
    setValue("bankName", data.bankName ?? "", opts);
    setValue("accountTitle", data.accountTitle ?? "", opts);
    setValue("iban", data.iban, opts);
    // The picker decides list-vs-"Other" from its value at mount, so remount it
    // for a saved bank that is not on the list.
    setPickerKey((k) => k + 1);
    toast.success(t(data.source === "profile" ? "prefetch.fromProfile" : "prefetch.fromLast"));
  }

  // Vendor's own list — backend auto-scopes to the calling vendor.
  const { data, isLoading, isError } = useWithdrawalRequests();
  const rows = useMemo(() => {
    const all = data?.rows ?? [];
    // Rows carry the branch their money came from; narrow to the active scope so
    // the list agrees with the balance shown above it.
    return effectiveBranchId
      ? all.filter((r) => !r.branchId || r.branchId === effectiveBranchId)
      : all;
  }, [data, effectiveBranchId]);

  const pendingTotal = useMemo(
    () => rows.filter((r) => r.status === "pending").reduce((sum, r) => sum + Number(r.amount), 0),
    [rows]
  );

  const branchNameOfRequest = useMemo(() => {
    const byId = new Map(branches.map((b) => [b.id, b.name]));
    return (id: string | null | undefined) => (id ? (byId.get(id) ?? null) : null);
  }, [branches]);

  function onSubmit(values: CreateWithdrawalValues) {
    // Client-side guard: amount must be > 0 (Zod also enforces this).
    if (!(values.amount > 0)) {
      toast.error(t("validation.amountPositive"));
      return;
    }

    // The server picks the branch for a single-branch vendor; for everyone else
    // it answers 400 `branch_required`. Ask here rather than post a request that
    // cannot succeed.
    if (mustPickBranch) {
      toast.error(t("validation.branchRequired"));
      return;
    }

    // Ceiling check against the SAME number the server gates on (#1). Purely a
    // courtesy: the authoritative refusal is the 409 below, whose message we now
    // show verbatim.
    if (values.amount > available + 0.001) {
      toast.error(
        t("validation.exceedsAvailable", {
          available: formatMoneyWithCurrency(available, locale, currency),
        })
      );
      return;
    }

    createMutation.mutate(
      {
        amount: values.amount.toFixed(2),
        bankName: values.bankName,
        accountTitle: values.accountTitle,
        iban: values.iban,
        branchId: effectiveBranchId ?? undefined,
      },
      {
        onSuccess: () => {
          toast.success(t("submitSuccess"));
          reset({ amount: "", bankName: "", accountTitle: "", iban: "" });
          setPickerKey((k) => k + 1);
        },
        onError: (err) => {
          // Surface the server's own words — "Insufficient balance: requested X
          // exceeds available Y" tells the vendor what to do; a generic toast
          // does not (#1 / #18).
          toast.error(serverErrorMessage(err) ?? t("submitError"));
        },
      }
    );
  }

  // Same latent class as the vendor-create bug: without onInvalid, handleSubmit
  // swallows an invalid form — no request, no toast, a submit that "does nothing".
  function onInvalid(invalidErrors: FieldErrors<CreateWithdrawalInput>) {
    toast.error(t("submitError"), { description: firstErrorMessage(invalidErrors) });
  }

  return (
    <div className="space-y-5">
      {/* Page header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <ArrowDownToLine className="h-5 w-5 text-primary shrink-0" />
          <h1 className="text-xl font-bold text-foreground">{t("title")}</h1>
          {branchName && (
            <Badge variant="outline" className="rounded-full text-[11px]">
              {branchName}
            </Badge>
          )}
        </div>
        <Button asChild variant="outline" className="gap-2 rounded-[var(--radius-pill)]">
          <Link href={`/${locale}/vendor/wallet`}>
            <Coins className="h-4 w-4" />
            {t("openWallet")}
          </Link>
        </Button>
      </div>

      <p className="text-sm text-muted-foreground">{t("description")}</p>

      {/* Balance context — the numbers the server actually uses (#1, #10) */}
      <div className="grid gap-4 sm:grid-cols-3">
        <BalanceTile
          label={tWallet("tiles.available")}
          hint={tWallet("tiles.availableHint")}
          value={formatMoneyWithCurrency(available, locale, currency)}
          tone="primary"
        />
        <BalanceTile
          label={tWallet("tiles.reserved")}
          hint={tWallet("tiles.reservedHint")}
          value={formatMoneyWithCurrency(reserved, locale, currency)}
          tone="muted"
        />
        <BalanceTile
          label={t("pendingRequests")}
          hint={t("pendingRequestsHint")}
          value={formatMoneyWithCurrency(pendingTotal, locale, currency)}
          tone="muted"
        />
      </div>

      {/* Submit form */}
      <form
        onSubmit={handleSubmit(onSubmit, onInvalid)}
        className="bg-card rounded-[var(--radius)] border border-border overflow-hidden"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 px-6 py-3 border-b border-border">
          <h2 className="text-sm font-semibold text-foreground">{t("formTitle")}</h2>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void prefetchPayout()}
            disabled={payoutDetails.isFetching}
            className="gap-1.5 rounded-[var(--radius-pill)]"
          >
            <DownloadCloud className="h-3.5 w-3.5" />
            {payoutDetails.isFetching ? t("prefetch.loading") : t("prefetch.button")}
          </Button>
        </div>
        <div className="p-6 space-y-4">
          {mustPickBranch && (
            <p className="flex items-center gap-2 rounded-[var(--radius)] border border-border bg-muted/30 p-3 text-xs text-muted-foreground">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              {t("pickBranchHint")}
            </p>
          )}

          {/* Amount */}
          <div className="space-y-1.5">
            <Label htmlFor="withdrawal-amount" className="text-sm font-medium">
              {t("fields.amount")} <span className="text-destructive">*</span>
            </Label>
            <Input
              id="withdrawal-amount"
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
              <p className="text-xs text-muted-foreground">
                {t("maxHint", {
                  available: formatMoneyWithCurrency(available, locale, currency),
                })}
              </p>
            )}
          </div>

          {/* Payout bank account — where the admin sends the money. Replaces the
              free-text note, which left the admin asking for account details. */}
          <div className="grid gap-4 sm:grid-cols-2">
            <FieldShell
              id="withdrawal-bank-name"
              label={t("fields.bankName")}
              error={errors.bankName ? t("validation.bankNameRequired") : undefined}
            >
              <Controller
                control={control}
                name="bankName"
                render={({ field }) => (
                  <BankNamePicker
                    // Remounted after a successful submit so an "Other" entry
                    // does not leave the next request stuck in free-text mode.
                    key={pickerKey}
                    id="withdrawal-bank-name"
                    value={field.value ?? ""}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                    invalid={!!errors.bankName}
                  />
                )}
              />
            </FieldShell>
            <BankField
              id="withdrawal-account-title"
              label={t("fields.accountTitle")}
              placeholder={t("placeholders.accountTitle")}
              error={errors.accountTitle ? t("validation.accountTitleRequired") : undefined}
              maxLength={120}
              {...register("accountTitle")}
            />
          </div>
          <BankField
            id="withdrawal-iban"
            label={t("fields.iban")}
            placeholder={t("placeholders.iban")}
            error={errors.iban ? t("validation.ibanInvalid") : undefined}
            // 34 characters + room for the spaces people paste IBANs with.
            maxLength={42}
            dir="ltr"
            className="font-mono uppercase"
            autoComplete="off"
            {...register("iban")}
          />

          {/* Helper note */}
          <p className="text-xs text-muted-foreground bg-muted/30 rounded-[var(--radius)] border border-border p-3">
            {t("helperNote")}
          </p>

          <div className="flex justify-end">
            <Button
              type="submit"
              disabled={createMutation.isPending || mustPickBranch}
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
                <TableHead className="text-start">{t("columns.bankAccount")}</TableHead>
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
                  <VendorWithdrawalRow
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

function VendorWithdrawalRow({
  request,
  t,
  locale,
  currency,
  branchName,
}: {
  request: WithdrawalRequest;
  t: ReturnType<typeof useTranslations<"vendor.withdrawals">>;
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
        <BankAccountSummary request={request} />
      </TableCell>
      <TableCell>
        <Badge
          variant="outline"
          className={cn("text-[10px] px-2 py-0.5 rounded-full", STATUS_CLASSES[request.status])}
        >
          {t(`status.${request.status}`)}
        </Badge>
      </TableCell>
      {/* #11 — a rejected request without its reason is an unanswerable support ticket. */}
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

/** Required-field label + error line, styled like the amount field. */
function FieldShell({
  id,
  label,
  error,
  children,
}: {
  id: string;
  label: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-sm font-medium">
        {label} <span className="text-destructive">*</span>
      </Label>
      {children}
      {error && (
        <p className="flex items-center gap-1 text-xs text-destructive">
          <AlertCircle className="h-3 w-3 shrink-0" />
          {error}
        </p>
      )}
    </div>
  );
}

/** Labelled text input with the same error styling as the amount field. */
function BankField({
  id,
  label,
  error,
  className,
  ...inputProps
}: ComponentProps<typeof Input> & { id: string; label: string; error?: string }) {
  return (
    <FieldShell id={id} label={label} error={error}>
      <Input id={id} aria-invalid={!!error} className={cn("text-sm", className)} {...inputProps} />
    </FieldShell>
  );
}
