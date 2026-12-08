"use client";

import { useTranslations } from "next-intl";
import { Plus, Trash2 } from "lucide-react";
import { useFieldArray, useFormContext, type FieldPath } from "react-hook-form";
import { Button } from "@/components/ui/button/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { FormControl, FormField, FormItem, FormLabel } from "@/components/ui/form";
import type { VendorDetailsFormValues } from "@/validations/adminValidation";

// Delivery-pricing modes (Axis A, P1 + P2 + P3). Order matters for the Select list.
// P3.2 adds 'hybrid' (composite of base modes). Surge (P3.1) is a LAYER, not a mode.
const PRICING_MODES = ["flat", "zone_slab", "km", "weight", "hybrid"] as const;
type PricingMode = (typeof PRICING_MODES)[number];

// P3.2 — the base sub-modes a hybrid component may use. 'hybrid' is EXCLUDED (no
// recursion) — a component is always a leaf mode. Mirrors hybridComponentSchema.mode.
const HYBRID_COMPONENT_MODES = ["flat", "zone_slab", "km", "weight"] as const;
type HybridComponentMode = (typeof HYBRID_COMPONENT_MODES)[number];

// P3.1 — weekday indices for the surge-window day picker. 0=Sun..6=Sat to match the
// backend's getDay() semantics (in TENANT_TZ Asia/Karachi). Labels are translated via
// admin.addVendor.pricing.surge.weekdays.<n>. Stored on the form as number[] (the
// ToggleGroup works in strings, mapped at the value/onChange boundary).
const SURGE_WEEKDAYS = [0, 1, 2, 3, 4, 5, 6] as const;

// The 3 canonical vehicle classes (understanding.md §6.2). Fixed rows in the
// optional per-class override editor; string-keyed to stay aligned with the
// free-text rider.vehicleType (unknown class → base package at compute).
const VEHICLE_CLASSES = ["motorbike", "car", "van"] as const;
type VehicleClass = (typeof VEHICLE_CLASSES)[number];

// Zod emits short stable error codes (not prose) so we can translate them here.
// The shared FormMessage renders error.message raw, so for the conditional pricing
// fields we render our own translated paragraph via these codes (mapped through t())
// instead of relying on the auto-rendered raw string.
const ERROR_CODES = [
  "required",
  "maxLtMin",
  "toLtFrom",
  "slabsRequired",
  "tiersRequired",
  "toLtFromKg",
  "markupTooHigh",
  // P3 codes (hybrid + surge).
  "componentsRequired",
  "multiplierTooLow",
  "toHourLtFromHour",
] as const;
type ErrorCode = (typeof ERROR_CODES)[number];

// Field paths typed against the vendor form. The pricing package lives on
// vendorDetailsSchema, which addVendorSchema extends — so a single concrete type
// covers BOTH the add and edit pages. Reading the form from context (both pages
// wrap their form in <Form {...form}> = FormProvider) avoids RHF's invariant
// Control generics fighting across the two form value types.
type VendorPath = FieldPath<VendorDetailsFormValues>;

/**
 * Delivery Pricing section for the vendor add/edit forms (Axis A — pricing
 * engine, P1). Renders a mode selector that reveals the right params:
 *   flat → single amount · km → base+perKm+min+max · zone_slab → repeatable slabs.
 * Consumes the enclosing react-hook-form via context; no props needed.
 */
