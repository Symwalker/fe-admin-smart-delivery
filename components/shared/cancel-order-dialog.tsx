"use client";

// components/shared/cancel-order-dialog.tsx
// Admin dialog to cancel an order (Feature #2 — order lifecycle).
// Reason is required (min 3 chars) per the cross-stack contract:
//   PATCH /api/v1/order/:id/cancel { reason }
// Validation is driven by cancelReasonSchema (validations/order.ts).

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
import { useCancelOrder } from "@/hooks/use-foodgo";
import { cancelReasonSchema, type CancelReasonValues } from "@/validations/order";

interface CancelOrderDialogProps {
  orderId: string;
  orderNumber: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCancelled?: () => void;
}

export function CancelOrderDialog({
  orderId,
  orderNumber,
  open,
  onOpenChange,
  onCancelled,
}: CancelOrderDialogProps) {
  const t = useTranslations("admin.orderDetail.actions");

  const form = useForm<CancelReasonValues>({
    resolver: zodResolver(cancelReasonSchema),
    mode: "onChange",
    defaultValues: { reason: "" },
  });

  // Reset the field whenever the dialog re-opens for a fresh cancellation.
  useEffect(() => {
    if (open) form.reset({ reason: "" });
  }, [open, form]);

  const { mutate, isPending } = useCancelOrder();

  function onSubmit(values: CancelReasonValues) {
    mutate(
      { orderId, reason: values.reason },
      {
        onSuccess: () => {
          toast.success(t("cancelSuccess", { orderNumber }));
          onOpenChange(false);
          form.reset({ reason: "" });
          onCancelled?.();
        },
        onError: (err) => {
          const msg = err instanceof Error ? err.message : t("cancelError");
          toast.error(msg);
        },
      }
    );
  }

  // Same latent class as the vendor-create bug: without onInvalid, handleSubmit
  // swallows an invalid form — no request, no toast, a submit that "does nothing".
  function onInvalid(invalidErrors: FieldErrors<CancelReasonValues>) {
    toast.error(t("cancelError"), { description: firstErrorMessage(invalidErrors) });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t("confirmCancel")}</DialogTitle>
          <DialogDescription>{t("cancelDescription", { orderNumber })}</DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit, onInvalid)} className="space-y-4 py-2">
            <FormField
              control={form.control}
              name="reason"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                    {t("reasonLabel")}
                  </FormLabel>
                  <FormControl>
                    <Textarea
                      placeholder={t("cancelReasonPlaceholder")}
                      maxLength={1000}
                      rows={3}
                      className="resize-none text-sm"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <p className="text-xs text-muted-foreground bg-destructive/5 rounded-[var(--radius)] border border-destructive/20 p-3">
              {t("cancelHelperText")}
            </p>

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
                disabled={isPending || !form.formState.isValid}
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90 rounded-[var(--radius-pill)]"
              >
                {isPending ? t("cancelling") : t("confirmCancel")}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
