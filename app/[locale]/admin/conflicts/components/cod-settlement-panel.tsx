"use client";

// Admin panel for a COD settlement claim (category cod_settlement).
//
// Approving pays the vendor and debits the rider's wallet in ONE server
// transaction, so everything the admin needs to decide is on this panel before
// the button: claimed vs payable-now (with order numbers and branches), orders
// the rider settled since the claim, newer orders NOT included, the rider's
// wallet before → after, whether that locks the rider, and their active trips.
//
// The button binds the money: "Approve & pay vendor PKR X" sends X as
// `expectedAmount`, and the server refuses (409 cod_settlement_amount_changed)
// if the live sum moved — the hook then refetches this preview so the next
// click shows the new figure. Nothing here adds money up; every figure is the
// server's.
//
// Approve AND reject are gated on canApproveCodSettlement (admin, super_admin,
// employee with `settlements`). The disputes page sits under the much broader
// `orders` screen, so seeing the claim is not the same as being allowed to pay it.

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { AlertTriangle, ArrowRight, HandCoins, Info, Lock, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/tailwindUtils/utils";
import {
  ConflictTransitionDialog,
  useCanApproveCodSettlement,
} from "@/components/shared/conflict-status-control";
import {
  useApproveCodSettlement,
  useCodSettlementPreview,
  type CodSettlementOutcome,
  type CodSettlementPreview,
  type Conflict,
  type ConflictStatus,
} from "@/hooks/use-conflicts";
import { useCurrentLocale } from "@/hooks/use-current-locale";
import { useCurrentUser } from "@/hooks/use-current-user";
import { codClaimOutcome, isCodSettlementClaim } from "@/lib/conflicts/cod-settlement";
import { serverErrorCode, serverErrorMessage } from "@/lib/axios/server-error";
import { formatMoneyWithCurrency, isolateLtr } from "@/lib/money/money";
import { formatTenantDate, formatTenantDateTime, formatTenantTime } from "@/lib/dates/tenant-time";
import { approveCodSettlementSchema, RESOLUTION_NOTE_MAX } from "@/validations/cod-settlement";

function outcomeBadgeClass(outcome: CodSettlementOutcome): string {
  switch (outcome) {
    case "cleared":
      return "bg-success/10 text-success border-success/20";
    case "rejected":
      return "bg-destructive/10 text-destructive border-destructive/20";
    default:
      return "bg-warning/10 text-warning border-warning/20";
  }
}

function Notice({
  tone,
  icon: Icon,
  children,
}: {
  tone: "warning" | "destructive" | "info";
  icon: typeof Info;
  children: React.ReactNode;
}) {
  return (
    <p
      className={cn(
        "flex items-start gap-2 rounded-[var(--radius)] border p-3 text-xs",
        tone === "warning" && "text-warning bg-warning/5 border-warning/20",
        tone === "destructive" && "text-destructive bg-destructive/5 border-destructive/20",
        tone === "info" && "text-muted-foreground bg-muted/30 border-border"
      )}
    >
      <Icon className="h-3.5 w-3.5 mt-0.5 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

export function CodSettlementPanel({ conflict }: { conflict: Conflict }) {
  const t = useTranslations("admin.conflicts.cod");
  const locale = useCurrentLocale();
  const { userId } = useCurrentUser();
  const canApprove = useCanApproveCodSettlement();

  const isClaim = isCodSettlementClaim(conflict);
  const outcome = codClaimOutcome(conflict);
  const claim = conflict.codSettlement ?? null;
  // An older backend may omit the read model; an open ticket is still decidable.
  const decidable =
    isClaim && (outcome === "pending" || (outcome === null && conflict.status !== "closed"));

  const preview = useCodSettlementPreview(conflict.id, { enabled: canApprove && decidable });

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [rejectTarget, setRejectTarget] = useState<ConflictStatus | null>(null);

  if (!isClaim) return null;

  const money = (v: string | number | null | undefined) => formatMoneyWithCurrency(v, locale);
  const inSentence = (v: string | number | null | undefined) => isolateLtr(money(v));

  return (
    <Card className="gap-0 py-0">
      <CardHeader className="px-5 py-4 border-b border-border">
        <CardTitle className="text-sm font-semibold flex items-center gap-2">
          <HandCoins className="h-4 w-4 text-warning" />
          {t("panelTitle")}
          {outcome && (
            <Badge
              className={cn(
                "ms-auto text-[10px] px-2 py-0.5 rounded-full border font-medium",
                outcomeBadgeClass(outcome)
              )}
            >
              {t(`outcome.${outcome}`)}
            </Badge>
          )}
        </CardTitle>
      </CardHeader>

      <CardContent className="p-5 space-y-3 text-sm">
        {conflict.vendorName && (
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-muted-foreground">{t("vendor")}</span>
            <span className="text-xs font-medium text-foreground text-end">
              {conflict.vendorName}
            </span>
          </div>
        )}
        {conflict.riderName && (
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-muted-foreground">{t("rider")}</span>
            <span className="text-xs font-medium text-foreground text-end">
              {conflict.riderName}
            </span>
          </div>
        )}

        {/* The server's snapshot at raise time — always shown. */}
        {claim && (
          <p className="text-xs text-foreground">
            {t("snapshot", {
              amount: inSentence(claim.claimAmount),
              count: claim.orderCount,
              date: isolateLtr(formatTenantDate(claim.snapshotAt)),
            })}
          </p>
        )}

        {outcome === "cleared" && claim && (
          <Notice tone="info" icon={Info}>
            {claim.clearedBy && userId && claim.clearedBy.toLowerCase() === userId.toLowerCase()
              ? t("cleared", {
                  amount: inSentence(claim.clearedAmount ?? claim.claimAmount),
                  date: isolateLtr(formatTenantDateTime(claim.clearedAt)),
                  admin: t("you"),
                })
              : t("clearedNoActor", {
                  amount: inSentence(claim.clearedAmount ?? claim.claimAmount),
                  date: isolateLtr(formatTenantDateTime(claim.clearedAt)),
                })}
          </Notice>
        )}

        {decidable && !canApprove && (
          <Notice tone="info" icon={Lock}>
            {t("approverOnly")}
          </Notice>
        )}

        {decidable && canApprove && (
          <>
            {preview.isLoading && (
              <div className="space-y-2">
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-4 w-1/2" />
                <Skeleton className="h-16 w-full" />
              </div>
            )}
            {preview.isError && (
              <Notice tone="destructive" icon={AlertTriangle}>
                {t("previewError")}
              </Notice>
            )}
            {preview.data && (
              <PreviewBody
                preview={preview.data}
                money={money}
                inSentence={inSentence}
                onApprove={() => setConfirmOpen(true)}
                onReject={() => setRejectTarget("closed")}
              />
            )}
          </>
        )}
      </CardContent>

      {preview.data && (
        <ApproveDialog
          open={confirmOpen}
          onOpenChange={setConfirmOpen}
          conflict={conflict}
          preview={preview.data}
          inSentence={inSentence}
        />
      )}
      <ConflictTransitionDialog
        conflict={conflict}
        target={rejectTarget}
        onClose={() => setRejectTarget(null)}
      />
    </Card>
  );
}

// ─── Preview body ─────────────────────────────────────────────────────────────

function PreviewBody({
  preview,
  money,
  inSentence,
  onApprove,
  onReject,
}: {
  preview: CodSettlementPreview;
  money: (v: string | number | null | undefined) => string;
  inSentence: (v: string | number | null | undefined) => string;
  onApprove: () => void;
  onReject: () => void;
}) {
  const t = useTranslations("admin.conflicts.cod");
  const { current, rider } = preview;
  const nothingPayable = current.orderCount === 0;
  const blockedByPin = !!preview.liveSettlementPin;

  return (
    <div className="space-y-3">
      <p className="text-sm font-semibold text-foreground">
        {t("current", { amount: inSentence(current.amount), count: current.orderCount })}
      </p>

      {preview.settledSinceClaimCount > 0 && (
        <Notice tone="info" icon={Info}>
          {t("settledSince", { count: preview.settledSinceClaimCount })}
        </Notice>
      )}
      {preview.newerPendingCount > 0 && (
        <Notice tone="info" icon={Info}>
          {t("newer", { count: preview.newerPendingCount })}
        </Notice>
      )}

      {current.orders.length > 0 && (
        <div className="space-y-1.5">
          <span className="text-xs text-muted-foreground">{t("ordersHeading")}</span>
          <div className="overflow-x-auto rounded-[var(--radius)] border border-border">
            <table className="w-full text-xs">
              <thead className="bg-muted/30">
                <tr>
                  <th scope="col" className="px-3 py-2 text-start font-medium">
                    {t("columns.order")}
                  </th>
                  <th scope="col" className="px-3 py-2 text-start font-medium">
                    {t("columns.branch")}
                  </th>
                  <th scope="col" className="px-3 py-2 text-start font-medium">
                    {t("columns.deliveredAt")}
                  </th>
                  <th scope="col" className="px-3 py-2 text-end font-medium">
                    {t("columns.amount")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {current.orders.map((o) => (
                  <tr key={o.orderId} className="border-t border-border">
                    <td className="px-3 py-2 font-mono" dir="ltr">
                      {o.orderNumber}
                    </td>
                    <td className="px-3 py-2">{o.branchName ?? "—"}</td>
                    <td className="px-3 py-2 tabular-nums" dir="ltr">
                      {o.deliveredAt ? formatTenantDate(o.deliveredAt) : "—"}
                    </td>
                    <td className="px-3 py-2 text-end tabular-nums" dir="ltr">
                      {money(o.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Wallet before → after. Each figure is its own LTR node and the arrow
          is a flex child that mirrors, so in Urdu/Arabic the row reads
          right-to-left with the arrow pointing the reading direction. */}
      <div
        className="flex flex-wrap items-center justify-between gap-2"
        aria-label={t("riderWallet", {
          balance: money(rider.walletBalance),
          after: money(rider.walletBalanceAfter),
        })}
      >
        <span className="text-xs text-muted-foreground">{t("riderWalletLabel")}</span>
        <span className="flex items-center gap-1.5 text-xs font-medium">
          <span className="tabular-nums" dir="ltr">
            {money(rider.walletBalance)}
          </span>
          <ArrowRight className="h-3.5 w-3.5 text-muted-foreground rtl:rotate-180" aria-hidden />
          <span className={cn("tabular-nums", rider.willLock && "text-destructive")} dir="ltr">
            {money(rider.walletBalanceAfter)}
          </span>
        </span>
      </div>

      {rider.willLock && (
        <Notice tone="destructive" icon={Lock}>
          {t("willLock")}
        </Notice>
      )}
      {rider.inProgressCount > 0 && (
        <Notice tone="warning" icon={AlertTriangle}>
          {t("inProgress", { count: rider.inProgressCount })}
        </Notice>
      )}
      {rider.assignedNotStartedCount > 0 && (
        <Notice tone="warning" icon={AlertTriangle}>
          {t("assignedNotStarted", { count: rider.assignedNotStartedCount })}
        </Notice>
      )}
      {preview.liveSettlementPin && (
        <Notice tone="warning" icon={AlertTriangle}>
          {t("livePin", {
            time: isolateLtr(formatTenantTime(preview.liveSettlementPin.expiresAt)),
          })}
        </Notice>
      )}
      {nothingPayable && (
        <Notice tone="info" icon={Info}>
          {t("nothingPayable")}
        </Notice>
      )}

      <div className="flex flex-wrap gap-2 pt-1">
        <Button
          size="sm"
          onClick={onApprove}
          disabled={nothingPayable || blockedByPin}
          className="rounded-[var(--radius-pill)] text-xs h-8 bg-primary text-primary-foreground hover:bg-primary/90"
        >
          {t("approve", { amount: inSentence(current.amount) })}
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={onReject}
          className="rounded-[var(--radius-pill)] text-xs h-8 gap-1.5 text-destructive border-destructive/30 hover:bg-destructive/10 hover:text-destructive"
        >
          <XCircle className="h-3.5 w-3.5" />
          {t("reject")}
        </Button>
      </div>
    </div>
  );
}

// ─── Confirm dialog ───────────────────────────────────────────────────────────

function ApproveDialog({
  open,
  onOpenChange,
  conflict,
  preview,
  inSentence,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  conflict: Conflict;
  preview: CodSettlementPreview;
  inSentence: (v: string | number | null | undefined) => string;
}) {
  const t = useTranslations("admin.conflicts.cod");
  const { mutate, isPending } = useApproveCodSettlement();
  const [note, setNote] = useState("");

  useEffect(() => {
    if (open) setNote("");
  }, [open]);

  // The figure on the button IS what is sent — never a client-side sum.
  const expectedAmount = preview.current.amount;
  const amount = inSentence(expectedAmount);

  function handleConfirm() {
    const parsed = approveCodSettlementSchema.safeParse({
      expectedAmount,
      ...(note.trim() ? { resolutionNote: note.trim() } : {}),
    });
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? t("previewError"));
      return;
    }
    mutate(
      {
        id: conflict.id,
        ...parsed.data,
        riderId: conflict.riderId ?? preview.rider.riderId,
        vendorId: conflict.vendorId,
      },
      {
        onSuccess: (data) => {
          toast.success(
            data.clearance?.alreadyApproved
              ? t("alreadyApprovedToast")
              : t("approvedToast", {
                  amount: inSentence(data.clearance?.clearedAmount ?? expectedAmount),
                })
          );
          onOpenChange(false);
        },
        onError: (err) => {
          const code = serverErrorCode(err);
          toast.error(
            code && t.has(`errors.${code}`)
              ? t(`errors.${code}`)
              : (serverErrorMessage(err) ?? t("previewError"))
          );
          // The preview is being refetched (useApproveCodSettlement.onError);
          // close so the admin re-reads the new figure before trying again.
          onOpenChange(false);
        },
      }
    );
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !isPending && onOpenChange(o)}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>
            {t("confirmTitle", { vendor: conflict.vendorName ?? t("vendor"), amount })}
          </DialogTitle>
          <DialogDescription>
            {t("confirmBody", { amount, rider: preview.rider.fullName })}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2 py-2">
          <Label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
            {t("noteLabel")}
          </Label>
          <Textarea
            placeholder={t("notePlaceholder")}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={RESOLUTION_NOTE_MAX}
            rows={3}
            className="resize-none text-sm"
          />
        </div>

        <DialogFooter className="gap-2 sm:gap-2">
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isPending}
            className="rounded-[var(--radius-pill)]"
          >
            {t("cancel")}
          </Button>
          <Button
            onClick={handleConfirm}
            disabled={isPending}
            className="bg-primary text-primary-foreground hover:bg-primary/90 rounded-[var(--radius-pill)]"
          >
            {isPending ? t("approving") : t("confirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
