"use client";

// components/settlement/reveal-pin-dialog.tsx
// Admin-only dialog to reveal a masked settlement PIN.
// The revealed PIN lives only in the caller's local state passed back via onRevealed().
// Never cached in React Query — every reveal is audited server-side.

import { useState } from "react";
import { useForm, type FieldErrors } from "react-hook-form";
import { firstErrorMessage } from "@/lib/forms/first-error-message";
import { zodResolver } from "@hookform/resolvers/zod";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useRevealSettlementPin } from "@/hooks/use-foodgo";
import { revealPinSchema, type RevealPinFormValues } from "@/validations/settlement";

// ─── Props ────────────────────────────────────────────────────────────────────

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pinEventId: string;
  /** Called with the revealed PIN string on success. */
  onRevealed: (pin: string) => void;
};

// ─── Component ────────────────────────────────────────────────────────────────

export function RevealPinDialog({ open, onOpenChange, pinEventId, onRevealed }: Props) {
  const t = useTranslations("admin.orderDetail.settlementPin");
  const [showPassword, setShowPassword] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const revealMutation = useRevealSettlementPin();

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<RevealPinFormValues>({
    resolver: zodResolver(revealPinSchema),
  });

  function handleOpenChange(value: boolean) {
    if (!value) {
      reset();
      setApiError(null);
      setShowPassword(false);
    }
    onOpenChange(value);
  }

  function onSubmit(values: RevealPinFormValues) {
    setApiError(null);
    revealMutation.mutate(
      { pinEventId, password: values.password },
      {
        onSuccess: (data) => {
          onRevealed(data.pin);
          handleOpenChange(false);
        },
        onError: (err: unknown) => {
          const status = (err as { response?: { status?: number; data?: { message?: string } } })
            ?.response?.status;
          if (status === 429) {
            setApiError("Too many attempts. Please wait 5 minutes before trying again.");
          } else if (status === 409) {
            setApiError("PIN is not maskable for this settlement type.");
          } else if (status === 400) {
            const msg = (err as { response?: { data?: { message?: string } } })?.response?.data
              ?.message;
            setApiError(msg ?? t("revealError"));
          } else {
            setApiError(t("revealError"));
          }
        },
      }
    );
  }

  // Same latent class as the vendor-create bug: without onInvalid, handleSubmit
  // swallows an invalid form. This dialog surfaces errors in the inline apiError
  // area, so route the blocker there rather than to a toast.
  function onInvalid(invalidErrors: FieldErrors<RevealPinFormValues>) {
    setApiError(firstErrorMessage(invalidErrors) ?? t("revealError"));
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="text-base font-semibold">{t("revealTitle")}</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit, onInvalid)} className="space-y-4 mt-2">
          <div className="space-y-1.5">
            <Label htmlFor="reveal-password" className="text-sm font-medium">
              {t("revealPasswordLabel")}
            </Label>
            <div className="relative">
              <Input
                id="reveal-password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                className="pe-10"
                {...register("password")}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute end-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {errors.password && (
              <p className="text-xs text-destructive">{errors.password.message}</p>
            )}
          </div>

          {/* API error */}
          {apiError && (
            <p className="text-xs text-destructive rounded-[var(--radius)] bg-destructive/10 border border-destructive/20 px-3 py-2">
              {apiError}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => handleOpenChange(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={revealMutation.isPending}
              className="bg-primary text-primary-foreground hover:bg-primary/90 rounded-[var(--radius-pill)]"
            >
              {revealMutation.isPending && <Loader2 className="h-4 w-4 me-1.5 animate-spin" />}
              {t("revealConfirm")}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
