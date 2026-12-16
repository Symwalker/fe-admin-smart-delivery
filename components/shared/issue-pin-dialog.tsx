"use client";

// components/shared/issue-pin-dialog.tsx
// Phase-5 #9 (D3) — Admin dialog to issue a one-time rider onboarding PIN.
// Contract: POST /api/v1/admin/onboarding/issue-pin { phone }
//   → { onboardingId, phone, pin, pinExpiresAt }   (PIN shown ONCE).
// The revealed PIN lives only in local state — never cached in React Query.

import { useEffect, useState } from "react";
import { useForm, type FieldErrors } from "react-hook-form";
import { firstErrorMessage } from "@/lib/forms/first-error-message";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Copy, Loader2, KeyRound } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button/button";
import { useIssuePin, type IssuePinResult } from "@/hooks/use-onboarding";
import { issuePinSchema, type IssuePinFormValues } from "@/validations/onboardingValidation";
import { formatTenantDateTime } from "@/lib/dates/tenant-time";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function IssuePinDialog({ open, onOpenChange }: Props) {
  const t = useTranslations("admin.riders.issuePin");

  // The issued PIN is kept in local state ONLY and shown once.
  const [result, setResult] = useState<IssuePinResult | null>(null);

  const form = useForm<IssuePinFormValues>({
    resolver: zodResolver(issuePinSchema),
    mode: "onChange",
    defaultValues: { phone: "" },
  });

  // Reset both the form and any previously-revealed PIN whenever the dialog opens.
  useEffect(() => {
    if (open) {
      form.reset({ phone: "" });
      setResult(null);
    }
  }, [open, form]);

  const { mutate, isPending } = useIssuePin();

  function onSubmit(values: IssuePinFormValues) {
    mutate(
      { phone: values.phone },
      {
        onSuccess: (data) => {
          setResult(data);
        },
        onError: (err: unknown) => {
          // Surface the server's specific reason (e.g. "A rider already exists
          // with this phone" / "An active onboarding application already exists")
          // instead of a generic toast — otherwise a 409 looked like "generate
          // PIN is broken" when the phone was simply already a rider / mid-application.
          const message =
            typeof err === "object" && err !== null
              ? (err as { response?: { data?: { message?: string } } }).response?.data?.message
              : undefined;
          toast.error(message && message.trim() ? message : t("error"));
        },
      }
    );
  }

  // Same latent class as the vendor-create bug: without onInvalid, handleSubmit
  // swallows an invalid form — no request, no toast, a submit that "does nothing".
  function onInvalid(invalidErrors: FieldErrors<IssuePinFormValues>) {
    toast.error(t("error"), { description: firstErrorMessage(invalidErrors) });
  }

  function handleCopy() {
    if (!result) return;
    void navigator.clipboard.writeText(result.pin);
    toast.success(t("copied"));
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{result ? t("successTitle") : t("title")}</DialogTitle>
          <DialogDescription>{result ? t("successHint") : t("description")}</DialogDescription>
        </DialogHeader>

        {result ? (
          // ── Revealed PIN view (shown once) ──────────────────────────────────
          <div className="space-y-4 py-1">
            <div className="rounded-[var(--radius)] border border-primary/30 bg-primary/5 p-4">
              <p className="text-[10px] uppercase tracking-wide text-muted-foreground font-medium mb-1">
                {t("pinLabel")}
              </p>
              <div className="flex items-center justify-between gap-3">
                <span className="text-2xl font-bold tracking-[0.3em] tabular-nums text-foreground">
                  {result.pin}
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleCopy}
                  className="rounded-[var(--radius-pill)] text-xs gap-1.5"
                >
                  <Copy className="h-3.5 w-3.5" />
                  {t("copy")}
                </Button>
              </div>
              <p className="text-xs text-muted-foreground mt-2">
                {t("expiresAt", { time: formatTenantDateTime(result.pinExpiresAt) })}
              </p>
            </div>

            <DialogFooter>
              <Button
                type="button"
                onClick={() => onOpenChange(false)}
                className="bg-primary text-primary-foreground hover:bg-primary/90 rounded-[var(--radius-pill)]"
              >
                {t("close")}
              </Button>
            </DialogFooter>
          </div>
        ) : (
          // ── Phone entry form ────────────────────────────────────────────────
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit, onInvalid)} className="space-y-4 py-1">
              <FormField
                control={form.control}
                name="phone"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-xs font-medium">{t("phoneLabel")}</FormLabel>
                    <FormControl>
                      <Input
                        type="tel"
                        inputMode="numeric"
                        maxLength={11}
                        autoComplete="off"
                        placeholder={t("phonePlaceholder")}
                        className="bg-background"
                        {...field}
                      />
                    </FormControl>
                    <FormMessage className="text-xs" />
                  </FormItem>
                )}
              />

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
                  type="submit"
                  disabled={isPending || !form.formState.isValid}
                  className="bg-primary text-primary-foreground hover:bg-primary/90 rounded-[var(--radius-pill)]"
                >
                  {isPending ? (
                    <Loader2 className="h-4 w-4 me-1.5 animate-spin" />
                  ) : (
                    <KeyRound className="h-4 w-4 me-1.5" />
                  )}
                  {isPending ? t("submitting") : t("submit")}
                </Button>
              </DialogFooter>
            </form>
          </Form>
        )}
      </DialogContent>
    </Dialog>
  );
}
