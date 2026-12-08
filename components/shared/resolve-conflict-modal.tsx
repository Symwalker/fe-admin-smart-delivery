"use client";

// components/shared/resolve-conflict-modal.tsx
// Modal for admin to record the outcome of a conflicted order (SETTLEMENT.md §6.2).
// Three options: Vendor Paid / Admin Paid / Rider Paid + optional reason.
// No money moves — this records outcome only.

import { useState } from "react";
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
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button/button";
import { useResolveConflict } from "@/hooks/use-foodgo";
import type { ConflictResolveFormValues } from "@/validations/settlement";

type Resolution = ConflictResolveFormValues["resolution"];

interface ResolveConflictModalProps {
  orderId: string;
  orderNumber: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onResolved?: () => void;
}

export function ResolveConflictModal({
  orderId,
  orderNumber,
  open,
  onOpenChange,
  onResolved,
}: ResolveConflictModalProps) {
  const t = useTranslations("admin.conflicted.resolve");
  const [resolution, setResolution] = useState<Resolution | "">("");
  const [reason, setReason] = useState("");

  const { mutate, isPending } = useResolveConflict();

  function handleSubmit() {
    if (!resolution) return;

    mutate(
      { orderId, resolution: resolution as Resolution, reason: reason.trim() || undefined },
      {
        onSuccess: () => {
          toast.success(t("success", { orderNumber }));
          onOpenChange(false);
          setResolution("");
          setReason("");
          onResolved?.();
        },
        onError: (err) => {
          const msg = err instanceof Error ? err.message : t("error");
          toast.error(msg);
        },
      }
    );
  }

  function handleCancel() {
    setResolution("");
    setReason("");
    onOpenChange(false);
  }

  const options: { value: Resolution; labelKey: string; descKey: string }[] = [
    { value: "vendor_paid", labelKey: "optionVendorPaid", descKey: "descVendorPaid" },
    { value: "admin_paid", labelKey: "optionAdminPaid", descKey: "descAdminPaid" },
    { value: "rider_paid", labelKey: "optionRiderPaid", descKey: "descRiderPaid" },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{t("description", { orderNumber })}</DialogDescription>
        </DialogHeader>

        {/* Resolution options */}
        <div className="space-y-4 py-2">
          <RadioGroup
            value={resolution}
            onValueChange={(v) => setResolution(v as Resolution)}
            className="space-y-3"
          >
            {options.map(({ value, labelKey, descKey }) => (
              <div
                key={value}
                className={`flex items-start gap-3 rounded-[var(--radius)] border p-3 cursor-pointer transition-colors ${
                  resolution === value
                    ? "border-primary bg-primary/5"
                    : "border-border hover:bg-muted/30"
                }`}
                onClick={() => setResolution(value)}
              >
                <RadioGroupItem value={value} id={value} className="mt-0.5 shrink-0" />
                <div className="flex-1 min-w-0">
                  <Label htmlFor={value} className="text-sm font-semibold cursor-pointer">
                    {t(labelKey)}
                  </Label>
                  <p className="text-xs text-muted-foreground mt-0.5">{t(descKey)}</p>
                </div>
              </div>
            ))}
          </RadioGroup>

          {/* Optional reason */}
          <div className="space-y-1.5">
            <Label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
              {t("reasonLabel")}
            </Label>
            <Textarea
              placeholder={t("reasonPlaceholder")}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={500}
              rows={3}
              className="resize-none text-sm"
            />
            <p className="text-[10px] text-muted-foreground text-end">{reason.length}/500</p>
          </div>

          {/* Helper note */}
          <p className="text-xs text-muted-foreground bg-muted/30 rounded-[var(--radius)] border border-border p-3">
            {t("helperText")}
          </p>
        </div>

        <DialogFooter className="gap-2 sm:gap-2">
          <Button
            variant="outline"
            onClick={handleCancel}
            disabled={isPending}
            className="rounded-[var(--radius-pill)]"
          >
            {t("cancel")}
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={!resolution || isPending}
            className="bg-primary text-primary-foreground hover:bg-primary/90 rounded-[var(--radius-pill)]"
          >
            {isPending ? t("submitting") : t("submit")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
