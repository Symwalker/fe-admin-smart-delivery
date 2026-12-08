"use client";

// Add / edit a vendor shift (owner-only). Phase-6 #6.
// Edits name, start time (HH:MM), end time (HH:MM) and an active toggle. Times
// are converted to/from minutes-from-midnight (0–1439) for the backend. When
// end <= start the shift is overnight and a hint is shown. Validated with
// vendorShiftSchema (refines start !== end). RTL-safe; time inputs stay LTR.

import { useEffect, useState } from "react";
import type { Resolver } from "react-hook-form";
import { useForm, Controller, type FieldErrors } from "react-hook-form";
import { firstErrorMessage } from "@/lib/forms/first-error-message";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { AlertCircle, Moon } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button/button";
import { Switch } from "@/components/ui/switch";
import {
  useCreateVendorShift,
  useUpdateVendorShift,
  type VendorShift,
} from "@/hooks/use-vendor-team";
import { vendorShiftSchema } from "@/validations/vendorTeam";
import { minutesToHHMM, hhmmToMinutes, isOvernight } from "./shift-time";

// Controlled form shape — all fields present so input and output types match.
type ShiftFormValues = {
  name: string;
  startMinute: number;
  endMinute: number;
  isActive: boolean;
};

type ShiftDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editing?: VendorShift | null;
};

// Sensible defaults for a new shift: 09:00 → 17:00.
const DEFAULT_START = 9 * 60;
const DEFAULT_END = 17 * 60;

export function ShiftDialog({ open, onOpenChange, editing }: ShiftDialogProps) {
  const t = useTranslations("vendor.shifts");
  const isEdit = !!editing;

  const createMutation = useCreateVendorShift();
  const updateMutation = useUpdateVendorShift();

  const resolver = zodResolver(vendorShiftSchema) as unknown as Resolver<ShiftFormValues>;

  const {
    register,
    handleSubmit,
    control,
    reset,
    watch,
    formState: { errors },
  } = useForm<ShiftFormValues>({
    resolver,
    defaultValues: {
      name: "",
      startMinute: DEFAULT_START,
      endMinute: DEFAULT_END,
      isActive: true,
    },
  });

  useEffect(() => {
    if (!open) return;
    reset({
      name: editing?.name ?? "",
      startMinute: editing?.startMinute ?? DEFAULT_START,
      endMinute: editing?.endMinute ?? DEFAULT_END,
      isActive: editing?.isActive ?? true,
    });
  }, [open, editing, reset]);

  const startMinute = watch("startMinute");
  const endMinute = watch("endMinute");
  const overnight =
    typeof startMinute === "number" &&
    typeof endMinute === "number" &&
    startMinute !== endMinute &&
    isOvernight(startMinute, endMinute);

  function onSubmit(values: ShiftFormValues) {
    const payload = {
      name: values.name,
      startMinute: values.startMinute,
      endMinute: values.endMinute,
      isActive: values.isActive,
    };

    if (isEdit && editing) {
      updateMutation.mutate(
        { id: editing.id, ...payload },
        {
          onSuccess: () => {
            toast.success(t("updateSuccess"));
            onOpenChange(false);
          },
          onError: () => toast.error(t("saveError")),
        }
      );
      return;
    }

    createMutation.mutate(payload, {
      onSuccess: () => {
        toast.success(t("createSuccess"));
        onOpenChange(false);
      },
      onError: () => toast.error(t("saveError")),
    });
  }

  // Same latent class as the vendor-create bug: without onInvalid, handleSubmit
  // swallows an invalid form — no request, no toast, a submit that "does nothing".
  function onInvalid(invalidErrors: FieldErrors<ShiftFormValues>) {
    toast.error(t("saveError"), { description: firstErrorMessage(invalidErrors) });
  }

  const isPending = createMutation.isPending || updateMutation.isPending;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{isEdit ? t("editShift") : t("addShift")}</DialogTitle>
          <DialogDescription>{t("description")}</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit, onInvalid)} className="space-y-4">
          {/* Name */}
          <div className="space-y-1.5">
            <Label htmlFor="shift-name" className="text-sm font-medium">
              {t("fields.name")} <span className="text-destructive">*</span>
            </Label>
            <Input
              id="shift-name"
              placeholder={t("placeholders.name")}
              aria-invalid={!!errors.name}
              {...register("name")}
            />
            {errors.name && (
              <p className="flex items-center gap-1 text-xs text-destructive">
                <AlertCircle className="h-3 w-3 shrink-0" />
                {t("validation.nameRequired")}
              </p>
            )}
          </div>

          {/* Times */}
          <div className="grid grid-cols-2 gap-4">
            <Controller
              control={control}
              name="startMinute"
              render={({ field }) => (
                <TimeField
                  id="shift-start"
                  label={t("fields.start")}
                  value={field.value}
                  onChange={field.onChange}
                />
              )}
            />
            <Controller
              control={control}
              name="endMinute"
              render={({ field }) => (
                <TimeField
                  id="shift-end"
                  label={t("fields.end")}
                  value={field.value}
                  onChange={field.onChange}
                  invalid={!!errors.endMinute}
                />
              )}
            />
          </div>

          {errors.endMinute && (
            <p className="flex items-center gap-1 text-xs text-destructive">
              <AlertCircle className="h-3 w-3 shrink-0" />
              {t("validation.sameTime")}
            </p>
          )}

          {/* Overnight hint */}
          {overnight && (
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground bg-muted/40 rounded-[var(--radius)] border border-border px-3 py-2">
              <Moon className="h-3.5 w-3.5 shrink-0" />
              {t("overnightHint")}
            </p>
          )}

          {/* Active toggle */}
          <div className="flex items-center justify-between rounded-[var(--radius)] border border-border px-3 py-2.5">
            <Label htmlFor="shift-active" className="text-sm font-medium cursor-pointer">
              {t("fields.active")}
            </Label>
            <Controller
              control={control}
              name="isActive"
              render={({ field }) => (
                <Switch id="shift-active" checked={field.value} onCheckedChange={field.onChange} />
              )}
            />
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              className="rounded-[var(--radius-pill)]"
            >
              {t("cancel")}
            </Button>
            <Button
              type="submit"
              disabled={isPending}
              className="rounded-[var(--radius-pill)] bg-primary text-primary-foreground hover:bg-primary/90"
            >
              {isPending ? t("saving") : t("save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// Native time input bound to minutes-from-midnight. Stays LTR so the HH:MM layout
// reads correctly in RTL locales.
function TimeField({
  id,
  label,
  value,
  onChange,
  invalid,
}: {
  id: string;
  label: string;
  value: number;
  onChange: (next: number) => void;
  invalid?: boolean;
}) {
  // Local string mirror so a half-typed value doesn't snap back to the last
  // valid minute while the user is editing.
  const [text, setText] = useState(() => minutesToHHMM(value));

  useEffect(() => {
    setText(minutesToHHMM(value));
  }, [value]);

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-sm font-medium">
        {label} <span className="text-destructive">*</span>
      </Label>
      <Input
        id={id}
        type="time"
        dir="ltr"
        value={text}
        aria-invalid={invalid}
        className="tabular-nums"
        onChange={(e) => {
          const next = e.target.value;
          setText(next);
          const minutes = hhmmToMinutes(next);
          if (minutes !== null) onChange(minutes);
        }}
      />
    </div>
  );
}
