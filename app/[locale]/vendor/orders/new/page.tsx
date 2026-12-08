"use client";

import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { placementLimitFromError, serverErrorMessage } from "@/lib/axios/server-error";
import { formatMoneyWithCurrency, DEFAULT_CURRENCY } from "@/lib/money/money";
import { useRouter } from "next/navigation";
import { useForm, type FieldErrors } from "react-hook-form";
import { firstErrorMessage } from "@/lib/forms/first-error-message";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { ChevronRight, AlertCircle, Check, ChevronsUpDown } from "lucide-react";
import { ImageUploadField, type ImageUploadState } from "@/components/shared/image-upload-field";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button/button";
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
import { useCurrentLocale } from "@/hooks/use-current-locale";
import { useCurrentActor } from "@/hooks/use-current-actor";
import {
  useVendorBranches,
  useCreateVendorOrder,
  useMyAreaRates,
  useMyBranchAreas,
} from "@/hooks/use-vendor";
import { createVendorOrderSchema, type CreateVendorOrderValues } from "@/validations/vendor";
import {
  stripDisallowedCharge,
  withAreaPricingRules,
  type AreaPricingContext,
} from "@/validations/area-pricing-rules";
import { buildAreaOptions, findAreaOption } from "@/lib/area-rates/area-options";

/** Radix Select items cannot carry an empty value — sentinel for "no area". */
const AREA_NONE = "__none__";

// ─── Section wrapper ─────────────────────────────────────────────────────────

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

