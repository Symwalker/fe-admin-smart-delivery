"use client";

// components/shared/conflict-status-control.tsx
// Status workflow control for a conflict ticket (Feature #8).
// Surfaces the valid next states for the current status as action buttons:
//   open → pending → in_process → closed   (forward flow)
//   closed → reopened                       (reopen)
// Moving to `closed` opens a dialog that REQUIRES a resolution note.
// Other transitions confirm with an optional note. Calls useUpdateConflictStatus().
//
// COD settlement claims (category cod_settlement) read differently:
//   • `closed` WITHOUT approval is a rejection, so it is labelled "Reject claim"
//     and only an approver (lib/conflicts/cod-settlement.canApproveCodSettlement)
//     is offered it;
//   • once the claim is CLEARED (money moved) closed/reopened are hidden — the
//     server refuses with 409 cod_settlement_already_cleared.
// The transition dialog is exported so the admin COD panel's "Reject claim"
// button opens THIS dialog instead of growing a second one.

import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { CheckCircle2, RotateCcw, ChevronDown, XCircle } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/tailwindUtils/utils";
import { useUpdateConflictStatus, type Conflict, type ConflictStatus } from "@/hooks/use-conflicts";
import { useCurrentUser } from "@/hooks/use-current-user";
import { useAppSelector } from "@/redux/store";
import { serverErrorCode, serverErrorMessage } from "@/lib/axios/server-error";
import { canApproveCodSettlement, isCodSettlementClaim } from "@/lib/conflicts/cod-settlement";
import { allowedConflictTransitions } from "@/lib/conflicts/transitions";

// ─── Status presentation + transitions ──────────────────────────────────────────

export function conflictStatusBadgeClass(status: ConflictStatus): string {
  switch (status) {
    case "open":
      return "bg-[#CF2121]/10 text-[#CF2121] border-[#CF2121]/20";
    case "pending":
      return "bg-warning/10 text-warning border-warning/20";
    case "in_process":
      return "bg-[#F15922]/10 text-[#F15922] border-[#F15922]/20";
    case "closed":
      return "bg-[#00AA2F]/10 text-[#00AA2F] border-[#00AA2F]/20";
    case "reopened":
      return "bg-info/10 text-info border-info/20";
    default:
      return "bg-muted text-muted-foreground border-border";
  }
}

/** Does this viewer hold the COD-claim approver grant? (admin / super_admin / employee+settlements) */
export function useCanApproveCodSettlement(): boolean {
  const { role } = useCurrentUser();
  const permissions = useAppSelector((s) => s.login.user?.permissions);
  return canApproveCodSettlement(role, permissions as string[] | undefined);
}

// ─── Transition dialog ──────────────────────────────────────────────────────────

/**
 * Confirm a status move. `closed` REQUIRES a resolution note (≥3 chars). On a
 * COD claim, `closed` is a rejection and is worded as one.
 */
