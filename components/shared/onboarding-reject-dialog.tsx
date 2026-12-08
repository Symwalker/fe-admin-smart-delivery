"use client";

// components/shared/onboarding-reject-dialog.tsx
// Phase-5 #9 — Admin dialog to reject a rider onboarding application.
// Contract: POST /api/v1/admin/onboarding/:id/reject { reason }  (reason required).

import { useEffect } from "react";
import { useForm, type FieldErrors } from "react-hook-form";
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
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button/button";
import { firstErrorMessage } from "@/lib/forms/first-error-message";
import { useRejectOnboarding } from "@/hooks/use-onboarding";
import { rejectSchema, type RejectFormValues } from "@/validations/onboardingValidation";

interface Props {
  onboardingId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRejected?: () => void;
}

export function OnboardingRejectDialog({ onboardingId, open, onOpenChange, onRejected }: Props) {
  const t = useTranslations("admin.onboarding.reject");

  const form = useForm<RejectFormValues>({
    resolver: zodResolver(rejectSchema),
    mode: "onChange",
    defaultValues: { reason: "" },
  });

  useEffect(() => {
    if (open) form.reset({ reason: "" });
  }, [open, form]);

  const { mutate, isPending } = useRejectOnboarding();

  function onSubmit(values: RejectFormValues) {
    mutate(
      { id: onboardingId, reason: values.reason },
      {
        onSuccess: () => {
          toast.success(t("successToast"));
          onOpenChange(false);
          onRejected?.();
        },
        onError: () => {
          toast.error(t("error"));
        },
      }
    );
  }

  /// handleSubmit swallows an invalid form when no onInvalid is given —
  /// no request, no toast, no highlight. Scan depth-first so a nested
  /// failure is named rather than silently dropped.
  function onInvalid(errors: FieldErrors<RejectFormValues>) {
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
              name="reason"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-xs font-medium">{t("reasonLabel")}</FormLabel>
                  <FormControl>
                    <Textarea
                      placeholder={t("reasonPlaceholder")}
                      maxLength={1000}
                      rows={3}
                      className="resize-none text-sm bg-background"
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
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90 rounded-[var(--radius-pill)]"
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
