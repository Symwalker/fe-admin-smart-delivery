"use client";

// components/shared/onboarding-approve-dialog.tsx
// Phase-5 #9 — Admin dialog to approve a rider onboarding application.
// Contract: POST /api/v1/admin/onboarding/:id/approve { password, category?, zoneIds, email }
// password + email + zoneIds (min 1) are required; category is optional.

import { useEffect } from "react";
import { useForm, Controller, type FieldErrors } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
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
import { PasswordInput } from "@/components/ui/password-input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button/button";
import { firstErrorMessage } from "@/lib/forms/first-error-message";
import { useApproveOnboarding } from "@/hooks/use-onboarding";
import { ZoneMultiSelect } from "@/components/shared/zone-multi-select";
import {
  approveOnboardingSchema,
  type ApproveOnboardingFormValues,
} from "@/validations/onboardingValidation";

interface Props {
  onboardingId: string;
  /** Pre-fills the rider login email from the applicant's phone-derived default, if any. */
  defaultEmail?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onApproved?: () => void;
}

export function OnboardingApproveDialog({
  onboardingId,
  defaultEmail,
  open,
  onOpenChange,
  onApproved,
}: Props) {
  const t = useTranslations("admin.onboarding.approve");

  const form = useForm<ApproveOnboardingFormValues>({
    resolver: zodResolver(approveOnboardingSchema),
    mode: "onChange",
    defaultValues: { password: "", email: defaultEmail ?? "", category: "", zoneIds: [] },
  });

  useEffect(() => {
    if (open) {
      form.reset({ password: "", email: defaultEmail ?? "", category: "", zoneIds: [] });
    }
  }, [open, defaultEmail, form]);

  const { mutate, isPending } = useApproveOnboarding();

  function onSubmit(values: ApproveOnboardingFormValues) {
    mutate(
      {
        id: onboardingId,
        password: values.password,
        email: values.email,
        category: values.category?.trim() ? values.category.trim() : undefined,
        zoneIds: values.zoneIds,
      },
      {
        onSuccess: (data) => {
          toast.success(t("successToast", { code: data.riderCode }));
          onOpenChange(false);
          onApproved?.();
        },
        onError: (err: unknown) => {
          // Surface the server's reason (e.g. a zone retired since the dialog
          // loaded → invalid_zone) instead of a bare "failed".
          const msg = (err as { response?: { data?: { message?: string } } })?.response?.data
            ?.message;
          toast.error(t("error"), msg ? { description: msg } : undefined);
        },
      }
    );
  }

  /// handleSubmit swallows an invalid form when no onInvalid is given —
  /// no request, no toast, no highlight. Scan depth-first so a nested
  /// failure is named rather than silently dropped.
  function onInvalid(errors: FieldErrors<ApproveOnboardingFormValues>) {
    toast.error(t("error"), {
      description: firstErrorMessage(errors) ?? t("error"),
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{t("description")}</DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit, onInvalid)} className="space-y-4 py-1">
            <FormField
              control={form.control}
              name="email"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-xs font-medium">{t("emailLabel")}</FormLabel>
                  <FormControl>
                    <Input
                      type="email"
                      autoComplete="off"
                      placeholder={t("emailPlaceholder")}
                      className="bg-background"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage className="text-xs" />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="password"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-xs font-medium">{t("passwordLabel")}</FormLabel>
                  <FormControl>
                    <PasswordInput
                      autoComplete="current-password"
                      placeholder={t("passwordPlaceholder")}
                      className="bg-background"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage className="text-xs" />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="category"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-xs font-medium">{t("categoryLabel")}</FormLabel>
                  <FormControl>
                    {/* Constrained to the rider category ENUM — a free-text field
                        let operators type invalid values (e.g. "silver") that the
                        DB rejected, failing the approve. Empty = backend default. */}
                    <select
                      className="bg-background flex h-9 w-full rounded-md border border-input px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                      {...field}
                    >
                      <option value="">Default (Prepaid)</option>
                      <option value="prepaid">Prepaid</option>
                      <option value="salaried">Salaried</option>
                      <option value="hybrid">Hybrid</option>
                    </select>
                  </FormControl>
                  <FormMessage className="text-xs" />
                </FormItem>
              )}
            />

            {/* Zone assignment — COMPULSORY (a zone-less rider is invisible to
                the live map's zone filter and to zone dispatch). */}
            <div className="space-y-2">
              <Label className="text-xs font-medium">{t("zonesLabel")}</Label>
              <Controller
                control={form.control}
                name="zoneIds"
                render={({ field, fieldState }) => (
                  <>
                    <ZoneMultiSelect
                      value={field.value}
                      onChange={field.onChange}
                      emptyText={t("zonesEmpty")}
                      invalid={!!fieldState.error}
                    />
                    {fieldState.error?.message && (
                      <p className="text-xs text-destructive">{fieldState.error.message}</p>
                    )}
                  </>
                )}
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
                type="submit"
                disabled={isPending || !form.formState.isValid}
                className="bg-primary text-primary-foreground hover:bg-primary/90 rounded-[var(--radius-pill)]"
              >
                {isPending && <Loader2 className="h-4 w-4 me-1.5 animate-spin" />}
                {isPending ? t("submitting") : t("submit")}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
