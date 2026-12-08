"use client";

// Add / edit a vendor sub-user (login role `vendor_sub`). Owner-only — nobody
// else may create or manage team members, not even an Area Manager.
//
// Create: fullName, email, password, phone, TEAM ROLE, branch checkboxes, zone
// multiselect, shift multiselect.
// Edit: everything except email + password — email renders read-only and the
// password field is hidden, because PATCH /vendor/sub-users/:id is
// additionalProperties:false and supports neither (credential changes are
// deferred to the parked credential/RBAC work).
//
// SCOPE (spec §A): branches COMPOSE with zones, they do not replace them. A
// sub-user with branches is scoped by branch; one with none keeps today's
// zone(+shift) behaviour exactly, which is why every existing member keeps
// working after this form gains the field. The rule itself lives server-side in
// applyVendorScope — this form only chooses the inputs.
//
// Validated with vendorSubUserSchema (create) / vendorSubUserEditSchema (edit).
// Branches come from useVendorBranches, zones from useZonesList, shifts from
// useVendorShifts. RTL-safe via the shared MultiSelect + logical spacing.

import { useEffect, useMemo } from "react";
import type { Resolver } from "react-hook-form";
import { useForm, Controller, type FieldErrors } from "react-hook-form";
import { firstErrorMessage } from "@/lib/forms/first-error-message";
import { serverErrorMessage } from "@/lib/axios/server-error";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { AlertCircle } from "lucide-react";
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
import { PasswordInput } from "@/components/ui/password-input";
import { MultiSelect, type MultiSelectOption } from "@/components/shared/multi-select";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useZonesList } from "@/hooks/use-foodgo";
import { useVendorBranches } from "@/hooks/use-vendor";
import {
  useVendorShifts,
  useCreateVendorSubUser,
  useUpdateVendorSubUser,
  type VendorSubUser,
} from "@/hooks/use-vendor-team";
import {
  vendorSubUserSchema,
  vendorSubUserEditSchema,
  VENDOR_SUB_USER_ROLES,
  DEFAULT_VENDOR_SUB_USER_ROLE,
  type VendorSubUserRole,
} from "@/validations/vendorTeam";

// Form value shape — fields are always present (the inputs are controlled) so the
// form type stays stable across create/edit. Zod refines requiredness at submit.
type SubUserFormValues = {
  fullName: string;
  email: string;
  phone: string;
  password: string;
  role: VendorSubUserRole;
  branchIds: string[];
  zoneIds: string[];
  shiftIds: string[];
};

type SubUserDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** When provided, the dialog is in edit mode. */
  editing?: VendorSubUser | null;
};