export function VendorPricingSection() {
  const t = useTranslations("admin.addVendor.pricing");
  const tSection = useTranslations("admin.addVendor.sections");

  const form = useFormContext<VendorDetailsFormValues>();
  const { control, watch, getFieldState, formState } = form;

  const { fields, append, remove } = useFieldArray({
    control,
    name: "pricingPackage.slabs",
  });

  // P2.3 — weight tiers repeater (parallel to the slabs repeater above).
  const {
    fields: tierFields,
    append: appendTier,
    remove: removeTier,
  } = useFieldArray({
    control,
    name: "pricingPackage.tiers",
  });

  // P3.1 — surge windows repeater (parallel to the slabs repeater). Each row is a
  // {days?, fromHour, toHour, multiplier} time bucket; shown for any concrete mode.
  const {
    fields: windowFields,
    append: appendWindow,
    remove: removeWindow,
  } = useFieldArray({
    control,
    name: "pricingPackage.surge.windows",
  });

  // P3.2 — hybrid components repeater. Each row is a base sub-package with its own
  // mode + params. Only consumed when mode==='hybrid'.
  const {
    fields: componentFields,
    append: appendComponent,
    remove: removeComponent,
  } = useFieldArray({
    control,
    name: "pricingPackage.components",
  });

  const mode = watch("pricingPackage.mode") as PricingMode | undefined;

  // Translate a Zod error message-code to a localized string. Unknown / prose
  // messages (none expected here) fall through to the generic "required" copy.
  function tError(message: unknown): string | undefined {
    if (typeof message !== "string" || message.length === 0) return undefined;
    return (ERROR_CODES as readonly string[]).includes(message)
      ? t(`errors.${message as ErrorCode}`)
      : t("errors.required");
  }

  // Read the Zod error (short code) for a nested pricing field, translated.
  function fieldError(name: VendorPath): string | undefined {
    const err = getFieldState(name, formState).error;
    return tError(err?.message);
  }

  // Empty/invalid number input → valueAsNumber is NaN. Coerce NaN → undefined so the
  // field stays optional() instead of failing as NaN (P1 review finding: markupPercent
  // rendered no error on focus-then-clear). Reused by every numeric input below.
  function numberChange(field: { onChange: (v: number | undefined) => void }) {
    return (e: React.ChangeEvent<HTMLInputElement>) => {
      const v = e.target.valueAsNumber;
      field.onChange(Number.isNaN(v) ? undefined : v);
    };
  }

  // Shared numeric input recipe (matches the commissionRate Input on this form):
  // empty → NaN → undefined (numberChange) so optional() passes, and value ?? "" to
  // stay controlled. The error is rendered TRANSLATED (Zod emits short codes), so we
  // do NOT use the auto <FormMessage> here (it would print the raw code).
  function numberField(name: VendorPath, labelKey: string, placeholderKey: string, step = 1) {
    const error = fieldError(name);
    return (
      <FormField
        control={control}
        name={name}
        render={({ field }) => (
          <FormItem>
            <FormLabel className="text-xs font-medium">{t(labelKey)}</FormLabel>
            <FormControl>
              <Input
                type="number"
                min={0}
                step={step}
                inputMode="decimal"
                dir="ltr"
                placeholder={t(placeholderKey)}
                className="bg-background ltr"
                value={(field.value as number | undefined) ?? ""}
                onChange={numberChange(field)}
              />
            </FormControl>
            {error && <p className="text-destructive text-xs">{error}</p>}
          </FormItem>
        )}
      />
    );
  }

  const slabsError = fieldError("pricingPackage.slabs");
  const tiersError = fieldError("pricingPackage.tiers");
  // P3.2 — array-level "add at least one component" error (componentsRequired).
  const componentsError = fieldError("pricingPackage.components");

  // Per-vehicle-class (P2.1) override inputs, scoped to the params the selected mode
  // uses: flat → flat; km → base + perKm; zone_slab/weight override the base tier
  // table (edited in the main repeater), so only the cross-mode `flat` fallback is
  // exposed here. Each input writes pricingPackage.vehicleOverrides.<class>.<param>;
  // left blank it falls back to the base package at compute.
  function vehicleOverrideFields(cls: VehicleClass) {
    const prefix = `pricingPackage.vehicleOverrides.${cls}` as const;
    if (mode === "km") {
      return (
        <>
          {numberField(`${prefix}.base` as VendorPath, "fields.base", "placeholders.base", 0.01)}
          {numberField(`${prefix}.perKm` as VendorPath, "fields.perKm", "placeholders.perKm", 0.01)}
        </>
      );
    }
    // flat | zone_slab | weight → expose the single flat override (the simple
    // per-class fixed charge). Slab/tier-level per-class overrides are out of the
    // thin-layer scope for the form.
    return numberField(`${prefix}.flat` as VendorPath, "fields.flat", "placeholders.flat", 0.01);
  }

  return (
    <Card className="gap-0 py-0">
      <CardHeader className="px-5 py-4 border-b border-border">
        <CardTitle className="text-sm font-semibold">{tSection("pricing")}</CardTitle>
      </CardHeader>
      <CardContent className="p-5 space-y-4">
        {/* Mode selector */}
        <FormField
          control={control}
          name="pricingPackage.mode"
          render={({ field }) => (
            <FormItem className="max-w-xs">
              <FormLabel className="text-xs font-medium">{t("mode")}</FormLabel>
              <Select
                onValueChange={field.onChange}
                value={(field.value as string | undefined) ?? ""}
              >
                <FormControl>
                  <SelectTrigger className="bg-background">
                    <SelectValue placeholder={t("modePlaceholder")} />
                  </SelectTrigger>
                </FormControl>
                <SelectContent>
                  {PRICING_MODES.map((k) => (
                    <SelectItem key={k} value={k}>
                      {t(`modes.${k}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormItem>
          )}
        />

        {/* Flat — single distance-independent price */}
        {mode === "flat" && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {numberField("pricingPackage.flat", "fields.flat", "placeholders.flat", 0.01)}
          </div>
        )}

        {/* KM — base + perKm × distance, clamped [min, max].
            The cross-field max>=min error is attached to `max` via superRefine and
            rendered by numberField. */}
        {mode === "km" && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {numberField("pricingPackage.base", "fields.base", "placeholders.base", 0.01)}
            {numberField("pricingPackage.perKm", "fields.perKm", "placeholders.perKm", 0.01)}
            {numberField("pricingPackage.min", "fields.min", "placeholders.min", 0.01)}
            {numberField("pricingPackage.max", "fields.max", "placeholders.max", 0.01)}
          </div>
        )}

        {/* Zone slab — repeatable {fromKm, toKm, price} rows; first match wins */}
        {mode === "zone_slab" && (
          <div className="space-y-3">
            {fields.map((row, index) => (
              <div key={row.id} className="flex items-end gap-2">
                <div className="grid flex-1 grid-cols-3 gap-2">
                  <FormField
                    control={control}
                    name={`pricingPackage.slabs.${index}.fromKm`}
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="text-xs font-medium">{t("slab.from")}</FormLabel>
                        <FormControl>
                          <Input
                            type="number"
                            min={0}
                            step={0.1}
                            inputMode="decimal"
                            dir="ltr"
                            className="bg-background ltr"
                            value={(field.value as number | undefined) ?? ""}
                            onChange={(e) => field.onChange(e.target.valueAsNumber)}
                          />
                        </FormControl>
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={control}
                    name={`pricingPackage.slabs.${index}.toKm`}
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="text-xs font-medium">{t("slab.to")}</FormLabel>
                        <FormControl>
                          <Input
                            type="number"
                            min={0}
                            step={0.1}
                            inputMode="decimal"
                            dir="ltr"
                            className="bg-background ltr"
                            value={(field.value as number | undefined) ?? ""}
                            onChange={(e) => field.onChange(e.target.valueAsNumber)}
                          />
                        </FormControl>
                        {/* toKm>=fromKm error (translated short code). */}
                        {fieldError(`pricingPackage.slabs.${index}.toKm`) && (
                          <p className="text-destructive text-xs">
                            {fieldError(`pricingPackage.slabs.${index}.toKm`)}
                          </p>
                        )}
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={control}
                    name={`pricingPackage.slabs.${index}.price`}
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="text-xs font-medium">{t("slab.price")}</FormLabel>
                        <FormControl>
                          <Input
                            type="number"
                            min={0}
                            step={0.01}
                            inputMode="decimal"
                            dir="ltr"
                            placeholder={t("placeholders.amount")}
                            className="bg-background ltr"
                            value={(field.value as number | undefined) ?? ""}
                            onChange={(e) => field.onChange(e.target.valueAsNumber)}
                          />
                        </FormControl>
                      </FormItem>
                    )}
                  />
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => remove(index)}
                  className="h-9 w-9 shrink-0 text-muted-foreground hover:text-destructive"
                  aria-label={t("removeSlab")}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))}

            {slabsError && <p className="text-destructive text-xs">{slabsError}</p>}

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => append({ fromKm: 0, toKm: 0, price: 0 })}
              className="gap-2 rounded-[var(--radius-pill)] text-xs border-primary text-primary hover:bg-primary/10"
            >
              <Plus className="h-3.5 w-3.5" />
              {t("addSlab")}
            </Button>
          </div>
        )}

        {/* Weight (P2.3) — repeatable {fromKg, toKg, price} buckets; first match wins.
            Mirrors the zone_slab repeater exactly but keyed on kilograms. */}
        {mode === "weight" && (
          <div className="space-y-3">
            {tierFields.map((row, index) => (
              <div key={row.id} className="flex items-end gap-2">
                <div className="grid flex-1 grid-cols-3 gap-2">
                  <FormField
                    control={control}
                    name={`pricingPackage.tiers.${index}.fromKg`}
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="text-xs font-medium">{t("fields.fromKg")}</FormLabel>
                        <FormControl>
                          <Input
                            type="number"
                            min={0}
                            step={0.1}
                            inputMode="decimal"
                            dir="ltr"
                            className="bg-background ltr"
                            value={(field.value as number | undefined) ?? ""}
                            onChange={numberChange(field)}
                          />
                        </FormControl>
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={control}
                    name={`pricingPackage.tiers.${index}.toKg`}
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="text-xs font-medium">{t("fields.toKg")}</FormLabel>
                        <FormControl>
                          <Input
                            type="number"
                            min={0}
                            step={0.1}
                            inputMode="decimal"
                            dir="ltr"
                            className="bg-background ltr"
                            value={(field.value as number | undefined) ?? ""}
                            onChange={numberChange(field)}
                          />
                        </FormControl>
                        {/* toKg>=fromKg error (translated short code). */}
                        {fieldError(`pricingPackage.tiers.${index}.toKg`) && (
                          <p className="text-destructive text-xs">
                            {fieldError(`pricingPackage.tiers.${index}.toKg`)}
                          </p>
                        )}
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={control}
                    name={`pricingPackage.tiers.${index}.price`}
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="text-xs font-medium">
                          {t("fields.tierPrice")}
                        </FormLabel>
                        <FormControl>
                          <Input
                            type="number"
                            min={0}
                            step={0.01}
                            inputMode="decimal"
                            dir="ltr"
                            placeholder={t("placeholders.amount")}
                            className="bg-background ltr"
                            value={(field.value as number | undefined) ?? ""}
                            onChange={numberChange(field)}
                          />
                        </FormControl>
                      </FormItem>
                    )}
                  />
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => removeTier(index)}
                  className="h-9 w-9 shrink-0 text-muted-foreground hover:text-destructive"
                  aria-label={t("removeTier")}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))}

            {tiersError && <p className="text-destructive text-xs">{tiersError}</p>}

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => appendTier({ fromKg: 0, toKg: 0, price: 0 })}
              className="gap-2 rounded-[var(--radius-pill)] text-xs border-primary text-primary hover:bg-primary/10"
            >
              <Plus className="h-3.5 w-3.5" />
              {t("addTier")}
            </Button>
          </div>
        )}

        {/* Hybrid (P3.2) — composite of base sub-packages. Each component carries its
            own mode + params; the backend computes each, drops can't-compute ones, then
            combines (sum|max) and clamps by the top-level [min,max]. Surge + markup +
            vehicleOverrides layer ONCE on the combined result (NOT per component). */}
        {mode === "hybrid" && (
          <div className="space-y-3 rounded-[var(--radius)] border border-border bg-muted/10 p-4">
            <div className="space-y-1">
              <p className="text-xs font-semibold text-foreground">{t("hybrid.title")}</p>
              <p className="text-muted-foreground text-xs">{t("hybrid.hint")}</p>
            </div>

            {/* Combine strategy (sum default | max) + clamp [min,max] on the total. */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <FormField
                control={control}
                name="pricingPackage.combine"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-xs font-medium">{t("hybrid.combine")}</FormLabel>
                    <Select
                      onValueChange={field.onChange}
                      value={(field.value as string | undefined) ?? ""}
                    >
                      <FormControl>
                        <SelectTrigger className="bg-background">
                          <SelectValue placeholder={t("hybrid.combineSum")} />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="sum">{t("hybrid.combineSum")}</SelectItem>
                        <SelectItem value="max">{t("hybrid.combineMax")}</SelectItem>
                      </SelectContent>
                    </Select>
                  </FormItem>
                )}
              />
              {numberField("pricingPackage.min", "fields.min", "placeholders.min", 0.01)}
              {numberField("pricingPackage.max", "fields.max", "placeholders.max", 0.01)}
            </div>

            {/* Component rows — each owns its own slab/tier field arrays (hooks can't run
                in a loop), so each row is a self-contained child reading the shared form. */}
            <div className="space-y-3">
              {componentFields.map((row, index) => (
                <HybridComponentRow
                  key={row.id}
                  index={index}
                  onRemove={() => removeComponent(index)}
                />
              ))}
            </div>

            {componentsError && <p className="text-destructive text-xs">{componentsError}</p>}

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => appendComponent({ mode: "flat", flat: 0 })}
              className="gap-2 rounded-[var(--radius-pill)] text-xs border-primary text-primary hover:bg-primary/10"
            >
              <Plus className="h-3.5 w-3.5" />
              {t("hybrid.addComponent")}
            </Button>
          </div>
        )}

        {/* Vehicle-Type rates (P2.1) — thin OPTIONAL per-class override of the base
            package. One numeric row per canonical class (motorbike/car/van), showing
            the params relevant to the selected mode. Blank → use the base rate.
            Shown for every concrete mode (overrides ride alongside any mode). */}
        {mode && (
          <div className="space-y-3 rounded-[var(--radius)] border border-border bg-muted/10 p-4">
            <div className="space-y-1">
              <p className="text-xs font-semibold text-foreground">{t("vehicle.title")}</p>
              <p className="text-muted-foreground text-xs">{t("vehicle.hint")}</p>
            </div>
            <div className="space-y-3">
              {VEHICLE_CLASSES.map((cls) => (
                <div key={cls} className="space-y-1.5">
                  <p className="text-xs font-medium text-foreground">{t(`vehicle.${cls}`)}</p>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {vehicleOverrideFields(cls)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Customer markup (P2.2) — now WIRED: customer pays base*(1+markupPercent/100);
            the rider still earns the base. RAW PERCENT (20 = 20%). numberField renders
            the markupTooHigh error code translated. */}
        {mode && (
          <div className="max-w-xs space-y-1.5">
            {numberField(
              "pricingPackage.markupPercent",
              "fields.markupPercent",
              "placeholders.amount",
              0.1
            )}
            <p className="text-muted-foreground text-xs">{t("markupHint")}</p>
          </div>
        )}

        {/* Surge pricing (P3.1) — OPTIONAL layer on ANY mode. Time windows raise the
            delivery price during peak hours (the extra goes to the rider as a peak
            incentive; the vendor's take is unchanged). A manualMultiplier admin override
            WINS over the windows when set. Shown for every concrete mode. */}
        {mode && (
          <div className="space-y-3 rounded-[var(--radius)] border border-border bg-muted/10 p-4">
            <div className="space-y-1">
              <p className="text-xs font-semibold text-foreground">{t("surge.title")}</p>
              <p className="text-muted-foreground text-xs">{t("surge.hint")}</p>
            </div>

            {/* Window rows — {days?, fromHour, toHour, multiplier}; first match wins. */}
            <div className="space-y-3">
              {windowFields.map((row, index) => {
                const prefix = `pricingPackage.surge.windows.${index}` as const;
                const toHourError = fieldError(`${prefix}.toHour` as VendorPath);
                const multiplierError = fieldError(`${prefix}.multiplier` as VendorPath);
                return (
                  <div
                    key={row.id}
                    className="space-y-2 rounded-[var(--radius)] border border-border bg-background p-3"
                  >
                    <div className="flex items-end gap-2">
                      <div className="grid flex-1 grid-cols-3 gap-2">
                        {numberField(
                          `${prefix}.fromHour` as VendorPath,
                          "surge.fromHour",
                          "surge.hourPlaceholder",
                          1
                        )}
                        {numberField(
                          `${prefix}.toHour` as VendorPath,
                          "surge.toHour",
                          "surge.hourPlaceholder",
                          1
                        )}
                        {numberField(
                          `${prefix}.multiplier` as VendorPath,
                          "surge.multiplier",
                          "surge.multiplierPlaceholder",
                          0.1
                        )}
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => removeWindow(index)}
                        className="h-9 w-9 shrink-0 text-muted-foreground hover:text-destructive"
                        aria-label={t("surge.removeWindow")}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>

                    {/* Days multi-pick (optional). Absent/empty → every day. The
                        ToggleGroup works in strings; we map to/from number[]. */}
                    <FormField
                      control={control}
                      name={`${prefix}.days` as VendorPath}
                      render={({ field }) => {
                        const selected = (Array.isArray(field.value) ? field.value : []).map(
                          String
                        );
                        return (
                          <FormItem>
                            <FormLabel className="text-xs font-medium">{t("surge.days")}</FormLabel>
                            <FormControl>
                              <ToggleGroup
                                type="multiple"
                                dir="ltr"
                                variant="outline"
                                size="sm"
                                value={selected}
                                onValueChange={(vals: string[]) =>
                                  field.onChange(
                                    vals.length === 0 ? undefined : vals.map((s) => Number(s))
                                  )
                                }
                                className="flex-wrap"
                              >
                                {SURGE_WEEKDAYS.map((d) => (
                                  <ToggleGroupItem
                                    key={d}
                                    value={String(d)}
                                    aria-label={t(`surge.weekdays.${d}`)}
                                    className="px-2 text-xs"
                                  >
                                    {t(`surge.weekdays.${d}`)}
                                  </ToggleGroupItem>
                                ))}
                              </ToggleGroup>
                            </FormControl>
                          </FormItem>
                        );
                      }}
                    />

                    {toHourError && <p className="text-destructive text-xs">{toHourError}</p>}
                    {multiplierError && (
                      <p className="text-destructive text-xs">{multiplierError}</p>
                    )}
                  </div>
                );
              })}
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => appendWindow({ fromHour: 0, toHour: 1, multiplier: 1 })}
              className="gap-2 rounded-[var(--radius-pill)] text-xs border-primary text-primary hover:bg-primary/10"
            >
              <Plus className="h-3.5 w-3.5" />
              {t("surge.addWindow")}
            </Button>

            {/* Manual override — when set, WINS over all windows. */}
            <div className="max-w-xs space-y-1.5">
              {numberField(
                "pricingPackage.surge.manualMultiplier",
                "surge.manualMultiplier",
                "surge.multiplierPlaceholder",
                0.1
              )}
              <p className="text-muted-foreground text-xs">{t("surge.manualHint")}</p>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

/**
 * One hybrid component row (P3.2). A self-contained base sub-package editor: a sub-mode
 * Select that reveals that mode's params (flat → flat · km → base+perKm+min+max ·
 * zone_slab → repeatable slabs · weight → repeatable tiers). Extracted into its own
 * component because each row needs its OWN slab/tier useFieldArray (hooks cannot run in
 * a `.map` loop). Reads the shared vendor form via context — no props beyond the row
 * index + a remove callback. Component params carry NO surge / markup / vehicleOverrides
 * (those layer once on the combined result), matching hybridComponentSchema.
 */
function HybridComponentRow({ index, onRemove }: { index: number; onRemove: () => void }) {
  const t = useTranslations("admin.addVendor.pricing");
  const { control, watch, getFieldState, formState } = useFormContext<VendorDetailsFormValues>();

  const base = `pricingPackage.components.${index}` as const;
  const cMode = watch(`${base}.mode` as VendorPath) as HybridComponentMode | undefined;

  const {
    fields: slabFields,
    append: appendSlab,
    remove: removeSlab,
  } = useFieldArray({ control, name: `pricingPackage.components.${index}.slabs` as const });

  const {
    fields: tierFields,
    append: appendTier,
    remove: removeTier,
  } = useFieldArray({ control, name: `pricingPackage.components.${index}.tiers` as const });

  function tError(message: unknown): string | undefined {
    if (typeof message !== "string" || message.length === 0) return undefined;
    return (ERROR_CODES as readonly string[]).includes(message)
      ? t(`errors.${message as ErrorCode}`)
      : t("errors.required");
  }
  function fieldError(name: VendorPath): string | undefined {
    return tError(getFieldState(name, formState).error?.message);
  }

  // Local numeric input recipe — same NaN→undefined + controlled value rules as the
  // parent's numberField, but scoped to a component path (reads control from context).
  function numberField(name: VendorPath, labelKey: string, placeholderKey: string, step = 1) {
    const error = fieldError(name);
    return (
      <FormField
        control={control}
        name={name}
        render={({ field }) => (
          <FormItem>
            <FormLabel className="text-xs font-medium">{t(labelKey)}</FormLabel>
            <FormControl>
              <Input
                type="number"
                min={0}
                step={step}
                inputMode="decimal"
                dir="ltr"
                placeholder={t(placeholderKey)}
                className="bg-background ltr"
                value={(field.value as number | undefined) ?? ""}
                onChange={(e) => {
                  const v = e.target.valueAsNumber;
                  field.onChange(Number.isNaN(v) ? undefined : v);
                }}
              />
            </FormControl>
            {error && <p className="text-destructive text-xs">{error}</p>}
          </FormItem>
        )}
      />
    );
  }

  const slabsError = fieldError(`${base}.slabs` as VendorPath);
  const tiersError = fieldError(`${base}.tiers` as VendorPath);

  return (
    <div className="space-y-3 rounded-[var(--radius)] border border-border bg-background p-3">
      <div className="flex items-start justify-between gap-2">
        {/* Component sub-mode selector (leaf modes only — no 'hybrid'). */}
        <FormField
          control={control}
          name={`${base}.mode` as VendorPath}
          render={({ field }) => (
            <FormItem className="flex-1 max-w-xs">
              <FormLabel className="text-xs font-medium">{t("hybrid.componentMode")}</FormLabel>
              <Select
                onValueChange={field.onChange}
                value={(field.value as string | undefined) ?? ""}
              >
                <FormControl>
                  <SelectTrigger className="bg-background">
                    <SelectValue placeholder={t("modePlaceholder")} />
                  </SelectTrigger>
                </FormControl>
                <SelectContent>
                  {HYBRID_COMPONENT_MODES.map((k) => (
                    <SelectItem key={k} value={k}>
                      {t(`modes.${k}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormItem>
          )}
        />
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={onRemove}
          className="mt-5 h-9 w-9 shrink-0 text-muted-foreground hover:text-destructive"
          aria-label={t("hybrid.removeComponent")}
        >
          <Trash2 className="h-4 w-4" />
        </Button>
      </div>

      {/* Flat */}
      {cMode === "flat" && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {numberField(`${base}.flat` as VendorPath, "fields.flat", "placeholders.flat", 0.01)}
        </div>
      )}

      {/* KM — base + perKm × distance, clamped [min, max]. */}
      {cMode === "km" && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {numberField(`${base}.base` as VendorPath, "fields.base", "placeholders.base", 0.01)}
          {numberField(`${base}.perKm` as VendorPath, "fields.perKm", "placeholders.perKm", 0.01)}
          {numberField(`${base}.min` as VendorPath, "fields.min", "placeholders.min", 0.01)}
          {numberField(`${base}.max` as VendorPath, "fields.max", "placeholders.max", 0.01)}
        </div>
      )}

      {/* Zone slab — repeatable {fromKm, toKm, price} rows. */}
      {cMode === "zone_slab" && (
        <div className="space-y-2">
          {slabFields.map((row, j) => (
            <div key={row.id} className="flex items-end gap-2">
              <div className="grid flex-1 grid-cols-3 gap-2">
                {numberField(
                  `${base}.slabs.${j}.fromKm` as VendorPath,
                  "slab.from",
                  "placeholders.amount",
                  0.1
                )}
                {numberField(
                  `${base}.slabs.${j}.toKm` as VendorPath,
                  "slab.to",
                  "placeholders.amount",
                  0.1
                )}
                {numberField(
                  `${base}.slabs.${j}.price` as VendorPath,
                  "slab.price",
                  "placeholders.amount",
                  0.01
                )}
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => removeSlab(j)}
                className="h-9 w-9 shrink-0 text-muted-foreground hover:text-destructive"
                aria-label={t("removeSlab")}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))}
          {slabsError && <p className="text-destructive text-xs">{slabsError}</p>}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => appendSlab({ fromKm: 0, toKm: 0, price: 0 })}
            className="gap-2 rounded-[var(--radius-pill)] text-xs border-primary text-primary hover:bg-primary/10"
          >
            <Plus className="h-3.5 w-3.5" />
            {t("addSlab")}
          </Button>
        </div>
      )}

      {/* Weight — repeatable {fromKg, toKg, price} buckets. */}
      {cMode === "weight" && (
        <div className="space-y-2">
          {tierFields.map((row, j) => (
            <div key={row.id} className="flex items-end gap-2">
              <div className="grid flex-1 grid-cols-3 gap-2">
                {numberField(
                  `${base}.tiers.${j}.fromKg` as VendorPath,
                  "fields.fromKg",
                  "placeholders.amount",
                  0.1
                )}
                {numberField(
                  `${base}.tiers.${j}.toKg` as VendorPath,
                  "fields.toKg",
                  "placeholders.amount",
                  0.1
                )}
                {numberField(
                  `${base}.tiers.${j}.price` as VendorPath,
                  "fields.tierPrice",
                  "placeholders.amount",
                  0.01
                )}
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => removeTier(j)}
                className="h-9 w-9 shrink-0 text-muted-foreground hover:text-destructive"
                aria-label={t("removeTier")}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))}
          {tiersError && <p className="text-destructive text-xs">{tiersError}</p>}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => appendTier({ fromKg: 0, toKg: 0, price: 0 })}
            className="gap-2 rounded-[var(--radius-pill)] text-xs border-primary text-primary hover:bg-primary/10"
          >
            <Plus className="h-3.5 w-3.5" />
            {t("addTier")}
          </Button>
        </div>
      )}
    </div>
  );
}