export function ConflictTransitionDialog({
  conflict,
  target,
  onClose,
}: {
  conflict: Conflict;
  /** null = dialog closed. */
  target: ConflictStatus | null;
  onClose: () => void;
}) {
  const t = useTranslations("admin.conflicts.statusControl");
  const tStatus = useTranslations("admin.conflicts.status");
  const tToast = useTranslations("admin.conflicts.toasts");
  const tCod = useTranslations("admin.conflicts.cod");

  const { mutate, isPending } = useUpdateConflictStatus();
  const [note, setNote] = useState("");

  const dialogOpen = target !== null;
  const requiresNote = target === "closed";
  const isClaim = isCodSettlementClaim(conflict);
  const isReject = isClaim && target === "closed";
  const noteTrimmed = note.trim();
  const canSubmit = !requiresNote || noteTrimmed.length >= 3;

  useEffect(() => {
    if (dialogOpen) setNote("");
  }, [dialogOpen]);

  const statusLabel = (s: ConflictStatus) => (tStatus.has(s) ? tStatus(s) : s.replace(/_/g, " "));

  function handleConfirm() {
    if (target === null) return;
    if (requiresNote && !canSubmit) return;
    mutate(
      {
        id: conflict.id,
        status: target,
        resolutionNote: noteTrimmed || undefined,
      },
      {
        onSuccess: () => {
          toast.success(tToast("statusUpdated", { status: statusLabel(target) }));
          setNote("");
          onClose();
        },
        onError: (err) => {
          // The server's code first (409 cod_settlement_already_cleared …),
          // then its own sentence, then the generic fallback.
          const code = serverErrorCode(err);
          const msg =
            code && tCod.has(`errors.${code}`)
              ? tCod(`errors.${code}`)
              : (serverErrorMessage(err) ?? tToast("statusError"));
          toast.error(msg);
        },
      }
    );
  }

  return (
    <Dialog open={dialogOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>
            {isReject ? tCod("reject") : requiresNote ? t("closeTitle") : t("confirmTitle")}
          </DialogTitle>
          <DialogDescription>
            {target &&
              (isReject
                ? tCod("rejectDescription")
                : t("confirmDescription", {
                    status: statusLabel(target),
                    // A COD claim has no order; the sentence must not read "#null".
                    orderNumber: conflict.orderNumber ?? "—",
                  }))}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2 py-2">
          <Label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
            {requiresNote ? t("resolutionNoteRequired") : t("noteOptional")}
          </Label>
          <Textarea
            placeholder={requiresNote ? t("resolutionNotePlaceholder") : t("notePlaceholder")}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={1000}
            rows={3}
            className="resize-none text-sm"
          />
          {requiresNote && !canSubmit && (
            <p className="text-[10px] text-destructive">{t("resolutionNoteHint")}</p>
          )}
        </div>

        <DialogFooter className="gap-2 sm:gap-2">
          <Button
            variant="outline"
            onClick={onClose}
            disabled={isPending}
            className="rounded-[var(--radius-pill)]"
          >
            {t("cancel")}
          </Button>
          <Button
            onClick={handleConfirm}
            disabled={isPending || !canSubmit}
            className={cn(
              "rounded-[var(--radius-pill)]",
              isReject
                ? "bg-destructive text-white hover:bg-destructive/90"
                : "bg-primary text-primary-foreground hover:bg-primary/90"
            )}
          >
            {isPending ? t("submitting") : isReject ? tCod("reject") : t("confirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── Component ──────────────────────────────────────────────────────────────────

export function ConflictStatusControl({ conflict }: { conflict: Conflict }) {
  const t = useTranslations("admin.conflicts.statusControl");
  const tStatus = useTranslations("admin.conflicts.status");
  const tCod = useTranslations("admin.conflicts.cod");

  const { isAdmin, userId } = useCurrentUser();
  const canApprove = useCanApproveCodSettlement();
  const isRaiser = !!userId && conflict.raisedByUserId?.toLowerCase() === userId.toLowerCase();
  const isClaim = isCodSettlementClaim(conflict);

  // Pending transition target (drives the confirm dialog). null = closed dialog.
  const [target, setTarget] = useState<ConflictStatus | null>(null);

  const allowedStatuses = useMemo(
    () => allowedConflictTransitions(conflict, { isAdmin, isRaiser, canApprove }),
    [conflict, isAdmin, isRaiser, canApprove]
  );

  const statusLabel = (s: ConflictStatus) => (tStatus.has(s) ? tStatus(s) : s.replace(/_/g, " "));

  const getActionLabel = (s: ConflictStatus) => {
    switch (s) {
      case "pending":
        return t("moveToPending");
      case "in_process":
        return t("moveToInProcess");
      case "closed":
        // On a claim, closing without approving IS rejecting it.
        return isClaim ? tCod("reject") : t("closeTicket");
      case "reopened":
        return t("reopen");
      default:
        return t("moveTo", { status: statusLabel(s) });
    }
  };

  return (
    <div className="rounded-[var(--radius)] border border-border bg-card p-4 space-y-3">
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
          {t("currentStatus")}
        </span>
        <Badge
          className={cn(
            "text-[10px] px-2.5 py-0.5 rounded-full border font-medium",
            conflictStatusBadgeClass(conflict.status)
          )}
        >
          {statusLabel(conflict.status)}
        </Badge>
      </div>

      {/* Existing resolution note (when closed) */}
      {conflict.resolutionNote && (
        <div className="rounded-[var(--radius)] border border-border bg-muted/20 p-3">
          <p className="text-[10px] uppercase tracking-wide text-muted-foreground font-medium mb-1">
            {t("resolutionNote")}
          </p>
          <p className="text-xs text-foreground">{conflict.resolutionNote}</p>
        </div>
      )}

      {/* Transition actions */}
      {allowedStatuses.length > 0 && (
        <div className="flex">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                size="sm"
                className="bg-primary text-primary-foreground hover:bg-primary/90 rounded-[var(--radius-pill)] text-xs h-8 gap-1.5 min-w-[140px] justify-between px-3"
              >
                {t("confirmTitle")}
                <ChevronDown className="h-3.5 w-3.5" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-auto min-w-[140px] whitespace-nowrap">
              {allowedStatuses.map((s) => (
                <DropdownMenuItem
                  key={s}
                  onClick={() => setTarget(s)}
                  className="gap-2 cursor-pointer text-xs whitespace-nowrap"
                >
                  {s === "closed" &&
                    (isClaim ? (
                      <XCircle className="h-3.5 w-3.5 text-destructive" />
                    ) : (
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#00AA2F]" />
                    ))}
                  {s === "reopened" && <RotateCcw className="h-3.5 w-3.5 text-info" />}
                  {getActionLabel(s)}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      )}

      <ConflictTransitionDialog
        conflict={conflict}
        target={target}
        onClose={() => setTarget(null)}
      />
    </div>
  );
}
