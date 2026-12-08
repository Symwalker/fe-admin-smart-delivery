"use client";

import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useForm, type FieldErrors } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { ChevronRight, AlertCircle, Check, ChevronsUpDown } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button/button";
import { useCurrentActor } from "@/hooks/use-current-actor";
import { useCurrentLocale } from "@/hooks/use-current-locale";
import { formatMoneyWithCurrency, DEFAULT_CURRENCY } from "@/lib/money/money";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alertDialog/alert-dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/tailwindUtils/utils";
import {
  useAdminBranches,
  useCreateOrder,
  useVendorAreaRatesAdmin,
  useVendorsList,
  useZoneAreas,
  type AdminBranch,
} from "@/hooks/use-foodgo";
import { createAdminOrderSchema, type CreateAdminOrderValues } from "@/validations/order";
import {
  stripDisallowedCharge,
  withAreaPricingRules,
  type AreaPricingContext,
} from "@/validations/area-pricing-rules";
import { firstErrorMessage } from "@/lib/forms/first-error-message";
import { buildAreaOptions, findAreaOption } from "@/lib/area-rates/area-options";

/** Radix Select items cannot carry an empty value — sentinel for "no area". */
const AREA_NONE = "__none__";

// ─── Section wrapper ──────────────────────────────────────────────────────────

function FormSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="bg-card rounded-[var(--radius)] border border-border overflow-hidden">
      <div className="px-6 py-3 border-b border-border">
        <h2 className="text-sm font-semibold text-foreground">{title}</h2>
      </div>
      <div className="p-6 space-y-4">{children}</div>
    </div>
  );
}

// ─── Field wrapper ─────────────────────────────────────────────────────────────

