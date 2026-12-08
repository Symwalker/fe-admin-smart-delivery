"use client";

// Rider onboarding application detail / review.
//
// Item 8A — this page used to offer exactly ONE decision for the whole
// application: Approve, or Reject. Review state was profile-level and singular
// (one reviewedAt, one rejectedReason), `rejected` was terminal with no path
// back, and the applicant re-uploaded all six documents from scratch because
// one photo was blurry.
//
// It is now a per-document review. Each uploaded file carries its own verdict,
// its own rejection reason and its own attempt count; "Request changes" sends
// the application back for exactly the flagged documents while everything
// already approved stays approved. The profile-wide Reject survives as the
// terminal, deliberate refusal — demoted to a secondary action, because it is
// almost never the right answer for a bad photo.
//
// Photos render through ZoomableImage: a reviewer approving a CNIC has to read
// 13 digits off it, which a 160px thumbnail does not allow.

import { use, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { ArrowLeft, UserCircle2, CheckCircle2, Info, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Breadcrumbs } from "@/components/shared/breadcrumbs";
import { OnboardingApproveDialog } from "@/components/shared/onboarding-approve-dialog";
import { OnboardingRejectDialog } from "@/components/shared/onboarding-reject-dialog";
import { OnboardingRequestChangesDialog } from "@/components/shared/onboarding-request-changes-dialog";
import { OnboardingDocumentTile } from "@/components/shared/onboarding-document-tile";
import { toast } from "sonner";
import { cn } from "@/lib/tailwindUtils/utils";
import {
  documentsFromFlatFields,
  useDecideOnboardingDocument,
  useOnboardingById,
  type OnboardingDocStatus,
  type OnboardingDocType,
  type OnboardingDocument,
  type OnboardingGuarantor,
  type OnboardingStatus,
} from "@/hooks/use-onboarding";
import { formatTenantDateTime } from "@/lib/dates/tenant-time";

// ─── Helpers ─────────────────────────────────────────────────────────────────

function statusColor(status: OnboardingStatus): string {
  switch (status) {
    case "approved":
      return "bg-[#00AA2F]/10 text-[#00AA2F] border-[#00AA2F]/20";
    case "rejected":
      return "bg-destructive/10 text-destructive border-destructive/20";
    case "submitted":
      return "bg-warning/10 text-warning border-warning/20";
    case "changes_requested":
      // Deliberately NOT the destructive colour. `changes_requested` is a live
      // round trip, not a refusal, and colouring it like a rejection is how an
      // operator ends up abandoning an application that is still in play.
      return "bg-primary/10 text-primary border-primary/20";
    default:
      return "bg-info/10 text-info border-info/20";
  }
}

/** Applicant documents first, then each guarantor's — the review reading order. */
const APPLICANT_DOC_TYPES: OnboardingDocType[] = ["bill", "selfie", "cnicFront", "cnicBack"];

function InfoCell({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <p className="text-[10px] uppercase tracking-wide text-muted-foreground font-medium mb-0.5">
        {label}
      </p>
      <p className="text-sm font-semibold text-foreground break-words">{value}</p>
    </div>
  );
}

/** Guarantor identity. Their CNIC scans live in the review grid, not here — a
 *  document needs a verdict, and there is exactly one place verdicts are given. */
function GuarantorCard({ guarantor, index }: { guarantor: OnboardingGuarantor; index: number }) {
  const t = useTranslations("admin.onboarding.detail.guarantor");
  return (
    <Card className="gap-0 py-0">
      <CardHeader className="px-5 py-3 border-b border-border">
        <CardTitle className="text-sm font-semibold">{t("title", { number: index + 1 })}</CardTitle>
      </CardHeader>
      <CardContent className="p-5 space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <InfoCell label={t("name")} value={guarantor.name} />
          <InfoCell label={t("contact")} value={guarantor.contact} />
        </div>
        <InfoCell label={t("address")} value={guarantor.address} />
      </CardContent>
    </Card>
  );
}

// ─── Page ────────────────────────────────────────────────────────────────────

export default function OnboardingDetailPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = use(params);
  const t = useTranslations("admin.onboarding");
  const tDetail = useTranslations("admin.onboarding.detail");
  const tReview = useTranslations("admin.onboarding.detail.review");
  const tDocs = useTranslations("admin.onboarding.detail.docLabels");
  const tCommon = useTranslations("admin.common");
  const router = useRouter();

  const { data: app, isLoading, isError } = useOnboardingById(id);
  const decideDocument = useDecideOnboardingDocument();

  const [approveOpen, setApproveOpen] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [changesOpen, setChangesOpen] = useState(false);
  // Which tile is mid-request — so one pending decision doesn't freeze all eight.
  const [decidingType, setDecidingType] = useState<OnboardingDocType | null>(null);

  /**
   * Per-document review is only available when the backend actually returned
   * `documents`. The backend half ships on its own branch, so an environment
   * running an older build simply omits the key — fall back to the flat URL
   * fields so the reviewer still sees every photo, read-only, instead of a
   * blank page. Firing a decision against that build would 500.
   */
  const perDocReviewAvailable = Array.isArray(app?.documents);
  const documents: OnboardingDocument[] = useMemo(() => {
    if (!app) return [];
    return app.documents ?? documentsFromFlatFields(app);
  }, [app]);

  const byType = useMemo(() => {
    const map = new Map<OnboardingDocType, OnboardingDocument>();
    for (const doc of documents) map.set(doc.docType, doc);
    return map;
  }, [documents]);

  const counts = useMemo(() => {
    const out: Record<OnboardingDocStatus, number> = { approved: 0, rejected: 0, pending: 0 };
    for (const doc of documents) out[doc.status] += 1;
    return out;
  }, [documents]);

  // `attempt > 1` is the ONLY signal that a document was replaced since the last
  // pass. Surfacing the count up here means a reviewer opening a re-submitted
  // application knows what changed without re-checking all eight tiles.
  const reuploadedCount = documents.filter((d) => d.attempt > 1).length;

  const rejectedDocLabels = documents
    .filter((d) => d.status === "rejected")
    .map((d) => tDocs(d.docType));

  // A terminal decision closes the round trip. `changes_requested` does NOT —
  // the application is still live and the tiles stay actionable.
  const isDecided = app?.status === "approved" || app?.status === "rejected";
  const canReview = perDocReviewAvailable && !isDecided;
  const allApproved = documents.length > 0 && counts.approved === documents.length;

  function handleDecide(
    docType: OnboardingDocType,
    decision: Exclude<OnboardingDocStatus, "pending">,
    reason?: string
  ) {
    setDecidingType(docType);
    decideDocument.mutate(
      { id, docType, decision, reason },
      {
        onSuccess: () => {
          toast.success(
            decision === "approved"
              ? tReview("approvedToast", { document: tDocs(docType) })
              : tReview("rejectedToast", { document: tDocs(docType) })
          );
        },
        onError: (err: unknown) => {
          // Surface the server's reason. 500 documents_unavailable means the
          // review table isn't deployed yet; a generic toast would read as
          // "approve is broken" instead of "this build can't do that".
          const message = (err as { response?: { data?: { message?: string } } })?.response?.data
            ?.message;
          toast.error(tReview("decisionError"), message ? { description: message } : undefined);
        },
        onSettled: () => setDecidingType(null),
      }
    );
  }

  const breadcrumbItems = [
    { title: t("breadcrumb.dashboard"), link: `/${locale}/admin` },
    { title: t("breadcrumb.allRiders"), link: `/${locale}/admin/riders` },
    { title: t("breadcrumb.onboarding"), link: `/${locale}/admin/riders/onboarding` },
    { title: t("breadcrumb.detail"), link: `/${locale}/admin/riders/onboarding/${id}` },
  ];

  function renderTile(docType: OnboardingDocType) {
    const doc = byType.get(docType);
    if (!doc) return null; // the applicant never uploaded this slot
    return (
      <OnboardingDocumentTile
        key={docType}
        document={doc}
        label={tDocs(docType)}
        readOnly={!canReview}
        isPending={decidingType === docType}
        onDecide={(decision, reason) => handleDecide(docType, decision, reason)}
      />
    );
  }

  return (
    <div className="space-y-5">
      {/* Breadcrumb + back */}
      <div className="flex items-center gap-3">
        <Button
          variant="ghost"
          size="icon"
          onClick={() => router.back()}
          className="h-8 w-8 shrink-0"
          aria-label={tCommon("back")}
        >
          <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
        </Button>
        <Breadcrumbs items={breadcrumbItems} />
      </div>

      {isLoading && (
        <div className="flex items-center justify-center py-20 text-muted-foreground">
          {tCommon("loading")}
        </div>
      )}

      {isError && (
        <div className="flex items-center justify-center py-20 text-destructive">
          {tCommon("error")}
        </div>
      )}

      {app && (
        <>
          {/* Header / applicant profile */}
          <div className="bg-card rounded-[var(--radius)] border border-border p-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-start gap-4">
                <div className="w-14 h-14 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                  <UserCircle2 className="h-7 w-7 text-primary" />
                </div>
                <div className="min-w-0">
                  <h1 className="text-xl font-bold text-foreground">
                    {app.fullName ?? tDetail("noName")}
                  </h1>
                  <p className="text-sm text-muted-foreground mt-0.5">{app.phone}</p>
                  {app.cnic && (
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {tDetail("cnic", { value: app.cnic })}
                    </p>
                  )}
                  <div className="flex items-center gap-2 mt-2 flex-wrap">
                    <Badge
                      className={cn(
                        "text-[10px] px-2 py-0.5 rounded-full border font-medium",
                        statusColor(app.status)
                      )}
                    >
                      {t(`status.${app.status}`)}
                    </Badge>
                    <span className="text-xs text-muted-foreground">
                      {tDetail("createdAt", {
                        date: formatTenantDateTime(app.createdAt),
                      })}
                    </span>
                  </div>
                  {app.reviewedAt && (
                    <p className="text-xs text-muted-foreground mt-1">
                      {tDetail("reviewedAt", {
                        date: formatTenantDateTime(app.reviewedAt),
                      })}
                    </p>
                  )}
                  {app.createdRiderId && (
                    <button
                      type="button"
                      onClick={() => router.push(`/${locale}/admin/riders/${app.createdRiderId}`)}
                      className="mt-2 inline-flex items-center gap-1.5 text-xs text-primary hover:underline"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {tDetail("createdRider")}
                    </button>
                  )}
                </div>
              </div>

              {!isDecided && (
                <div className="flex items-center gap-2 flex-wrap">
                  {/* Request changes is the PRIMARY corrective action — the whole
                      point of item 8. Terminal Reject is demoted beside it. */}
                  {canReview && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={counts.rejected === 0}
                      onClick={() => setChangesOpen(true)}
                      title={counts.rejected === 0 ? tReview("flagFirst") : undefined}
                      className="h-9 rounded-[var(--radius-pill)] text-xs px-4 border-primary/40 text-primary hover:bg-primary/10"
                    >
                      {t("requestChanges.trigger")}
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setRejectOpen(true)}
                    className="h-9 rounded-[var(--radius-pill)] text-xs px-4 border-destructive/40 text-destructive hover:bg-destructive/10"
                  >
                    {t("reject.trigger")}
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => setApproveOpen(true)}
                    className="h-9 rounded-[var(--radius-pill)] text-xs px-4 bg-primary text-primary-foreground hover:bg-primary/90"
                  >
                    {t("approve.trigger")}
                  </Button>
                </div>
              )}
            </div>

            {/* The terminal rejection reason, if one was recorded. */}
            {app.status === "rejected" && app.rejectedReason && (
              <p className="mt-4 rounded-[var(--radius)] border-s-2 border-destructive/40 bg-destructive/5 px-3 py-2 text-xs leading-snug text-destructive">
                {app.rejectedReason}
              </p>
            )}
          </div>

          {/* Documents — the per-document review grid */}
          <Card className="gap-0 py-0">
            <CardHeader className="px-5 py-4 border-b border-border">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="text-sm font-semibold">
                  {tDetail("sections.documents")}
                </CardTitle>
                {documents.length > 0 && (
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <Badge className="rounded-full border border-[#00AA2F]/20 bg-[#00AA2F]/10 px-2 py-0.5 text-[10px] font-medium text-[#00AA2F]">
                      {tReview("countApproved", { count: counts.approved })}
                    </Badge>
                    <Badge className="rounded-full border border-destructive/20 bg-destructive/10 px-2 py-0.5 text-[10px] font-medium text-destructive">
                      {tReview("countRejected", { count: counts.rejected })}
                    </Badge>
                    <Badge className="rounded-full border border-warning/20 bg-warning/10 px-2 py-0.5 text-[10px] font-medium text-warning">
                      {tReview("countPending", { count: counts.pending })}
                    </Badge>
                  </div>
                )}
              </div>
            </CardHeader>
            <CardContent className="p-5 space-y-5">
              {/* What changed since the last pass. Without this the reviewer has
                  to re-open all eight tiles to find the one that was replaced. */}
              {reuploadedCount > 0 && (
                <p className="flex items-start gap-2 rounded-[var(--radius)] border border-primary/30 bg-primary/5 p-3 text-xs leading-snug text-primary">
                  <RefreshCw className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  {tReview("changedSinceLastReview", { count: reuploadedCount })}
                </p>
              )}

              {/* An older backend has no review table. Say so, rather than
                  rendering dead Approve buttons that would 500. */}
              {!perDocReviewAvailable && documents.length > 0 && (
                <p className="flex items-start gap-2 rounded-[var(--radius)] border border-border bg-muted/30 p-3 text-xs leading-snug text-muted-foreground">
                  <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  {tReview("unavailable")}
                </p>
              )}

              {documents.length === 0 ? (
                <p className="py-4 text-center text-sm text-muted-foreground">
                  {tDetail("photos.none")}
                </p>
              ) : (
                <>
                  <div>
                    <p className="mb-2 text-xs font-semibold text-foreground">
                      {tReview("applicantDocuments")}
                    </p>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                      {APPLICANT_DOC_TYPES.map(renderTile)}
                    </div>
                  </div>

                  {[1, 2].map((position) => {
                    const front = `guarantor${position}CnicFront` as OnboardingDocType;
                    const back = `guarantor${position}CnicBack` as OnboardingDocType;
                    if (!byType.has(front) && !byType.has(back)) return null;
                    return (
                      <div key={position}>
                        <Separator className="mb-4" />
                        <p className="mb-2 text-xs font-semibold text-foreground">
                          {tDetail("guarantor.title", { number: position })}
                        </p>
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                          {renderTile(front)}
                          {renderTile(back)}
                        </div>
                      </div>
                    );
                  })}
                </>
              )}

              {canReview && allApproved && (
                <p className="flex items-start gap-2 rounded-[var(--radius)] border border-[#00AA2F]/30 bg-[#00AA2F]/5 p-3 text-xs leading-snug text-[#00AA2F]">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  {tReview("allApproved")}
                </p>
              )}
            </CardContent>
          </Card>

          {/* Guarantor identity details */}
          <div className="space-y-3">
            <h2 className="text-sm font-semibold text-foreground">
              {tDetail("sections.guarantors")}
            </h2>
            {app.guarantors.length === 0 ? (
              <p className="text-sm text-muted-foreground bg-card rounded-[var(--radius)] border border-border p-5">
                {tDetail("guarantor.empty")}
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                {app.guarantors.map((g, i) => (
                  <GuarantorCard key={`${g.position}-${i}`} guarantor={g} index={i} />
                ))}
              </div>
            )}
          </div>

          {/* Dialogs */}
          <OnboardingApproveDialog
            onboardingId={app.id}
            open={approveOpen}
            onOpenChange={setApproveOpen}
            onApproved={() => router.push(`/${locale}/admin/riders/onboarding`)}
          />
          <OnboardingRejectDialog
            onboardingId={app.id}
            open={rejectOpen}
            onOpenChange={setRejectOpen}
            onRejected={() => router.push(`/${locale}/admin/riders/onboarding`)}
          />
          <OnboardingRequestChangesDialog
            onboardingId={app.id}
            rejectedDocLabels={rejectedDocLabels}
            open={changesOpen}
            onOpenChange={setChangesOpen}
          />
        </>
      )}
    </div>
  );
}
