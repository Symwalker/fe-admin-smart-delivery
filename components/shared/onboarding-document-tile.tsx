"use client";

// components/shared/onboarding-document-tile.tsx
// One reviewable document on a rider onboarding application (item 8A).
//
// Review state used to be PROFILE-level and singular — one reviewedAt, one
// rejectedReason — and `rejected` was terminal with no path back. Rejecting one
// blurry photo killed the entire application and the applicant re-uploaded all
// six documents from scratch. This tile is the unit that replaces that: each
// document carries its own verdict, its own reason, and its own attempt count.
//
// Three things this has to get visibly right, because they are the difference
// between a working round trip and a confusing one:
//   1. an already-approved document stays approved, and says so, on re-review;
//   2. a document that was re-uploaded since the last look is flagged, so the
//      reviewer knows what actually changed rather than re-checking all eight;
//   3. a rejection always shows the reason back to the reviewer, not just to
//      the applicant.

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Check, Clock, RefreshCw, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button/button";
import { Textarea } from "@/components/ui/textarea";
import { ZoomableImage } from "@/components/shared/image-lightbox";
import { cn } from "@/lib/tailwindUtils/utils";
import type { OnboardingDocStatus, OnboardingDocument } from "@/hooks/use-onboarding";
import { formatTenantDateTime } from "@/lib/dates/tenant-time";

function statusChip(status: OnboardingDocStatus): string {
  switch (status) {
    case "approved":
      return "bg-[#00AA2F]/10 text-[#00AA2F] border-[#00AA2F]/20";
    case "rejected":
      return "bg-destructive/10 text-destructive border-destructive/20";
    default:
      return "bg-warning/10 text-warning border-warning/20";
  }
}

export function OnboardingDocumentTile({
  document: doc,
  label,
  readOnly,
  isPending,
  onDecide,
}: {
  document: OnboardingDocument;
  /** Translated human name for this slot ("Guarantor 1 CNIC (front)"). */
  label: string;
  /** True once the application is decided, or when the backend has no review table. */
  readOnly: boolean;
  isPending: boolean;
  onDecide: (decision: Exclude<OnboardingDocStatus, "pending">, reason?: string) => void;
}) {
  const t = useTranslations("admin.onboarding.detail.review");
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");

  // attempt > 1 means the applicant replaced this file after a rejection. It is
  // the ONLY signal distinguishing "already looked at this" from "this is new",
  // so it gets its own ring and badge rather than a subtle colour shift.
  const reuploaded = doc.attempt > 1;

  function submitRejection() {
    const trimmed = reason.trim();
    if (!trimmed) return; // the backend 400s without one; don't fire a doomed request
    onDecide("rejected", trimmed);
    setRejecting(false);
    setReason("");
  }

  return (
    <div
      className={cn(
        "space-y-2 rounded-[var(--radius)] border p-3",
        doc.status === "approved" && "border-[#00AA2F]/30 bg-[#00AA2F]/5",
        doc.status === "rejected" && "border-destructive/30 bg-destructive/5",
        doc.status === "pending" && "border-border",
        reuploaded && doc.status === "pending" && "border-primary/40 bg-primary/5"
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
          {label}
        </p>
        <Badge
          className={cn(
            "shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium",
            statusChip(doc.status)
          )}
        >
          {t(`docStatus.${doc.status}`)}
        </Badge>
      </div>

      <ZoomableImage
        src={doc.url}
        alt={label}
        className="h-40 object-cover"
        fallbackClassName="h-40"
      />

      {reuploaded && (
        <p className="flex items-center gap-1.5 text-[10px] font-medium text-primary">
          <RefreshCw className="h-3 w-3 shrink-0" />
          {t("reuploaded", { attempt: doc.attempt })}
        </p>
      )}

      {doc.status === "rejected" && doc.rejectionReason && (
        <p className="rounded-[var(--radius)] border-s-2 border-destructive/40 bg-destructive/5 px-2 py-1.5 text-[11px] leading-snug text-destructive">
          {doc.rejectionReason}
        </p>
      )}

      {doc.reviewedAt && (
        <p className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
          <Clock className="h-3 w-3 shrink-0" />
          {t("reviewedAt", { date: formatTenantDateTime(doc.reviewedAt) })}
        </p>
      )}

      {!readOnly &&
        (rejecting ? (
          <div className="space-y-2">
            <Textarea
              autoFocus
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={t("reasonPlaceholder")}
              className="text-xs"
              aria-label={t("reasonLabel")}
            />
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                disabled={!reason.trim() || isPending}
                onClick={submitRejection}
                className="h-7 flex-1 rounded-[var(--radius-pill)] bg-destructive text-[11px] text-white hover:bg-destructive/90"
              >
                {t("confirmReject")}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setRejecting(false);
                  setReason("");
                }}
                className="h-7 rounded-[var(--radius-pill)] text-[11px]"
              >
                {t("cancel")}
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={isPending || doc.status === "approved"}
              onClick={() => onDecide("approved")}
              className="h-7 flex-1 gap-1 rounded-[var(--radius-pill)] border-[#00AA2F]/40 text-[11px] text-[#00AA2F] hover:bg-[#00AA2F]/10"
            >
              <Check className="h-3 w-3" />
              {t("approve")}
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={isPending}
              onClick={() => setRejecting(true)}
              className="h-7 flex-1 gap-1 rounded-[var(--radius-pill)] border-destructive/40 text-[11px] text-destructive hover:bg-destructive/10"
            >
              <X className="h-3 w-3" />
              {t("reject")}
            </Button>
          </div>
        ))}
    </div>
  );
}
