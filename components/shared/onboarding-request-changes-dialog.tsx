"use client";

// components/shared/onboarding-request-changes-dialog.tsx
// Item 8A — send an application BACK to the applicant for targeted re-uploads.
// Contract: POST /api/v1/admin/onboarding/:id/request-changes { note? }
//
// This is NOT a rejection. `rejected` is terminal and profile-wide; this sets
// status=changes_requested, keeps every approved document approved, and gives
// the applicant a fresh PIN so they can get back in — the onboarding token only
// lives 30 minutes, so days later there is nothing to resume with.
//
// The response carries the plaintext PIN ONCE, plus `pushSent`. Both are shown:
// push to a pre-login applicant is best-effort (they may never have registered
// a device token), so when it fails the admin has to relay the PIN by hand and
// needs to be told that, not left assuming the applicant was notified.

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Copy, Loader2, TriangleAlert } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button/button";
import {
  useRequestOnboardingChanges,
  type OnboardingDocType,
  type RequestChangesResult,
} from "@/hooks/use-onboarding";
import { formatTenantDateTime } from "@/lib/dates/tenant-time";

export function OnboardingRequestChangesDialog({
  onboardingId,
  rejectedDocLabels,
  open,
  onOpenChange,
}: {
  onboardingId: string;
  /** Human labels of the documents currently rejected — what the applicant will be asked to redo. */
  rejectedDocLabels: string[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations("admin.onboarding.requestChanges");
  const [note, setNote] = useState("");
  const [result, setResult] = useState<RequestChangesResult | null>(null);
  const { mutate, isPending } = useRequestOnboardingChanges();

  useEffect(() => {
    if (open) {
      setNote("");
      setResult(null);
    }
  }, [open]);

  function submit() {
    mutate(
      { id: onboardingId, note: note.trim() || undefined },
      {
        onSuccess: (data) => setResult(data),
        onError: (err: unknown) => {
          // 409 no_rejected_documents is the common one — the admin pressed this
          // without flagging anything. A generic toast would read as a broken
          // button; the server's message says exactly what is missing.
          const message = (err as { response?: { data?: { message?: string } } })?.response?.data
            ?.message;
          toast.error(message?.trim() ? message : t("error"));
        },
      }
    );
  }

  function copyPin() {
    if (!result?.pin) return;
    void navigator.clipboard.writeText(result.pin);
    toast.success(t("copied"));
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{result ? t("sentTitle") : t("title")}</DialogTitle>
          <DialogDescription>{result ? t("sentHint") : t("description")}</DialogDescription>
        </DialogHeader>

        {result ? (
          <div className="space-y-4 py-1">
            {result.pin && (
              <div className="rounded-[var(--radius)] border border-primary/30 bg-primary/5 p-4">
                <p className="mb-1 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                  {t("pinLabel")}
                </p>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-2xl font-bold tabular-nums tracking-[0.3em] text-foreground">
                    {result.pin}
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={copyPin}
                    className="gap-1.5 rounded-[var(--radius-pill)] text-xs"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    {t("copy")}
                  </Button>
                </div>
                {result.pinExpiresAt && (
                  <p className="mt-2 text-xs text-muted-foreground">
                    {t("expiresAt", { time: formatTenantDateTime(result.pinExpiresAt) })}
                  </p>
                )}
              </div>
            )}

            {/* Say it plainly when the push didn't land. Silence here means the
                admin assumes the applicant knows, and nobody follows up. */}
            {!result.pushSent && (
              <p className="flex items-start gap-2 rounded-[var(--radius)] border border-warning/30 bg-warning/5 p-3 text-xs leading-snug text-warning">
                <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                {t("pushFailed")}
              </p>
            )}

            <DialogFooter>
              <Button
                type="button"
                onClick={() => onOpenChange(false)}
                className="rounded-[var(--radius-pill)] bg-primary text-primary-foreground hover:bg-primary/90"
              >
                {t("close")}
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <div className="space-y-4 py-1">
            <div>
              <p className="mb-1.5 text-xs font-medium text-foreground">{t("willRedo")}</p>
              {rejectedDocLabels.length === 0 ? (
                <p className="text-xs text-muted-foreground">{t("noneFlagged")}</p>
              ) : (
                <ul className="space-y-1">
                  {rejectedDocLabels.map((label) => (
                    <li
                      key={label}
                      className="border-s-2 border-destructive/40 ps-2 text-xs text-foreground"
                    >
                      {label}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div>
              <p className="mb-1.5 text-xs font-medium text-foreground">{t("noteLabel")}</p>
              <Textarea
                rows={3}
                maxLength={1000}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={t("notePlaceholder")}
                className="resize-none bg-background text-sm"
              />
            </div>

            <DialogFooter className="gap-2 sm:gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={isPending}
                className="rounded-[var(--radius-pill)]"
              >
                {t("cancel")}
              </Button>
              <Button
                type="button"
                onClick={submit}
                disabled={isPending || rejectedDocLabels.length === 0}
                className="rounded-[var(--radius-pill)] bg-primary text-primary-foreground hover:bg-primary/90"
              >
                {isPending && <Loader2 className="me-1.5 h-4 w-4 animate-spin" />}
                {isPending ? t("submitting") : t("submit")}
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Re-exported for callers building the label list. */
export type { OnboardingDocType };
