"use client";

// components/shared/reassign-order-dialog.tsx
// Admin dialog to reassign an active order back to the unassigned pool
// (Feature #2 — order lifecycle). Reason is optional per the cross-stack contract:
//   PATCH /api/v1/order/:id/reassign { reason? }
// On success the order returns to pending_assignment and the detail page flips
// back to the nearby-riders (unassigned) view.

import { useEffect } from "react";
import { useForm, type FieldErrors } from "react-hook-form";
import { firstErrorMessage } from "@/lib/forms/first-error-message";
import { zodResolver } from "@hookform/resolvers/zod";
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
import { useReassignOrder } from "@/hooks/use-foodgo";
import { useAutoAssignSettings } from "@/hooks/use-auto-assign";
import { reassignReasonSchema, type ReassignReasonValues } from "@/validations/order";

interface ReassignOrderDialogProps {
  orderId: string;
  orderNumber: string;
  /** Current rider's display name, if any — shown for context. */
  riderName?: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onReassigned?: () => void;
}

export function ReassignOrderDialog({
  orderId,
  orderNumber,
  riderName,
  open,
  onOpenChange,
  onReassigned,
}: ReassignOrderDialogProps) {
  const t = useTranslations("admin.orderDetail.actions");
  const tAuto = useTranslations("admin.autoAssign");

  // The sweep keys off orders.createdAt, NOT "time re-entered the pool", so an
  // order returned to the pool while auto-assign is on is re-grabbed on one of
  // the next ticks — plausibly by the same nearest rider. That is inherent to
  // the single-timer design, so it is disclosed here rather than hidden.
  // The hook is operator-gated internally, so `data` stays undefined for a
  // vendor and the advisory simply never renders (no extra request either).
  const { data: autoAssign } = useAutoAssignSettings();
  const autoAssignSeconds = autoAssign
    ? autoAssign.waitSeconds + Math.round(autoAssign.sweepEveryMs / 1000)
    : 0;

  const form = useForm<ReassignReasonValues>({
    resolver: zodResolver(reassignReasonSchema),
    mode: "onChange",
    defaultValues: { reason: "" },
  });

  useEffect(() => {
    if (open) form.reset({ reason: "" });
  }, [open, form]);

  const { mutate, isPending } = useReassignOrder();

  function onSubmit(values: ReassignReasonValues) {
    const reason = values.reason?.trim() || undefined;
    mutate(
      { orderId, reason },
      {
        onSuccess: () => {
          toast.success(t("reassignSuccess", { orderNumber }));
          onOpenChange(false);
          form.reset({ reason: "" });
          onReassigned?.();
        },
        onError: (err) => {
          const msg = err instanceof Error ? err.message : t("reassignError");
          toast.error(msg);
        },
      }
    );
  }

  // Same latent class as the vendor-create bug: without onInvalid, handleSubmit
  // swallows an invalid form — no request, no toast, a submit that "does nothing".
  function onInvalid(invalidErrors: FieldErrors<ReassignReasonValues>) {
    toast.error(t("reassignError"), { description: firstErrorMessage(invalidErrors) });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t("confirmReassign")}</DialogTitle>
          <DialogDescription>
            {riderName
              ? t("reassignDescriptionRider", { orderNumber, rider: riderName })
              : t("reassignDescription", { orderNumber })}
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit, onInvalid)} className="space-y-4 py-2">
            <FormField
              control={form.control}
              name="reason"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                    {t("reasonOptionalLabel")}
                  </FormLabel>
                  <FormControl>
                    <Textarea
                      placeholder={t("reassignReasonPlaceholder")}
                      maxLength={1000}
                      rows={3}
                      className="resize-none text-sm"
                      {...field}
                      value={field.value ?? ""}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <p className="text-xs text-muted-foreground bg-muted/30 rounded-[var(--radius)] border border-border p-3">
              {t("reassignHelperText")}
            </p>

            {autoAssign?.enabled && (
              <p className="text-xs text-warning bg-warning/5 rounded-[var(--radius)] border border-warning/20 p-3">
                {tAuto("reassignWarning", { seconds: autoAssignSeconds })}
              </p>
            )}

            <DialogFooter className="gap-2 sm:gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={isPending}
                className="rounded-[var(--radius-pill)]"
              >
                {t("cancelDismiss")}
              </Button>
              <Button
                type="submit"
                disabled={isPending}
                className="bg-primary text-primary-foreground hover:bg-primary/90 rounded-[var(--radius-pill)]"
              >
                {isPending ? t("reassigning") : t("confirmReassign")}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
