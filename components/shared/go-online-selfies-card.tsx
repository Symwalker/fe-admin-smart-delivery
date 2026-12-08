"use client";

// components/shared/go-online-selfies-card.tsx
// Phase-5 #12 — Rider "Go-Online Selfies" review card (rider detail page).
// Shows the latest selfie thumbnail + a history list (capturedAt, status,
// session window startedAt→endedAt) with optional approve / reject actions.
//   GET  /api/v1/admin/riders/:id/go-online-selfies
//   POST /api/v1/admin/riders/go-online-selfies/:sessionId/review { status, note }
// Photos render through ZoomableImage (resolves the stored path, click to enlarge).

import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Camera, Check, X, Loader2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button/button";
import { Separator } from "@/components/ui/separator";
import { ZoomableImage } from "@/components/shared/image-lightbox";
import { cn } from "@/lib/tailwindUtils/utils";
import {
  useGoOnlineSelfies,
  useReviewGoOnlineSelfie,
  type GoOnlineSelfie,
  type GoOnlineSelfieStatus,
} from "@/hooks/use-onboarding";
import { formatTenantDateTime, formatTenantTime } from "@/lib/dates/tenant-time";

function statusColor(status: GoOnlineSelfieStatus): string {
  switch (status) {
    case "approved":
      return "bg-[#00AA2F]/10 text-[#00AA2F] border-[#00AA2F]/20";
    case "rejected":
      return "bg-destructive/10 text-destructive border-destructive/20";
    default:
      return "bg-warning/10 text-warning border-warning/20";
  }
}

export function GoOnlineSelfiesCard({ riderId }: { riderId: string }) {
  const t = useTranslations("admin.riders.goOnlineSelfies");
  const { data, isLoading } = useGoOnlineSelfies(riderId);
  const review = useReviewGoOnlineSelfie();

  const items = data?.items ?? [];
  const latest = items[0] ?? null;

  function handleReview(
    sessionId: string,
    status: Extract<GoOnlineSelfieStatus, "approved" | "rejected">
  ) {
    review.mutate(
      { riderId, sessionId, status },
      {
        onSuccess: () => {
          toast.success(status === "approved" ? t("approvedToast") : t("rejectedToast"));
        },
        onError: () => {
          toast.error(t("reviewError"));
        },
      }
    );
  }

  return (
    <Card className="gap-0 py-0">
      <CardHeader className="px-5 py-4 border-b border-border">
        <CardTitle className="text-sm font-semibold flex items-center gap-2">
          <Camera className="h-4 w-4 shrink-0" />
          {t("title")}
        </CardTitle>
      </CardHeader>
      <CardContent className="p-5">
        {isLoading ? (
          <p className="text-xs text-muted-foreground text-center py-6">{t("empty")}</p>
        ) : items.length === 0 ? (
          <p className="text-xs text-muted-foreground text-center py-6">{t("empty")}</p>
        ) : (
          <div className="space-y-5">
            {/* Latest selfie thumbnail */}
            {latest && (
              <div className="flex items-start gap-4">
                {/* A selfie is identity evidence — it has to be enlargeable, or
                    the reviewer is approving a 96px thumbnail. */}
                <div className="w-24 shrink-0">
                  <ZoomableImage
                    src={latest.selfieUrl}
                    alt={t("latest")}
                    className="h-24 object-cover"
                    fallbackClassName="h-24"
                    unavailableLabel={t("noPhoto")}
                  />
                </div>
                <div className="min-w-0">
                  <p className="text-[10px] uppercase tracking-wide text-muted-foreground font-medium mb-1">
                    {t("latest")}
                  </p>
                  <Badge
                    className={cn(
                      "text-[10px] px-2 py-0.5 rounded-full border font-medium",
                      statusColor(latest.status)
                    )}
                  >
                    {t(`status.${latest.status}`)}
                  </Badge>
                  <p className="text-xs text-muted-foreground mt-2">
                    {t("capturedAt", { time: formatTenantDateTime(latest.capturedAt) })}
                  </p>
                </div>
              </div>
            )}

            <Separator />

            {/* History list */}
            <div className="space-y-1">
              <p className="text-xs font-semibold text-foreground mb-2">{t("history")}</p>
              <ul className="space-y-2">
                {items.map((selfie) => (
                  <SelfieHistoryRow
                    key={selfie.id}
                    selfie={selfie}
                    onApprove={() => handleReview(selfie.sessionId, "approved")}
                    onReject={() => handleReview(selfie.sessionId, "rejected")}
                    isPending={review.isPending}
                  />
                ))}
              </ul>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function SelfieHistoryRow({
  selfie,
  onApprove,
  onReject,
  isPending,
}: {
  selfie: GoOnlineSelfie;
  onApprove: () => void;
  onReject: () => void;
  isPending: boolean;
}) {
  const t = useTranslations("admin.riders.goOnlineSelfies");

  const start = selfie.startedAt ? formatTenantTime(selfie.startedAt) : "—";
  const sessionText = selfie.endedAt
    ? t("sessionWindow", { start, end: formatTenantTime(selfie.endedAt) })
    : t("sessionOngoing", { start });

  return (
    <li className="flex items-center justify-between gap-3 rounded-[var(--radius)] border border-border p-2.5">
      <div className="flex items-center gap-3 min-w-0">
        <div className="w-10 shrink-0">
          <ZoomableImage
            src={selfie.selfieUrl}
            alt={t("latest")}
            className="h-10 object-cover"
            fallbackClassName="h-10 [&>span]:hidden"
            unavailableLabel={t("noPhoto")}
          />
        </div>
        <div className="min-w-0">
          <p className="text-xs text-foreground">
            {t("capturedAt", { time: formatTenantDateTime(selfie.capturedAt) })}
          </p>
          <p className="text-[10px] text-muted-foreground truncate">{sessionText}</p>
        </div>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <Badge
          className={cn(
            "text-[10px] px-2 py-0.5 rounded-full border font-medium",
            statusColor(selfie.status)
          )}
        >
          {t(`status.${selfie.status}`)}
        </Badge>
        {selfie.status === "pending_review" && (
          <div className="flex items-center gap-1">
            <Button
              size="icon"
              variant="outline"
              disabled={isPending}
              onClick={onApprove}
              aria-label={t("approve")}
              className="h-7 w-7 border-[#00AA2F]/40 text-[#00AA2F] hover:bg-[#00AA2F]/10"
            >
              {isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Check className="h-3.5 w-3.5" />
              )}
            </Button>
            <Button
              size="icon"
              variant="outline"
              disabled={isPending}
              onClick={onReject}
              aria-label={t("reject")}
              className="h-7 w-7 border-destructive/40 text-destructive hover:bg-destructive/10"
            >
              <X className="h-3.5 w-3.5" />
            </Button>
          </div>
        )}
      </div>
    </li>
  );
}