// ─── Field wrapper ────────────────────────────────────────────────────────────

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

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function VendorCreateOrderPage() {
  const t = useTranslations("vendor.createOrder");
  const tLimit = useTranslations("vendor.balanceLimit");
  const locale = useCurrentLocale();
  const router = useRouter();

  const { isOperator, isReady, branchId: actorBranchId } = useCurrentActor();

  // Operators are not allowed on this page — redirect to the admin-scoped create page.
  useEffect(() => {
    if (isReady && isOperator) {
      router.replace(`/${locale}/admin/orders/new`);
    }
  }, [isReady, isOperator, locale, router]);

  // Branch list
  const {
    data: branches,
    isLoading: branchesLoading,
    isError: branchesError,
  } = useVendorBranches();

  // Mutation
  const { mutateAsync: createOrder } = useCreateVendorOrder();

  // The branch lives in component state, not read back off the form: the
  // pricing rules below (does this branch resolve a card) have to be known
  // BEFORE useForm builds its resolver. The form field is kept in sync from the
  // state, never the other way round.
  const [selectedBranch, setSelectedBranch] = useState<string>("");

  // ── Area-rate card, resolved for the SELECTED BRANCH ───────────────────────
  // Branch rate → vendor fallback → package → flat is resolved SERVER-side; the
  // branch is passed so this preview shows the tier the order will price
  // against. No card anywhere → empty list → the dropdown never renders and the
  // form behaves exactly as before.
  const { data: areaRates, isSuccess: areaRatesLoaded } = useMyAreaRates(selectedBranch || null);
  // The area CATALOGUE of this branch's zone — real entities, not card strings.
  const { data: branchAreas } = useMyBranchAreas(selectedBranch || null);

  const areaOptions = useMemo(
    () => buildAreaOptions(branchAreas, areaRates),
    [branchAreas, areaRates]
  );

  /**
   * Soft-mandatory area + admin-only fare override. `isSuccess` is load-bearing:
   * while the card query is in flight the rule stays off, so a slow request can
   * never block an order that works today. `canOverrideCharge` is false for a
   * vendor — the server refuses a vendor-typed deliveryCharge once a card
   * applies, and this keeps the UI out of that state.
   */
  const areaPricing: AreaPricingContext = {
    cardApplies: areaRatesLoaded && (areaRates?.length ?? 0) > 0,
    canOverrideCharge: isOperator,
  };

  // Form — resolver typed via `as any` to absorb Zod v4/RHF resolver signature mismatch.
  // Field-level types are still inferred from the CreateVendorOrderValues generic.
  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<CreateVendorOrderValues>({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    resolver: zodResolver(withAreaPricingRules(createVendorOrderSchema, areaPricing)) as any,
    defaultValues: {
      paymentType: "cod",
    },
  });

  const selectedPayment = watch("paymentType");
  const receiptUrl = watch("receiptUrl");

  // State → form. One writer for branchId, so the value the resolver was built
  // for and the value the body carries can never disagree.
  useEffect(() => {
    setValue("branchId", selectedBranch, { shouldValidate: false });
  }, [selectedBranch, setValue]);

  // WS4b — invoice upload state gates submit: pending AND failed both block,
  // mirroring the Flutter add-order rule. The explicit remove (clear) inside
  // the upload field is the deliberate no-invoice escape — it resets to idle.
  const [invoiceState, setInvoiceState] = useState<ImageUploadState>("idle");
  const invoiceBlocking = invoiceState === "uploading" || invoiceState === "failed";

  // Determine a sensible default branch when none is selected yet:
  // 1. If the actor has a home branchId that is among this vendor's branches → use it.
  // 2. Else, if there is only one branch → auto-select it.
  // (The `!selectedBranch` guard prevents re-overwriting a user's explicit selection.)
  const defaultBranchId =
    branches && branches.length > 0
      ? ((actorBranchId ? branches.find((b) => b.id === actorBranchId)?.id : undefined) ??
        (branches.length === 1 ? branches[0].id : undefined) ??
        null)
      : null;
  useEffect(() => {
    if (defaultBranchId && !selectedBranch) setSelectedBranch(defaultBranchId);
  }, [defaultBranchId, selectedBranch]);

  const [areaPopoverOpen, setAreaPopoverOpen] = useState(false);
  const selectedArea = watch("customerArea");
  const selectedAreaOption = findAreaOption(areaOptions, selectedArea);

  function handleAreaChange(value: string) {
    setValue("customerArea", value === AREA_NONE ? undefined : value, {
      shouldValidate: true,
    });
  }

  // Switching the branch can switch the whole catalogue (different zone), so an
  // area that is no longer offered must not survive as a stale body field.
  function handleBranchChange(branchId: string) {
    setSelectedBranch(branchId);
    setValue("customerArea", undefined, { shouldValidate: false });
  }

  async function onSubmit(values: CreateVendorOrderValues) {
    try {
      // Blank receiptUrl must not reach the strict backend schema.
      await createOrder(
        stripDisallowedCharge(
          { ...values, receiptUrl: values.receiptUrl?.trim() || undefined },
          areaPricing
        )
      );
      toast.success(t("success"));
      router.push(`/${locale}/vendor/orders`);
    } catch (err: unknown) {
      // `422 vendor_balance_limit_reached` is NOT a generic failure.
      //
      // It used to land in the same toast as everything else, so a vendor whose
      // orders had been paused by the balance floor was told "Failed to create
      // order" with no figures and nothing to do — while the server had sent
      // the available balance, the limit and the exact shortfall. The recovery
      // path (ask for a top-up) now rides on the refusal itself, pre-filled
      // with the shortfall.
      //
      // It deliberately does NOT promise relief: filing a top-up request moves
      // no money until an admin approves it, so the copy says a request will be
      // sent for review, not that ordering will resume.
      const limit = placementLimitFromError(err);
      if (limit) {
        toast.error(tLimit("title"), {
          description: tLimit("body", {
            available: formatMoneyWithCurrency(
              limit.available,
              locale,
              limit.currency ?? DEFAULT_CURRENCY
            ),
            limit: formatMoneyWithCurrency(limit.limit, locale, limit.currency ?? DEFAULT_CURRENCY),
            shortfall: formatMoneyWithCurrency(
              limit.shortfall,
              locale,
              limit.currency ?? DEFAULT_CURRENCY
            ),
          }),
          duration: 12_000,
          action: {
            label: tLimit("action"),
            onClick: () =>
              router.push(
                `/${locale}/vendor/topups?amount=${encodeURIComponent(limit.shortfall.toFixed(2))}`
              ),
          },
        });
        return;
      }

      toast.error(t("error"), { description: serverErrorMessage(err) ?? t("error") });
    }
  }

  // Same latent class as the vendor-create bug: without onInvalid, handleSubmit
  // swallows an invalid form — no request, no toast, a submit that "does nothing".
  function onInvalid(invalidErrors: FieldErrors<CreateVendorOrderValues>) {
    toast.error(t("error"), { description: firstErrorMessage(invalidErrors) });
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
          onClick={() => router.push(`/${locale}/vendor/orders`)}
          className="hover:text-foreground transition-colors"
        >
          {t("breadcrumb.orders")}
        </button>
        <ChevronRight className="h-3 w-3 shrink-0 rtl:rotate-180" />
        <span className="text-foreground font-medium">{t("breadcrumb.new")}</span>
      </nav>

      <h1 className="text-xl font-bold text-foreground">{t("title")}</h1>

      <form onSubmit={handleSubmit(onSubmit, onInvalid)} noValidate className="space-y-4">
        {/* Branch section */}
        <FormSection title={t("sections.branch")}>
          <Field label={t("fields.branch")} error={errors.branchId?.message} required>
            {branchesLoading ? (
              <Skeleton className="h-9 w-full" />
            ) : branchesError ? (
              <div className="flex items-center gap-2 text-xs text-destructive">
                <AlertCircle className="h-4 w-4 shrink-0" />
                {t("branchError")}
              </div>
            ) : !branches || branches.length === 0 ? (
              <p className="text-xs text-muted-foreground">{t("branchEmpty")}</p>
            ) : (
              <Select value={selectedBranch} onValueChange={handleBranchChange}>
                <SelectTrigger
                  className={cn("h-9 text-sm bg-card", errors.branchId && "border-destructive")}
                >
                  <SelectValue placeholder={t("placeholders.branch")} />
                </SelectTrigger>
                <SelectContent>
                  {branches.map((b) => (
                    <SelectItem key={b.id} value={b.id}>
                      <span>{b.name}</span>
                      {b.zoneName && (
                        <span className="ms-2 text-muted-foreground text-xs">({b.zoneName})</span>
                      )}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </Field>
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

          {/* Delivery area — the areas of THIS branch's zone, priced by the
              branch's resolved card. Hidden when the branch resolves no card at
              all, so a vendor without one keeps today's flow. Required once a
              card DOES apply (soft-mandatory). */}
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
              ) : selectedArea?.toLowerCase() === "other" ? (
                <p className="text-xs text-muted-foreground">
                  Please enter a custom delivery charge below.
                </p>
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

            {/* Once a rate card applies to this branch the fare is the card's,
                not the vendor's: a hand-typed charge beats the card on the money
                path, so it is admin-only and the server refuses a vendor's. The
                input is replaced by the resolved fare rather than left enabled
                and rejected — the UI must not offer a state the server rejects. */}
            <Field label={t("fields.deliveryCharge")} error={errors.deliveryCharge?.message}>
              {areaPricing.cardApplies &&
              !areaPricing.canOverrideCharge &&
              selectedArea?.toLowerCase() !== "other" ? (
                <>
                  <Input
                    readOnly
                    disabled
                    value={selectedAreaOption?.price ?? ""}
                    placeholder={t("deliveryChargeFromCard")}
                    className="h-9 text-sm bg-muted/40 ltr"
                    dir="ltr"
                  />
                  <p className="text-xs text-muted-foreground">{t("deliveryChargeCardOnly")}</p>
                </>
              ) : (
                <Input
                  {...register("deliveryCharge")}
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder={t("placeholders.deliveryCharge")}
                  className={cn(
                    "h-9 text-sm bg-card ltr",
                    errors.deliveryCharge && "border-destructive"
                  )}
                  dir="ltr"
                />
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

        {/* WS4b — Scan Delivery Invoice. Same upload pipeline as everything
            else (/chat/upload via useUploadChatMedia inside ImageUploadField);
            the returned mediaUrl travels as receiptUrl, which the create route
            already whitelists. Pending/failed uploads BLOCK submit — a vendor
            must retry or explicitly remove the photo, never silently lose it. */}
        <FormSection title={t("sections.invoice")}>
          <div className="max-w-xs">
            <ImageUploadField
              label={t("fields.invoice")}
              value={receiptUrl ?? null}
              onChange={(url) =>
                setValue("receiptUrl", url ?? undefined, { shouldValidate: false })
              }
              onUploadStateChange={setInvoiceState}
            />
          </div>
          <p className="text-xs text-muted-foreground">{t("invoiceHint")}</p>
          {invoiceState === "uploading" && (
            <p className="flex items-center gap-1.5 text-xs text-warning">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              {t("invoiceUploading")}
            </p>
          )}
          {invoiceState === "failed" && (
            <p className="flex items-center gap-1.5 text-xs text-destructive">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              {t("invoiceFailed")}
            </p>
          )}
        </FormSection>

        {/* Actions */}
        <div className="flex items-center justify-end gap-3 pt-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-9"
            onClick={() => router.push(`/${locale}/vendor/orders`)}
            disabled={isSubmitting}
          >
            {t("cancel")}
          </Button>
          <Button
            type="submit"
            size="sm"
            className="h-9 bg-primary text-primary-foreground hover:bg-primary/90 rounded-[var(--radius-pill)] min-w-[120px]"
            disabled={isSubmitting || branchesLoading || !!branchesError || invoiceBlocking}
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
    </div>
  );
}