function Field({
  label,
  error,
  children,
  required,
}: {
  label: string;
  error?: string;
  children: React.ReactNode;
  required?: boolean;
}) {
  return (
    <div className="space-y-1.5">
      <Label className="text-sm font-medium">
        {label}
        {required && <span className="text-destructive ms-0.5">*</span>}
      </Label>
      {children}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

// ─── Branch picker helpers ────────────────────────────────────────────────────

/**
 * Groups branches by vendorId and augments each with the resolved vendor name
 * (fetched from the admin vendors list which is already cached).
 */
function useBranchGroups() {
  const { data: branches, isLoading: branchesLoading, isError: branchesError } = useAdminBranches();
  const { data: vendorsData } = useVendorsList();

  const vendorMap = new Map<string, string>();
  for (const v of vendorsData?.items ?? []) {
    vendorMap.set(v.id, v.name);
  }

  type BranchWithVendorName = AdminBranch & { vendorName: string };

  const grouped = new Map<string, { vendorName: string; branches: BranchWithVendorName[] }>();
  for (const b of branches ?? []) {
    const vendorName = vendorMap.get(b.vendorId) ?? b.vendorId;
    if (!grouped.has(b.vendorId)) {
      grouped.set(b.vendorId, { vendorName, branches: [] });
    }
    grouped.get(b.vendorId)!.branches.push({ ...b, vendorName });
  }

  return { grouped, branchesLoading, branchesError, allBranches: branches ?? [] };
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function AdminCreateOrderPage() {
  const t = useTranslations("admin.createOrder");
  const tCommon = useTranslations("admin.common");
  const locale = useCurrentLocale();
  const router = useRouter();

  const { isVendor, isOperator, isReady } = useCurrentActor();

  // Vendors are not allowed on this page — redirect to the vendor-scoped create page.
  useEffect(() => {
    if (isReady && isVendor && !isOperator) {
      router.replace(`/${locale}/vendor/orders/new`);
    }
  }, [isReady, isVendor, isOperator, locale, router]);

  const { grouped, branchesLoading, branchesError } = useBranchGroups();

  const { mutateAsync: createOrder } = useCreateOrder();

  // Two-step selection: choose a vendor, then one of THAT vendor's branches.
  // Both live in component state rather than being read back off the form,
  // because the pricing rules below (which branch, does it have a card, may this
  // actor type a fare) have to be resolved BEFORE useForm builds its resolver.
  // The form field is kept in sync from the state, never the other way round.
  const [selectedVendorId, setSelectedVendorId] = useState<string>("");
  const [selectedBranch, setSelectedBranch] = useState<string>("");
  const [vendorPopoverOpen, setVendorPopoverOpen] = useState(false);
  const [branchPopoverOpen, setBranchPopoverOpen] = useState(false);

  const vendorOptions = Array.from(grouped.entries()).map(([id, g]) => ({
    id,
    name: g.vendorName,
  }));
  const vendorBranches = selectedVendorId ? (grouped.get(selectedVendorId)?.branches ?? []) : [];

  // ── Area-rate card, resolved for the SELECTED BRANCH ───────────────────────
  // Branch rate → vendor fallback → package → flat is resolved SERVER-side; the
  // branch is passed here so this preview shows the same tier the order will
  // actually price against. A vendor/branch with no card anywhere gets an empty
  // list → the dropdown never renders and the form behaves exactly as before.
  //
  // Deliberately held back until a BRANCH is chosen: without one the endpoint
  // returns every tier of the vendor, so the picker would quote one branch's
  // price for an order being created against another.
  const { data: areaRates, isSuccess: areaRatesLoaded } = useVendorAreaRatesAdmin(
    selectedBranch ? selectedVendorId : "",
    selectedBranch || undefined
  );
  // The area CATALOGUE of the branch's zone — real entities, not card strings.
  const branchZoneId = vendorBranches.find((b) => b.id === selectedBranch)?.zoneId ?? null;
  const { data: zoneAreas } = useZoneAreas(branchZoneId);

  const areaOptions = useMemo(() => buildAreaOptions(zoneAreas, areaRates), [zoneAreas, areaRates]);

  /**
   * Soft-mandatory: the area is required only once the selected branch actually
   * resolves a card. `isSuccess` is load-bearing — while the card query is in
   * flight the rule stays off, so a slow request can never block an order that
   * works today.
   */
  const areaPricing: AreaPricingContext = {
    cardApplies: areaRatesLoaded && (areaRates?.length ?? 0) > 0,
    // Operators only. Defaults to permissive while the role is still resolving;
    // the server is the authority and refuses a vendor's override regardless.
    canOverrideCharge: !isVendor || isOperator,
  };

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<CreateAdminOrderValues>({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    resolver: zodResolver(withAreaPricingRules(createAdminOrderSchema, areaPricing)) as any,
    defaultValues: {
      paymentType: "cod",
    },
  });

  const selectedPayment = watch("paymentType");

  // State → form. One writer for branchId, so the value the resolver was built
  // for and the value the body carries can never disagree.
  useEffect(() => {
    setValue("branchId", selectedBranch, { shouldValidate: false });
  }, [selectedBranch, setValue]);

  // Auto-select the vendor when there is exactly one.
  const onlyVendorId = vendorOptions.length === 1 ? vendorOptions[0].id : null;
  useEffect(() => {
    if (onlyVendorId && !selectedVendorId) setSelectedVendorId(onlyVendorId);
  }, [onlyVendorId, selectedVendorId]);

  // Auto-select the branch when the chosen vendor has exactly one.
  const onlyBranchId = vendorBranches.length === 1 ? vendorBranches[0].id : null;
  useEffect(() => {
    if (onlyBranchId && !selectedBranch) setSelectedBranch(onlyBranchId);
  }, [onlyBranchId, selectedBranch]);

  // Switching the vendor clears any previously chosen branch.
  function handleVendorChange(vendorId: string) {
    setSelectedVendorId(vendorId);
    setSelectedBranch("");
    // A rate card is per-vendor/per-branch — an area picked for the old vendor
    // is meaningless (or differently priced) for the new one.
    setValue("customerArea", undefined, { shouldValidate: false });
  }

  // Switching the branch can switch the whole catalogue (different zone), so an
  // area that is no longer offered must not survive as a stale body field.
  function handleBranchChange(branchId: string) {
    setSelectedBranch(branchId);
    setValue("customerArea", undefined, { shouldValidate: false });
  }

  const [areaPopoverOpen, setAreaPopoverOpen] = useState(false);
  const selectedArea = watch("customerArea");
  const selectedAreaOption = findAreaOption(areaOptions, selectedArea);

  function handleAreaChange(value: string) {
    setValue("customerArea", value === AREA_NONE ? undefined : value, {
      shouldValidate: true,
    });

    if (value !== AREA_NONE && value !== "Other") {
      const option = findAreaOption(areaOptions, value);
      if (option?.price != null) {
        setValue("deliveryCharge", Number(option.price), { shouldValidate: true });
      } else {
        setValue("deliveryCharge", undefined, { shouldValidate: true });
      }
    } else {
      setValue("deliveryCharge", undefined, { shouldValidate: true });
    }
  }

  // ── VENDOR BALANCE LIMIT ───────────────────────────────────────────────
  //
  // `422 vendor_balance_limit_reached` is NOT a dead end for an admin. The
  // server hands back the real numbers (available / limit / shortfall) so this
  // can say how far under the vendor is, and an admin may place anyway with an
  // audited reason. A bare toast would leave them to guess the shortfall and
  // phone the vendor to find out.
  //
  // The override is only ever a REQUEST: the server re-decides from the JWT
  // role, so a non-admin who reaches this dialog still gets 403.
  type LimitDetails = { available: number; limit: number; shortfall: number };
  const [limitBlock, setLimitBlock] = useState<{
    details: LimitDetails;
    values: CreateAdminOrderValues;
  } | null>(null);
  const [overrideReason, setOverrideReason] = useState("");
  const [overriding, setOverriding] = useState(false);

  const money = (n: number) => formatMoneyWithCurrency(n, locale, DEFAULT_CURRENCY);

  function errorBodyOf(err: unknown) {
    return (
      err as {
        response?: {
          data?: { code?: string; message?: string; details?: LimitDetails };
        };
      }
    )?.response?.data;
  }

  async function submitOrder(
    values: CreateAdminOrderValues,
    override?: { forceOverride: true; forceOverrideReason: string }
  ) {
    await createOrder({ ...stripDisallowedCharge(values, areaPricing), ...(override ?? {}) });
    toast.success(t("success"));
    router.push(`/${locale}/admin/orders`);
  }

  async function onSubmit(values: CreateAdminOrderValues) {
    try {
      await submitOrder(values);
    } catch (err: unknown) {
      const body = errorBodyOf(err);
      if (body?.code === "vendor_balance_limit_reached" && body.details) {
        // Keep the submitted values so the override retries the SAME order
        // rather than asking the admin to fill the form in again.
        setLimitBlock({ details: body.details, values });
        setOverrideReason("");
        return;
      }
      if (body?.code === "force_override_not_allowed") {
        toast.error(t("balanceLimit.overrideForbidden"));
        return;
      }
      const msg = err instanceof Error ? err.message : (body?.message ?? t("error"));
      toast.error(t("error"), { description: msg });
    }
  }

  async function confirmOverride() {
    if (!limitBlock) return;
    const reason = overrideReason.trim();
    // Mirrors the server's own rule (400 force_override_reason_required) so the
    // admin is told here instead of by a round trip.
    if (reason.length < 10) {
      toast.error(t("balanceLimit.reasonTooShort"));
      return;
    }
    setOverriding(true);
    try {
      await submitOrder(limitBlock.values, { forceOverride: true, forceOverrideReason: reason });
      setLimitBlock(null);
    } catch (err: unknown) {
      const body = errorBodyOf(err);
      toast.error(
        body?.code === "force_override_not_allowed"
          ? t("balanceLimit.overrideForbidden")
          : t("error"),
        { description: body?.message }
      );
    } finally {
      setOverriding(false);
    }
  }

  /// Without this, handleSubmit swallowed an invalid form: no request, no toast,
  /// and — for any field in a collapsed/conditional section — no visible
  /// highlight either, so Create just looked dead. Name the blocking field.
  function onInvalid(formErrors: FieldErrors<CreateAdminOrderValues>) {
    toast.error(t("error"), {
      description: firstErrorMessage(formErrors) ?? tCommon("checkFields"),
    });
  }

  return (
    <div className="space-y-4 max-w-2xl">
      {/* Breadcrumb */}
      <nav
        className="flex items-center gap-1 text-xs text-muted-foreground"
        aria-label="breadcrumb"
      >
        <button
          type="button"
          onClick={() => router.push(`/${locale}/admin/orders`)}
          className="hover:text-foreground transition-colors"
        >
          {t("breadcrumb.orders")}
        </button>
        <ChevronRight className="h-3 w-3 shrink-0 rtl:rotate-180" />
        <span className="text-foreground font-medium">{t("breadcrumb.new")}</span>
      </nav>

      <h1 className="text-xl font-bold text-foreground">{t("title")}</h1>

      <form onSubmit={handleSubmit(onSubmit, onInvalid)} noValidate className="space-y-4">
        {/* Vendor + Branch section */}
        <FormSection title={t("sections.branch")}>
          {branchesLoading ? (
            <Skeleton className="h-9 w-full" />
          ) : branchesError ? (
            <div className="flex items-center gap-2 text-xs text-destructive">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {t("branchError")}
            </div>
          ) : vendorOptions.length === 0 ? (
            <p className="text-xs text-muted-foreground">{t("branchEmpty")}</p>
          ) : (
            <>
              {/* Vendor selection */}
              <Field label={t("fields.vendor")} required>
                {/* Searchable: the vendor list runs long. cmdk filters on the
                    item value + keywords, so the value is the unique id (two
                    vendors may share a name) and the name rides as a keyword. */}
                <Popover open={vendorPopoverOpen} onOpenChange={setVendorPopoverOpen}>
                  <PopoverTrigger asChild>
                    <Button
                      variant="outline"
                      role="combobox"
                      aria-expanded={vendorPopoverOpen}
                      data-testid="create-order-vendor"
                      className={cn(
                        "w-full justify-between h-9 text-sm bg-card px-3 font-normal",
                        !selectedVendorId && "text-muted-foreground"
                      )}
                    >
                      <span className="truncate">
                        {vendorOptions.find((v) => v.id === selectedVendorId)?.name ??
                          t("placeholders.vendor")}
                      </span>
                      <ChevronsUpDown className="ms-2 h-4 w-4 shrink-0 opacity-50" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent
                    className="w-[var(--radix-popover-trigger-width)] p-0"
                    align="start"
                  >
                    <Command>
                      <CommandInput placeholder={t("placeholders.vendorSearch")} />
                      <CommandList>
                        <CommandEmpty>{t("vendorSearchEmpty")}</CommandEmpty>
                        <CommandGroup>
                          {vendorOptions.map((v) => (
                            <CommandItem
                              key={v.id}
                              value={v.id}
                              keywords={[v.name]}
                              onSelect={() => {
                                handleVendorChange(v.id);
                                setVendorPopoverOpen(false);
                              }}
                            >
                              <Check
                                className={cn(
                                  "me-2 h-4 w-4",
                                  selectedVendorId === v.id ? "opacity-100" : "opacity-0"
                                )}
                              />
                              <span className="truncate">{v.name}</span>
                            </CommandItem>
                          ))}
                        </CommandGroup>
                      </CommandList>
                    </Command>
                  </PopoverContent>
                </Popover>
              </Field>

              {/* Branch selection — scoped to the chosen vendor */}
              <Field label={t("fields.branch")} error={errors.branchId?.message} required>
                {/* Searchable like the vendor picker: name OR address finds a
                    branch (several branches of one vendor often share a name
                    prefix, the address is what tells them apart). */}
                <Popover open={branchPopoverOpen} onOpenChange={setBranchPopoverOpen}>
                  <PopoverTrigger asChild>
                    <Button
                      variant="outline"
                      role="combobox"
                      aria-expanded={branchPopoverOpen}
                      disabled={!selectedVendorId}
                      data-testid="create-order-branch"
                      className={cn(
                        "w-full justify-between h-9 text-sm bg-card px-3 font-normal",
                        errors.branchId && "border-destructive",
                        !selectedBranch && "text-muted-foreground"
                      )}
                    >
                      <span className="truncate">
                        {vendorBranches.find((b) => b.id === selectedBranch)?.name ??
                          (selectedVendorId
                            ? t("placeholders.branch")
                            : t("placeholders.selectVendorFirst"))}
                      </span>
                      <ChevronsUpDown className="ms-2 h-4 w-4 shrink-0 opacity-50" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent
                    className="w-[var(--radix-popover-trigger-width)] p-0"
                    align="start"
                  >
                    <Command>
                      <CommandInput placeholder={t("placeholders.branchSearch")} />
                      <CommandList>
                        <CommandEmpty>{t("branchSearchEmpty")}</CommandEmpty>
                        <CommandGroup>
                          {vendorBranches.map((b) => (
                            <CommandItem
                              key={b.id}
                              value={b.id}
                              keywords={[b.name, b.address ?? ""]}
                              onSelect={() => {
                                handleBranchChange(b.id);
                                setBranchPopoverOpen(false);
                              }}
                            >
                              <Check
                                className={cn(
                                  "me-2 h-4 w-4 shrink-0",
                                  selectedBranch === b.id ? "opacity-100" : "opacity-0"
                                )}
                              />
                              <span className="flex min-w-0 flex-col">
                                <span className="truncate">{b.name}</span>
                                {b.address ? (
                                  <span className="truncate text-xs text-muted-foreground">
                                    {b.address}
                                  </span>
                                ) : null}
                              </span>
                            </CommandItem>
                          ))}
                        </CommandGroup>
                      </CommandList>
                    </Command>
                  </PopoverContent>
                </Popover>
              </Field>
            </>
          )}
          <p className="text-xs text-muted-foreground">{t("branchHint")}</p>
        </FormSection>

        {/* Customer section */}
        <FormSection title={t("sections.customer")}>
          <Field label={t("fields.customerName")} error={errors.customerName?.message} required>
            <Input
              {...register("customerName")}
              placeholder={t("placeholders.customerName")}
              className={cn("h-9 text-sm bg-card", errors.customerName && "border-destructive")}
            />
          </Field>

          <Field label={t("fields.customerPhone")} error={errors.customerPhone?.message} required>
            <Input
              {...register("customerPhone")}
              type="tel"
              inputMode="numeric"
              maxLength={11}
              placeholder={t("placeholders.customerPhone")}
              className={cn(
                "h-9 text-sm bg-card ltr",
                errors.customerPhone && "border-destructive"
              )}
              dir="ltr"
            />
          </Field>

          <Field
            label={t("fields.customerAddress")}
            error={errors.customerAddress?.message}
            required
          >
            <Input
              {...register("customerAddress")}
              placeholder={t("placeholders.customerAddress")}
              className={cn("h-9 text-sm bg-card", errors.customerAddress && "border-destructive")}
            />
          </Field>

          {/* Delivery area — the areas of the ORDER's branch zone, priced by the
              branch's resolved card. Hidden entirely when the branch resolves no
              card at all, so a vendor without one keeps today's flow. Required
              once a card DOES apply (soft-mandatory). */}
          {areaOptions.length > 0 && (
            <Field
              label={t("fields.customerArea")}
              error={errors.customerArea?.message}
              required={areaPricing.cardApplies}
            >
              <Popover open={areaPopoverOpen} onOpenChange={setAreaPopoverOpen}>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    role="combobox"
                    aria-expanded={areaPopoverOpen}
                    className={cn(
                      "w-full justify-between h-9 text-sm bg-card px-3 font-normal",
                      errors.customerArea && "border-destructive",
                      !selectedArea && !areaPricing.cardApplies && "text-muted-foreground"
                    )}
                  >
                    {selectedArea === "Other"
                      ? "Other"
                      : selectedArea
                        ? (areaOptions.find((opt) => opt.area === selectedArea)?.area ??
                          selectedArea)
                        : areaPricing.cardApplies
                          ? t("placeholders.customerArea")
                          : t("areaNone")}
                    <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-full p-0" align="start">
                  <Command>
                    <CommandInput placeholder="Search area..." />
                    <CommandList>
                      <CommandEmpty>No area found.</CommandEmpty>
                      <CommandGroup>
                        <CommandItem
                          value="Other"
                          onSelect={() => {
                            handleAreaChange("Other");
                            setAreaPopoverOpen(false);
                          }}
                        >
                          <Check
                            className={cn(
                              "mr-2 h-4 w-4",
                              selectedArea === "Other" ? "opacity-100" : "opacity-0"
                            )}
                          />
                          Other
                        </CommandItem>
                        {!areaPricing.cardApplies && (
                          <CommandItem
                            value={AREA_NONE}
                            onSelect={() => {
                              handleAreaChange(AREA_NONE);
                              setAreaPopoverOpen(false);
                            }}
                          >
                            <Check
                              className={cn(
                                "mr-2 h-4 w-4",
                                !selectedArea ? "opacity-100" : "opacity-0"
                              )}
                            />
                            {t("areaNone")}
                          </CommandItem>
                        )}
                        {areaOptions.map((option) => (
                          <CommandItem
                            key={option.key}
                            value={option.area}
                            onSelect={() => {
                              handleAreaChange(option.area);
                              setAreaPopoverOpen(false);
                            }}
                          >
                            <Check
                              className={cn(
                                "mr-2 h-4 w-4",
                                selectedArea === option.area ? "opacity-100" : "opacity-0"
                              )}
                            />
                            <span>{option.area}</span>
                            <span
                              className="ml-auto text-muted-foreground text-xs tabular-nums"
                              dir="ltr"
                            >
                              {option.price ?? "—"}
                            </span>
                          </CommandItem>
                        ))}
                      </CommandGroup>
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>
              {selectedAreaOption?.price != null ? (
                <p className="text-xs text-muted-foreground">
                  {t("areaFarePreview", { price: selectedAreaOption.price })}
                </p>
              ) : selectedAreaOption ? (
                <p className="text-xs text-muted-foreground">{t("areaNoRate")}</p>
              ) : null}
            </Field>
          )}
        </FormSection>

        {/* Order details section */}
        <FormSection title={t("sections.order")}>
          {/* #7 — optional vendor-supplied order number (their own POS ref). */}
          <Field label={t("fields.vendorOrderNo")} error={errors.vendorOrderNo?.message}>
            <Input
              {...register("vendorOrderNo")}
              maxLength={80}
              placeholder={t("placeholders.vendorOrderNo")}
              className={cn("h-9 text-sm bg-card", errors.vendorOrderNo && "border-destructive")}
            />
          </Field>

          <div className="grid grid-cols-2 gap-4">
            <Field
              label={t("fields.orderTotal")}
              error={errors.orderTotal?.message}
              required={selectedPayment !== "online"}
            >
              <Input
                {...register("orderTotal")}
                type="number"
                step="0.01"
                min="0.01"
                disabled={selectedPayment === "online"}
                placeholder={t("placeholders.orderTotal")}
                className={cn("h-9 text-sm bg-card ltr", errors.orderTotal && "border-destructive")}
                dir="ltr"
              />
            </Field>

            {/* Admin-only override. A typed charge beats the branch's card on
                the money path, so it stays available to an operator and is
                refused for a vendor-role actor — mirrored server-side. */}
            <Field label={t("fields.deliveryCharge")} error={errors.deliveryCharge?.message}>
              <Input
                {...register("deliveryCharge")}
                type="number"
                step="0.01"
                min="0"
                disabled={!areaPricing.canOverrideCharge && areaPricing.cardApplies}
                placeholder={t("placeholders.deliveryCharge")}
                className={cn(
                  "h-9 text-sm bg-card ltr",
                  errors.deliveryCharge && "border-destructive"
                )}
                dir="ltr"
              />
              {areaPricing.cardApplies && areaPricing.canOverrideCharge && (
                <p className="text-xs text-muted-foreground">{t("deliveryChargeOverridesCard")}</p>
              )}
            </Field>
          </div>

          <Field label={t("fields.paymentType")} error={errors.paymentType?.message} required>
            <Select
              value={selectedPayment ?? "cod"}
              onValueChange={(v) => {
                const online = v === "online";
                setValue("paymentType", v as "cod" | "online", { shouldValidate: true });
                // An online order is already paid, so its total is 0. Going back
                // to COD clears the field so the amount has to be typed.
                setValue("orderTotal", (online ? 0 : "") as number, {
                  shouldValidate: online,
                });
              }}
            >
              <SelectTrigger className="h-9 text-sm bg-card">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="cod">{t("paymentTypes.cod")}</SelectItem>
                <SelectItem value="online">{t("paymentTypes.online")}</SelectItem>
              </SelectContent>
            </Select>
          </Field>

          <Field label={t("fields.deliveryNotes")} error={errors.deliveryNotes?.message}>
            <Textarea
              {...register("deliveryNotes")}
              rows={3}
              placeholder={t("placeholders.deliveryNotes")}
              className="text-sm bg-card resize-none"
            />
          </Field>
        </FormSection>

        {/* Actions */}
        <div className="flex items-center justify-end gap-3 pt-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-9"
            onClick={() => router.push(`/${locale}/admin/orders`)}
            disabled={isSubmitting}
          >
            {t("cancel")}
          </Button>
          <Button
            type="submit"
            size="sm"
            className="h-9 bg-primary text-primary-foreground hover:bg-primary/90 rounded-[var(--radius-pill)] min-w-[120px]"
            disabled={isSubmitting || branchesLoading || !!branchesError}
          >
            {isSubmitting ? (
              <span className="flex items-center gap-2">
                <span className="animate-spin rounded-full h-3.5 w-3.5 border-2 border-current border-t-transparent" />
                {t("submitting")}
              </span>
            ) : (
              t("submit")
            )}
          </Button>
        </div>
      </form>

      {/* The vendor is under their balance floor. An admin may place anyway —
          with a reason that lands on the order AND on an audit row against
          their account. Non-dismissable by click-away: this is a money
          control, so the choice should be deliberate either way. */}
      <AlertDialog
        open={limitBlock !== null}
        onOpenChange={(o) => {
          if (!o && !overriding) setLimitBlock(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("balanceLimit.title")}</AlertDialogTitle>
            <AlertDialogDescription>
              {limitBlock
                ? t("balanceLimit.body", {
                    vendor: grouped.get(selectedVendorId)?.vendorName ?? selectedVendorId,
                    available: money(limitBlock.details.available),
                    limit: money(limitBlock.details.limit),
                    shortfall: money(limitBlock.details.shortfall),
                  })
                : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>

          <div className="space-y-2">
            <p className="text-xs text-muted-foreground">{t("balanceLimit.overrideBody")}</p>
            <label className="block text-xs font-medium text-foreground">
              {t("balanceLimit.reasonLabel")}
            </label>
            <Textarea
              value={overrideReason}
              onChange={(e) => setOverrideReason(e.target.value)}
              rows={3}
              disabled={overriding}
            />
            <p className="text-[11px] text-muted-foreground">{t("balanceLimit.reasonHint")}</p>
          </div>

          <AlertDialogFooter>
            <AlertDialogCancel disabled={overriding}>{t("balanceLimit.cancel")}</AlertDialogCancel>
            {/* Not an AlertDialogAction: that closes the dialog on click, which
                would hide the reason-too-short error and the in-flight state. */}
            <Button
              onClick={confirmOverride}
              disabled={overriding || overrideReason.trim().length < 10}
            >
              {t("balanceLimit.overrideConfirm")}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
