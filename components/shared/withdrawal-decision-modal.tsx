"use client";

// components/shared/withdrawal-decision-modal.tsx
// Admin modal to mark-done or reject a wallet withdrawal (cash-out) request.
// Mark Done → PATCH /wallet/withdrawal-requests/:id/mark-done (DEBITS requester wallet).
// Reject    → PATCH /wallet/withdrawal-requests/:id/reject    (marks rejected, no wallet change).
//
// Inverse of topup-decision-modal: approving a top-up CREDITS the wallet, whereas
// marking a withdrawal done DEBITS it — the warning copy makes this explicit.

import { useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { AlertTriangle } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button/button";
import {
  useMarkWithdrawalDone,
  useRejectWithdrawal,
  type WithdrawalRequest,
} from "@/hooks/use-foodgo";
import { useAdminRiderWallet, useAdminVendorWallet } from "@/hooks/use-admin-wallet";
import { formatMoneyWithCurrency, toMoneyNumber, DEFAULT_CURRENCY } from "@/lib/money/money";
import { useCurrentLocale } from "@/hooks/use-current-locale";
import { cn } from "@/lib/tailwindUtils/utils";

type DecisionAction = "done" | "reject";

interface WithdrawalDecisionModalProps {
  request: WithdrawalRequest;
  action: DecisionAction;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone?: () => void;
  /**
   * Owner name resolved by the queue page from the riders/vendors lists, used
   * when the list response does not carry `ownerName` yet (wallet-issues #17).
   */
  requesterName?: string | null;
}

export function WithdrawalDecisionModal({
  request,
  action,
  open,
  onOpenChange,
  onDone,
  requesterName,
}: WithdrawalDecisionModalProps) {
  const t = useTranslations("admin.withdrawal");
  const [note, setNote] = useState("");

  // wallet-issues #17 — the modal showed only `balanceAtRequest`, a SNAPSHOT
  // taken when the request was filed. Mark-done gates on the balance NOW, so
  // that is the number an admin needs; the snapshot stays as context.
  //
  // Riders and vendors draw from different accounts and therefore different
  // endpoints: a rider from its wallet, a vendor from its ledger payable (the
  // only withdrawable tier). Exactly one query runs — the other is disabled.
  const isRiderOwner = request.ownerType === "rider";
  const riderWallet = useAdminRiderWallet(request.ownerId, { enabled: open && isRiderOwner });
  const vendorWallet = useAdminVendorWallet(request.ownerId, { enabled: open && !isRiderOwner });

  const balanceQuery = isRiderOwner ? riderWallet : vendorWallet;
  const currentBalance = isRiderOwner
    ? (riderWallet.data?.balance ?? null)
    : (vendorWallet.data?.payable ?? null);

  const ownerName = request.ownerName ?? requesterName ?? null;

  const markDoneMutation = useMarkWithdrawalDone();
  const rejectMutation = useRejectWithdrawal();

  const isPending = markDoneMutation.isPending || rejectMutation.isPending;
  const isMarkDone = action === "done";

  function handleSubmit() {
    const trimmed = note.trim() || undefined;

    if (isMarkDone) {
      markDoneMutation.mutate(
        // ownerType/ownerId travel with the mutation so the RIGHT owner's
        // caches are invalidated (wallet-issues #7 — the old code invalidated
        // ["rider", <request id>] even for a vendor payout).
        {
          id: request.id,
          note: trimmed,
          ownerType: request.ownerType,
          ownerId: request.ownerId,
        },
        {
          onSuccess: () => {
            toast.success(t("markDoneSuccess", { ownerId: ownerName ?? request.ownerId }));
            handleClose();
            onDone?.();
          },
          onError: (err) => {
            const msg = err instanceof Error ? err.message : t("markDoneError");
            toast.error(msg);
          },
        }
      );
    } else {
      rejectMutation.mutate(
        {
          id: request.id,
          reason: trimmed,
          ownerType: request.ownerType,
          ownerId: request.ownerId,
        },
        {
          onSuccess: () => {
            toast.success(t("rejectSuccess"));
            handleClose();
            onDone?.();
          },
          onError: (err) => {
            const msg = err instanceof Error ? err.message : t("rejectError");
            toast.error(msg);
          },
        }
      );
    }
  }

  function handleClose() {
    setNote("");
    onOpenChange(false);
  }

  // wallet-issues #21 — one money formatter, bound to the page locale.
  const locale = useCurrentLocale();
  // Currency CODE from the owner's wallet response, never from the catalogue
  // (the Arabic strings hardcoded "ريال" against a PKR ledger).
  const currency =
    (isRiderOwner ? riderWallet.data?.currency : vendorWallet.data?.currency) ?? DEFAULT_CURRENCY;
  const amountDisplay = formatMoneyWithCurrency(request.amount, locale, currency);

  const ownerTypeLabel = t(`ownerType.${request.ownerType}`);

  // The server refuses a mark-done whose amount exceeds the CURRENT balance
  // (409 insufficient_balance). Saying so before the click beats a red toast
  // after it — and it is invisible from `balanceAtRequest` alone.
  const wouldOverdraw =
    isMarkDone && currentBalance !== null && currentBalance < toMoneyNumber(request.amount);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{isMarkDone ? t("markDoneTitle") : t("rejectTitle")}</DialogTitle>
          <DialogDescription>
            {isMarkDone
              ? t("markDoneDescription", {
                  amount: amountDisplay,
                  ownerId: ownerName ?? request.ownerId,
                })
              : t("rejectDescription", { ownerId: ownerName ?? request.ownerId })}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {/* Request summary */}
          <div className="rounded-[var(--radius)] border border-border bg-muted/30 px-4 py-3 space-y-1.5 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">{t("labelAmount")}</span>
              <span className="font-semibold tabular-nums" dir="ltr">
                {amountDisplay}
              </span>
            </div>
            <div className="flex items-start justify-between gap-4">
              <span className="text-muted-foreground shrink-0">{t("labelRequester")}</span>
              <span className="text-end min-w-0">
                <span className="block text-sm font-medium text-foreground truncate">
                  {ownerTypeLabel}
                  {ownerName ? ` · ${ownerName}` : ""}
                </span>
                <span className="block font-mono text-[11px] text-muted-foreground" dir="ltr">
                  {request.ownerId}
                </span>
              </span>
            </div>

            {/* CURRENT balance — the one mark-done actually gates on. */}
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">{t("labelCurrentBalance")}</span>
              <span
                className={cn("font-semibold tabular-nums", wouldOverdraw && "text-destructive")}
                dir="ltr"
              >
                {balanceQuery.isLoading
                  ? "…"
                  : currentBalance === null
                    ? t("balanceUnavailable")
                    : formatMoneyWithCurrency(currentBalance, locale, currency)}
              </span>
            </div>
            {request.balanceAtRequest !== null && (
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">{t("labelBalanceAtRequest")}</span>
                <span className="tabular-nums text-muted-foreground" dir="ltr">
                  {formatMoneyWithCurrency(request.balanceAtRequest, locale, currency)}
                </span>
              </div>
            )}
            {/* Where to send the money — the admin needs this to pay out. */}
            {(
              [
                ["labelBankName", request.bankName],
                ["labelAccountTitle", request.accountTitle],
                ["labelIban", request.iban],
              ] as const
            ).map(([label, value]) =>
              value ? (
                <div key={label} className="flex items-start justify-between gap-4">
                  <span className="text-muted-foreground shrink-0">{t(label)}</span>
                  <span
                    className={cn(
                      "text-end text-xs text-foreground select-all",
                      label === "labelIban" && "font-mono"
                    )}
                    dir={label === "labelIban" ? "ltr" : undefined}
                  >
                    {value}
                  </span>
                </div>
              ) : null
            )}
            {request.note && (
              <div className="flex items-start justify-between gap-4">
                <span className="text-muted-foreground shrink-0">{t("labelNote")}</span>
                <span className="text-end text-xs text-foreground">{request.note}</span>
              </div>
            )}
          </div>

          {/* Optional note / reason textarea */}
          <div className="space-y-1.5">
            <Label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
              {isMarkDone ? t("noteLabel") : t("reasonLabel")}
            </Label>
            <Textarea
              placeholder={isMarkDone ? t("notePlaceholder") : t("reasonPlaceholder")}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={500}
              rows={3}
              className="resize-none text-sm"
            />
            <p className="text-[10px] text-muted-foreground text-end">{note.length}/500</p>
          </div>

          {/* Helper / warning note */}
          {isMarkDone ? (
            <div className="flex items-start gap-2 text-xs text-destructive bg-destructive/10 rounded-[var(--radius)] border border-destructive/20 p-3">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{wouldOverdraw ? t("insufficientBalanceWarning") : t("markDoneWarning")}</span>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground bg-muted/30 rounded-[var(--radius)] border border-border p-3">
              {t("rejectHelperText")}
            </p>
          )}
        </div>

        <DialogFooter className="gap-2 sm:gap-2">
          <Button
            variant="outline"
            onClick={handleClose}
            disabled={isPending}
            className="rounded-[var(--radius-pill)]"
          >
            {t("cancel")}
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={isPending}
            className={
              isMarkDone
                ? "bg-primary text-primary-foreground hover:bg-primary/90 rounded-[var(--radius-pill)]"
                : "bg-destructive text-destructive-foreground hover:bg-destructive/90 rounded-[var(--radius-pill)]"
            }
          >
            {isPending
              ? isMarkDone
                ? t("markingDone")
                : t("rejecting")
              : isMarkDone
                ? t("markDoneBtn")
                : t("rejectBtn")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
