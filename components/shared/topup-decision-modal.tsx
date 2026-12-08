"use client";

// components/shared/topup-decision-modal.tsx
// Admin modal to approve or reject a rider wallet top-up request.
// Approve  → PATCH /wallet/topup-requests/:id/approve  (credits rider wallet).
// Reject   → PATCH /wallet/topup-requests/:id/reject   (marks rejected, no wallet change).

import { useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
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
  useApproveTopup,
  useRejectTopup,
  topupOwnerOf,
  type TopupRequest,
} from "@/hooks/use-foodgo";
import { useAdminRiderWallet, useAdminVendorWallet } from "@/hooks/use-admin-wallet";
import { formatMoneyWithCurrency, toMoneyNumber, DEFAULT_CURRENCY } from "@/lib/money/money";
import { useCurrentLocale } from "@/hooks/use-current-locale";

/** admin.topup keys that have a vendor-worded twin under `vendorOwner`. */
type OwnerWordedKey =
  | "approveDescription"
  | "rejectDescription"
  | "labelRider"
  | "labelNote"
  | "approveHelperText"
  | "rejectHelperText"
  | "approveSuccess";

type DecisionAction = "approve" | "reject";

interface TopupDecisionModalProps {
  request: TopupRequest;
  action: DecisionAction;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone?: () => void;
  /**
   * Rider name resolved by the queue page from the riders list, used when the
   * list response does not carry `riderName` yet (wallet-issues #17).
   */
  requesterName?: string | null;
}

