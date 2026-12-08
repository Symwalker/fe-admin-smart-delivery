"use client";

// components/shared/raise-conflict-dialog.tsx
// Vendor/Rider dialog to raise a dispute ticket on an order (Feature #8).
// Posts to POST /api/v1/conflict { orderId, category, description }.

import { useEffect } from "react";
import { useForm, type FieldErrors } from "react-hook-form";
import { firstErrorMessage } from "@/lib/forms/first-error-message";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { AlertCircle } from "lucide-react";
import { z } from "zod";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button/button";
import { useCreateConflict, type ConflictCategory } from "@/hooks/use-conflicts";

const createConflictSchema = z.object({
  category: z.enum(
    [
      "payment",
      "damaged_item",
      "wrong_item",
      "customer_refused",
      "address_issue",
      "rider_behavior",
      "vendor_behavior",
      "other",
    ],
    { message: "Please select a category" }
  ),
  description: z
    .string()
    .trim()
    .min(3, { message: "Description must be at least 3 characters." })
    .max(2000, { message: "Description must be 2000 characters or fewer." }),
});

export type CreateConflictValues = z.infer<typeof createConflictSchema>;

interface RaiseConflictDialogProps {
  orderId: string;
  orderNumber: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmitted?: () => void;
}

export function RaiseConflictDialog({
  orderId,
  orderNumber,
  open,
  onOpenChange,
  onSubmitted,
}: RaiseConflictDialogProps) {
  const t = useTranslations("vendor.orderDetail.raiseDispute");

  const form = useForm<CreateConflictValues>({
    resolver: zodResolver(createConflictSchema),
    mode: "onChange",
    defaultValues: {
      category: undefined,
      description: "",
    },
  });

  useEffect(() => {
    if (open) {
      form.reset({
        category: undefined,
        description: "",
      });
    }
  }, [open, form]);

  const { mutate, isPending } = useCreateConflict();

  function onSubmit(values: CreateConflictValues) {
    mutate(
      {
        orderId,
        category: values.category as ConflictCategory,
        description: values.description,
      },
      {
        onSuccess: () => {
          toast.success(t("success"));
          onOpenChange(false);
          form.reset();
          onSubmitted?.();
        },
        onError: (err) => {
          const msg = err instanceof Error ? err.message : t("error");
          toast.error(msg);
        },
      }
    );
  }

  function onInvalid(invalidErrors: FieldErrors<CreateConflictValues>) {
    toast.error(t("error"), {
      description: firstErrorMessage(invalidErrors),
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <AlertCircle className="h-5 w-5 text-amber-500 shrink-0" />
            {t("title")}
          </DialogTitle>
          <DialogDescription>{t("description", { orderNumber })}</DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit, onInvalid)} className="space-y-4 py-2">
            <FormField
              control={form.control}
              name="category"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                    {t("categoryLabel")}
                  </FormLabel>
                  <Select onValueChange={field.onChange} value={field.value}>
                    <FormControl>
                      <SelectTrigger className="text-sm">
                        <SelectValue placeholder={t("categoryPlaceholder")} />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      <SelectItem value="payment">{t("categories.payment")}</SelectItem>
                      <SelectItem value="damaged_item">{t("categories.damaged_item")}</SelectItem>
                      <SelectItem value="wrong_item">{t("categories.wrong_item")}</SelectItem>
                      <SelectItem value="customer_refused">
                        {t("categories.customer_refused")}
                      </SelectItem>
                      <SelectItem value="address_issue">{t("categories.address_issue")}</SelectItem>
                      <SelectItem value="rider_behavior">
                        {t("categories.rider_behavior")}
                      </SelectItem>
                      <SelectItem value="vendor_behavior">
                        {t("categories.vendor_behavior")}
                      </SelectItem>
                      <SelectItem value="other">{t("categories.other")}</SelectItem>
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="description"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                    {t("descriptionLabel")}
                  </FormLabel>
                  <FormControl>
                    <Textarea
                      placeholder={t("descriptionPlaceholder")}
                      maxLength={2000}
                      rows={4}
                      className="resize-none text-sm"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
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
                {isPending ? t("submitting") : t("submit")}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