export function SubUserDialog({ open, onOpenChange, editing }: SubUserDialogProps) {
  const t = useTranslations("vendor.team");
  const isEdit = !!editing;

  const { data: zonesData } = useZonesList();
  const { data: shiftsData } = useVendorShifts();
  const { data: branchesData } = useVendorBranches();

  const branchOptions: MultiSelectOption[] = useMemo(
    () => (branchesData ?? []).map((b) => ({ value: b.id, label: b.name })),
    [branchesData]
  );
  // Only zones this vendor operates a branch in. /admin/zones is the whole
  // tenant catalogue, but the backend (assertAssignmentsOwned) 422s any other
  // zone — offering them made every such save fail. A zone already on the
  // member being edited stays listed so its label still renders.
  const zoneOptions: MultiSelectOption[] = useMemo(() => {
    const allowed = new Set([
      ...(branchesData ?? []).map((b) => b.zoneId),
      ...(editing?.zoneIds ?? []),
    ]);
    return (zonesData?.items ?? [])
      .filter((z) => allowed.has(z.id))
      .map((z) => ({ value: z.id, label: z.name }));
  }, [zonesData, branchesData, editing]);
  const shiftOptions: MultiSelectOption[] = useMemo(
    () => (shiftsData?.items ?? []).map((s) => ({ value: s.id, label: s.name })),
    [shiftsData]
  );

  const createMutation = useCreateVendorSubUser();
  const updateMutation = useUpdateVendorSubUser();

  // The two schemas differ only in password requiredness; both validate the same
  // controlled form shape. Cast to a single resolver type so the form stays typed.
  const resolver = zodResolver(
    isEdit ? vendorSubUserEditSchema : vendorSubUserSchema
  ) as unknown as Resolver<SubUserFormValues>;

  const {
    register,
    handleSubmit,
    control,
    reset,
    formState: { errors },
  } = useForm<SubUserFormValues>({
    resolver,
    defaultValues: {
      fullName: "",
      email: "",
      phone: "",
      password: "",
      role: DEFAULT_VENDOR_SUB_USER_ROLE,
      branchIds: [],
      zoneIds: [],
      shiftIds: [],
    },
  });

  // Hydrate the form whenever the dialog opens (or the target row changes).
  // A row written before the role column existed has no `role` — it is `staff`
  // (the column default), not a blank select.
  useEffect(() => {
    if (!open) return;
    reset({
      fullName: editing?.fullName ?? "",
      email: editing?.email ?? "",
      phone: editing?.phone ?? "",
      password: "",
      role: editing?.role ?? DEFAULT_VENDOR_SUB_USER_ROLE,
      branchIds: editing?.branchIds ?? [],
      zoneIds: editing?.zoneIds ?? [],
      shiftIds: editing?.shiftIds ?? [],
    });
  }, [open, editing, reset]);

  function onSubmit(values: SubUserFormValues) {
    // Drop empty optionals so the backend's strict schema never sees blanks.
    const phone = values.phone?.trim() || undefined;

    if (isEdit && editing) {
      // PATCH /vendor/sub-users/:id is additionalProperties:false and its
      // service never supported email/password — sending them 400'd EVERY edit.
      // The edit payload is exactly what the backend updates; email renders
      // read-only above and the password field is hidden on edit.
      updateMutation.mutate(
        {
          id: editing.id,
          fullName: values.fullName,
          phone,
          role: values.role,
          branchIds: values.branchIds,
          zoneIds: values.zoneIds,
          shiftIds: values.shiftIds,
        },
        {
          onSuccess: () => {
            toast.success(t("updateSuccess"));
            onOpenChange(false);
          },
          // The server's message names the actual problem (duplicate email, a
          // branch/zone/shift that is not this vendor's) — a bare "could not
          // save" left the owner guessing.
          onError: (err) => toast.error(t("saveError"), { description: serverErrorMessage(err) }),
        }
      );
      return;
    }

    createMutation.mutate(
      {
        fullName: values.fullName,
        email: values.email,
        phone,
        password: values.password,
        role: values.role,
        branchIds: values.branchIds,
        zoneIds: values.zoneIds,
        shiftIds: values.shiftIds,
      },
      {
        onSuccess: () => {
          toast.success(t("createSuccess"));
          onOpenChange(false);
        },
        onError: (err) => toast.error(t("saveError"), { description: serverErrorMessage(err) }),
      }
    );
  }

  // Same latent class as the vendor-create bug: without onInvalid, handleSubmit
  // swallows an invalid form — no request, no toast, a submit that "does nothing".
  function onInvalid(invalidErrors: FieldErrors<SubUserFormValues>) {
    toast.error(t("saveError"), { description: firstErrorMessage(invalidErrors) });
  }

  const isPending = createMutation.isPending || updateMutation.isPending;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{isEdit ? t("editMember") : t("addMember")}</DialogTitle>
          <DialogDescription>{t("description")}</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit, onInvalid)} className="space-y-4">
          {/* Full name */}
          <div className="space-y-1.5">
            <Label htmlFor="sub-fullName" className="text-sm font-medium">
              {t("fields.fullName")} <span className="text-destructive">*</span>
            </Label>
            <Input
              id="sub-fullName"
              placeholder={t("placeholders.fullName")}
              aria-invalid={!!errors.fullName}
              {...register("fullName")}
            />
            {errors.fullName && <FieldError message={t("validation.fullNameRequired")} />}
          </div>

          {/* Email — read-only on edit: the PATCH contract has no email field
              (credential changes are deferred to the parked credential/RBAC
              work), so the value is shown but never submitted. */}
          <div className="space-y-1.5">
            <Label htmlFor="sub-email" className="text-sm font-medium">
              {t("fields.email")} {!isEdit && <span className="text-destructive">*</span>}
            </Label>
            <Input
              id="sub-email"
              type="email"
              dir="ltr"
              placeholder={t("placeholders.email")}
              aria-invalid={!!errors.email}
              disabled={isEdit}
              readOnly={isEdit}
              {...register("email")}
            />
            {isEdit ? (
              <p className="text-xs text-muted-foreground">{t("emailReadOnlyHint")}</p>
            ) : (
              errors.email && <FieldError message={t("validation.emailInvalid")} />
            )}
          </div>

          {/* Phone (optional) */}
          <div className="space-y-1.5">
            <Label htmlFor="sub-phone" className="text-sm font-medium">
              {t("fields.phone")}
            </Label>
            <Input
              id="sub-phone"
              type="tel"
              inputMode="numeric"
              maxLength={11}
              dir="ltr"
              placeholder={t("placeholders.phone")}
              {...register("phone")}
            />
          </div>

          {/* Password — create only. The PATCH contract has no password field,
              so on edit the input is hidden rather than promising a change the
              backend would reject. */}
          {!isEdit && (
            <div className="space-y-1.5">
              <Label htmlFor="sub-password" className="text-sm font-medium">
                {t("fields.password")}
                <span className="text-destructive"> *</span>
              </Label>
              <PasswordInput
                id="sub-password"
                autoComplete="new-password"
                placeholder={t("placeholders.password")}
                aria-invalid={!!errors.password}
                {...register("password")}
              />
              {errors.password && <FieldError message={t("validation.passwordMin")} />}
            </div>
          )}

          {/* Team role — Staff and Manager currently carry the same screens; the
              value is stored distinctly so a capability can diverge later
              without a migration. Area Manager is the multi-branch role. */}
          <div className="space-y-1.5">
            <Label htmlFor="sub-role" className="text-sm font-medium">
              {t("fields.role")} <span className="text-destructive">*</span>
            </Label>
            <Controller
              control={control}
              name="role"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="sub-role" aria-invalid={!!errors.role}>
                    <SelectValue placeholder={t("placeholders.role")} />
                  </SelectTrigger>
                  <SelectContent>
                    {VENDOR_SUB_USER_ROLES.map((role) => (
                      <SelectItem key={role} value={role}>
                        {t(`roles.${role}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
            <p className="text-xs text-muted-foreground">{t("roleHint")}</p>
          </div>

          {/* Branches — the scope axis. Empty keeps the member on the legacy
              zone(+shift) scope instead of silently seeing nothing. */}
          <div className="space-y-1.5">
            <Label className="text-sm font-medium">{t("fields.branches")}</Label>
            <Controller
              control={control}
              name="branchIds"
              render={({ field }) => (
                <MultiSelect
                  options={branchOptions}
                  value={field.value}
                  onChange={field.onChange}
                  placeholder={t("placeholders.branches")}
                  emptyText={t("branchesEmpty")}
                  summary={(count) => t("selectedCount", { count })}
                  ariaInvalid={!!errors.branchIds}
                />
              )}
            />
            {errors.branchIds ? (
              <FieldError message={t("validation.scopeRequired")} />
            ) : (
              <p className="text-xs text-muted-foreground">{t("branchesHint")}</p>
            )}
          </div>

          {/* Zones — the legacy scope axis, kept working unchanged. */}
          <div className="space-y-1.5">
            <Label className="text-sm font-medium">{t("fields.zones")}</Label>
            <Controller
              control={control}
              name="zoneIds"
              render={({ field }) => (
                <MultiSelect
                  options={zoneOptions}
                  value={field.value}
                  onChange={field.onChange}
                  placeholder={t("placeholders.zones")}
                  emptyText={t("zonesEmpty")}
                  summary={(count) => t("selectedCount", { count })}
                  ariaInvalid={!!errors.zoneIds}
                />
              )}
            />
            {errors.zoneIds && <FieldError message={t("validation.zonesRequired")} />}
          </div>

          {/* Shifts */}
          <div className="space-y-1.5">
            <Label className="text-sm font-medium">{t("fields.shifts")}</Label>
            <Controller
              control={control}
              name="shiftIds"
              render={({ field }) => (
                <MultiSelect
                  options={shiftOptions}
                  value={field.value}
                  onChange={field.onChange}
                  placeholder={t("placeholders.shifts")}
                  emptyText={t("shiftsEmpty")}
                  summary={(count) => t("selectedCount", { count })}
                />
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

function FieldError({ message }: { message: string }) {
  return (
    <p className="flex items-center gap-1 text-xs text-destructive">
      <AlertCircle className="h-3 w-3 shrink-0" />
      {message}
    </p>
  );
}