export function TopupDecisionModal({
  request,
  action,
  open,
  onOpenChange,
  onDone,
  requesterName,
}: TopupDecisionModalProps) {
  const t = useTranslations("admin.topup");
  const [note, setNote] = useState("");

  // wallet-issues #17 — an admin used to approve wallet credit with nothing on
  // screen but a UUID and an amount. The owner's CURRENT balance is fetched
  // only while the modal is open, so the queue itself stays a single request.
  //
  // TWO reads, exactly one enabled: a vendor top-up credits a BRANCH payable,
  // which the rider wallet endpoint knows nothing about. Same shape as
  // withdrawal-decision-modal, which already had to solve this.
  const { ownerType, ownerId } = topupOwnerOf(request);
  const isRiderOwner = ownerType === "rider";
  const riderWallet = useAdminRiderWallet(ownerId ?? "", { enabled: open && isRiderOwner });
  const vendorWallet = useAdminVendorWallet(ownerId ?? "", { enabled: open && !isRiderOwner });
  const wallet = isRiderOwner ? riderWallet : vendorWallet;
  const riderName = request.ownerName ?? request.riderName ?? requesterName ?? null;
  // The copy names the requester's role: a vendor row must not read "rider" or
  // "wallet" — its credit lands in a branch balance.
  const ownerKey = <K extends OwnerWordedKey>(key: K) =>
    isRiderOwner ? key : (`vendorOwner.${key}` as const);

  const approveMutation = useApproveTopup();
  const rejectMutation = useRejectTopup();

  const isPending = approveMutation.isPending || rejectMutation.isPending;
  const isApprove = action === "approve";

  function handleSubmit() {
    const trimmed = note.trim() || undefined;

    if (isApprove) {
      approveMutation.mutate(
        // The owner id travels with the mutation so the right caches are
        // invalidated even on a backend that answers without the request row
        // (wallet-issues #7 — the old code keyed the cache off the REQUEST id).
        // useApproveTopup branches on the response's ownerType.
        { id: request.id, note: trimmed, riderId: ownerId ?? undefined },
        {
          onSuccess: () => {
            toast.success(
              t(ownerKey("approveSuccess"), { riderId: riderName ?? ownerId ?? request.id })
            );
            handleClose();
            onDone?.();
          },
          onError: (err) => {
            const msg = err instanceof Error ? err.message : t("approveError");
            toast.error(msg);
          },
        }
      );
    } else {
      rejectMutation.mutate(
        { id: request.id, reason: trimmed },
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

  // Money goes through the one admin formatter (wallet-issues #21): the page's
  // next-intl locale, never the viewer's browser locale.
  const locale = useCurrentLocale();
  // The currency CODE is data — it comes from the rider's wallet response, not
  // from the message catalogue. The catalogues used to carry it as literal copy
  // ("Credit PKR {amount}…"), and the Arabic one said "ريال" — an admin working
  // in Arabic was told they were crediting riyals to a PKR wallet.
  const currency = wallet.data?.currency ?? DEFAULT_CURRENCY;
  const amountDisplay = formatMoneyWithCurrency(request.amount, locale, currency);

  // Balance context. `projected` is what the wallet becomes if this approval
  // goes through — the question an admin actually has to answer here.
  //
  // The two endpoints name the figure differently and that is not cosmetic: a
  // rider's spendable money is `balance` on their wallet, a vendor's is
  // `payable` on their ledger read (a vendor's real money sits at the branch
  // payable tier). Same split as withdrawal-decision-modal.
  const currentBalance = isRiderOwner
    ? (riderWallet.data?.balance ?? null)
    : (vendorWallet.data?.payable ?? null);
  const projectedBalance =
    currentBalance === null ? null : currentBalance + toMoneyNumber(request.amount);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{isApprove ? t("approveTitle") : t("rejectTitle")}</DialogTitle>
          <DialogDescription>
            {isApprove
              ? t(ownerKey("approveDescription"), {
                  amount: amountDisplay,
                  riderId: riderName ?? ownerId ?? request.id,
                })
              : t(ownerKey("rejectDescription"), { riderId: riderName ?? ownerId ?? request.id })}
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
              <span className="text-muted-foreground shrink-0">{t(ownerKey("labelRider"))}</span>
              {/* Name first when it is known; the id stays visible underneath
                  because it is what every other admin surface is keyed by. */}
              <span className="text-end min-w-0">
                {riderName && (
                  <span className="block text-sm font-medium text-foreground truncate">
                    {riderName}
                  </span>
                )}
                <span className="block font-mono text-[11px] text-muted-foreground" dir="ltr">
                  {ownerId ?? "—"}
                </span>
              </span>
            </div>

            {/* WHICH BRANCH the credit lands in.
                A vendor with several branches picks one, and the credit goes to
                THAT branch's payable — so an admin approving without seeing it
                is releasing money into an account they did not choose and
                cannot verify. The server already returns `branchName`
                (attachOwnerNames joins it); it was simply not rendered.
                Hidden for riders, who have no branch. */}
            {request.branchName && (
              <div className="flex items-start justify-between gap-4">
                <span className="text-muted-foreground shrink-0">{t("labelBranch")}</span>
                <span className="text-end text-sm font-medium text-foreground">
                  {request.branchName}
                </span>
              </div>
            )}

            {/* Current balance + what approval makes it (wallet-issues #17). */}
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">{t("labelCurrentBalance")}</span>
              <span className="font-semibold tabular-nums" dir="ltr">
                {wallet.isLoading
                  ? "…"
                  : currentBalance === null
                    ? t("balanceUnavailable")
                    : formatMoneyWithCurrency(currentBalance, locale, currency)}
              </span>
            </div>
            {isApprove && projectedBalance !== null && (
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">{t("labelBalanceAfter")}</span>
                <span className="font-semibold tabular-nums text-success" dir="ltr">
                  {formatMoneyWithCurrency(projectedBalance, locale, currency)}
                </span>
              </div>
            )}
            {request.note && (
              <div className="flex items-start justify-between gap-4">
                <span className="text-muted-foreground shrink-0">{t(ownerKey("labelNote"))}</span>
                <span className="text-end text-xs text-foreground">{request.note}</span>
              </div>
            )}
          </div>

          {/* Optional note / reason textarea */}
          <div className="space-y-1.5">
            <Label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
              {isApprove ? t("noteLabel") : t("reasonLabel")}
            </Label>
            <Textarea
              placeholder={isApprove ? t("notePlaceholder") : t("reasonPlaceholder")}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={500}
              rows={3}
              className="resize-none text-sm"
            />
            <p className="text-[10px] text-muted-foreground text-end">{note.length}/500</p>
          </div>

          {/* Helper note */}
          <p className="text-xs text-muted-foreground bg-muted/30 rounded-[var(--radius)] border border-border p-3">
            {isApprove ? t(ownerKey("approveHelperText")) : t(ownerKey("rejectHelperText"))}
          </p>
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
              isApprove
                ? "bg-primary text-primary-foreground hover:bg-primary/90 rounded-[var(--radius-pill)]"
                : "bg-destructive text-destructive-foreground hover:bg-destructive/90 rounded-[var(--radius-pill)]"
            }
          >
            {isPending
              ? isApprove
                ? t("approving")
                : t("rejecting")
              : isApprove
                ? t("approveBtn")
                : t("rejectBtn")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
