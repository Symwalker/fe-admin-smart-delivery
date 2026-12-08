"use client";

import { use, useEffect } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useForm, type FieldErrors, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { ArrowLeft, MapPin } from "lucide-react";
import { ImageUploadField } from "@/components/shared/image-upload-field";
import { Button } from "@/components/ui/button/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Breadcrumbs } from "@/components/shared/breadcrumbs";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import {
  editVendorSchema,
  BILLING_MODELS,
  type BillingModel,
  type EditVendorFormValues,
  SELECTABLE_WALLET_TYPES,
  isWalletTypeEnabled,
} from "@/validations/adminValidation";
import { PasswordInput } from "@/components/ui/password-input";
import { VendorPricingSection } from "@/components/shared/vendor-pricing-section";
import { VendorAreaRatesSection } from "@/components/shared/vendor-area-rates-section";
import { VendorIndoljSection } from "@/components/shared/vendor-indolj-section";
import { useSubflowLabels, useWalletTypeLabels } from "@/components/shared/order-badges";
import { PAYMENT_SUBFLOWS } from "@/lib/orders/order-display";
import { toCnic, toPkMobile } from "@/validations/field-contracts";
import { firstErrorMessage } from "@/lib/forms/first-error-message";
import { useVendorById, useUpdateVendor, useSetVendorPassword } from "@/hooks/use-foodgo";
import { formatTenantDate } from "@/lib/dates/tenant-time";

export default function EditVendorPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = use(params);
  const t = useTranslations("admin.addVendor");
  const tCommon = useTranslations("admin.common");
  const router = useRouter();
  // ONE shared vocabulary for the A/B/C letters (shared.subflow) — same source
  // the order tables read, so the wording cannot fork per page.
  const subflow = useSubflowLabels();
  const wallet = useWalletTypeLabels();

  const { data: vendor, isLoading, isError } = useVendorById(id);
  const updateVendor = useUpdateVendor();
  const setPassword = useSetVendorPassword();

  const form = useForm<EditVendorFormValues>({
    // Cast bridges the Zod-coerce input/output type gap (z.coerce.number() inputs
    // are `unknown`) — same pattern the branch + order forms use in this repo.
    resolver: zodResolver(editVendorSchema) as Resolver<EditVendorFormValues>,
    defaultValues: {
      name: "",
      ownerName: "",
      phone: "",
      email: "",
      address: "",
      cnic: "",
      password: "",
      defaultSubflow: undefined,
      billingModel: undefined,
      commissionRate: undefined,
      pricingPackage: undefined,
      logoUrl: null,
    },
  });

  // Populate form once vendor data loads
  useEffect(() => {
    if (vendor) {
      form.reset({
        name: vendor.name ?? "",
        ownerName: vendor.ownerName ?? "",
        // Normalise so a legacy/dashed value loads in the canonical form rather
        // than as something the field would immediately mark invalid.
        phone: toPkMobile(vendor.phone),
        email: vendor.email ?? "",
        address: vendor.address ?? "",
        cnic: toCnic(vendor.cnic),
        password: "",
        defaultSubflow: (vendor.defaultSubflow as "A" | "B" | "C") ?? undefined,
        billingModel: (vendor.billingModel as BillingModel) ?? undefined,
        // Stored as a FRACTION (0.14) but the field is labelled "%", so show 14.
        commissionRate:
          typeof vendor.commissionRate === "number"
            ? Math.round(vendor.commissionRate * 10000) / 100
            : undefined,
        // Legacy vendors have pricingPackage === null → section opens blank.
        pricingPackage: vendor.pricingPackage ?? undefined,
        logoUrl: vendor.logoUrl ?? null,
      });
    }
  }, [vendor, form]);

  const breadcrumbItems = [
    { title: t("breadcrumb.dashboard"), link: `/${locale}/admin` },
    { title: t("breadcrumb.allVendors"), link: `/${locale}/admin/vendors` },
    { title: vendor?.name ?? id, link: `/${locale}/admin/vendors/${id}` },
    { title: t("breadcrumb.edit"), link: `/${locale}/admin/vendors/${id}/edit` },
  ];

  // Submit the vendor edit. `force` re-runs the same payload with the sibling
  // forcePricingChange flag to bypass the backend once-per-calendar-month pricing
  // rate-limit (P2.4) — only offered after a 409 PRICING_RATE_LIMITED.
  //
  // `password` is deliberately NOT part of this body. PATCH /admin/vendors/:id
  // is additionalProperties:false against VENDOR_BODY_PROPERTIES, which has no
  // password key, so including it would 400 the whole profile save. It goes to
  // its own endpoint after the profile write succeeds.
  function submitVendor({ password, ...values }: EditVendorFormValues, force = false) {
    updateVendor.mutate(
      { id, ...values, ...(force ? { forcePricingChange: true } : {}) },
      {
        onSuccess: async () => {
          // Set when the password changed but the session store could not be
          // reached — the vendor may still be signed in on their current
          // device. Same reasoning as the error branch below: the profile and
          // the credential both landed, so the operator must not be sent back
          // to redo the edit; they just have to be told plainly what did NOT
          // happen, because "Vendor saved successfully." reads as "locked out".
          let revokeIncomplete: { revoked: number } | null = null;
          if (password && password.length >= 6) {
            try {
              const res = await setPassword.mutateAsync({ id, password });
              // `undefined` = an older backend that does not report revocation;
              // that stays on the unchanged success path.
              if (res?.sessionsRevocationComplete === false) {
                revokeIncomplete = { revoked: res.sessionsRevoked ?? 0 };
              }
            } catch (err: unknown) {
              // The profile DID save; only the credential failed. Say exactly
              // that rather than a blanket "failed to save vendor", which would
              // send the operator back to redo an edit that already landed.
              const msg = (err as { response?: { data?: { message?: string } } })?.response?.data
                ?.message;
              toast.error(t("passwordError"), msg ? { description: msg } : undefined);
              return;
            }
          }
          if (revokeIncomplete) {
            toast.warning(t("passwordRevokeIncomplete"), {
              description: t("passwordRevokeIncompleteHelp", { revoked: revokeIncomplete.revoked }),
            });
          } else {
            toast.success(t("success"));
          }
          router.push(`/${locale}/admin/vendors/${id}`);
        },
        onError: (err: unknown) => {
          const res = (
            err as {
              response?: { status?: number; data?: { code?: string; nextAllowedAt?: string } };
            }
          )?.response;
          // Once/month pricing gate: surface the translated rate-limit message and
          // offer a force-override that re-submits with forcePricingChange:true.
          if (res?.status === 409 && res?.data?.code === "PRICING_RATE_LIMITED" && !force) {
            const nextAt = res.data?.nextAllowedAt
              ? formatTenantDate(res.data.nextAllowedAt, { locale })
              : undefined;
            const message = nextAt
              ? `${t("pricing.rateLimit")} ${t("pricing.rateLimitNext", { date: nextAt })}`
              : t("pricing.rateLimit");
            toast.error(message, {
              action: {
                label: t("pricing.forceOverride"),
                onClick: () => {
                  if (window.confirm(t("pricing.forceOverrideConfirm"))) {
                    // Carry `password` back in — `values` here is the destructured
                    // rest, so retrying with it alone would silently drop a
                    // password change the operator had typed.
                    submitVendor({ ...values, password }, true);
                  }
                },
              },
            });
            return;
          }
          const msg = (err as { response?: { data?: { message?: string } } })?.response?.data
            ?.message;
          toast.error(t("error"), msg ? { description: msg } : undefined);
        },
      }
    );
  }

  async function onSubmit(values: EditVendorFormValues) {
    // Convert the "%" the admin typed back to the fraction the column stores.
    submitVendor({
      ...values,
      // 13 bare digits, or omitted entirely — never an empty string, which
      // would blank a stored CNIC on an unrelated edit.
      cnic: toCnic(values.cnic) || undefined,
      commissionRate:
        typeof values.commissionRate === "number"
          ? values.commissionRate / 100
          : values.commissionRate,
    });
  }

  /// Without this, handleSubmit swallowed an invalid form entirely: no request,
  /// no toast, no highlight — the Save button simply did nothing. Scan
  /// depth-first so a nested failure (e.g. `pricingPackage.mode`, whose parent
  /// carries no message of its own) is named rather than silently dropped.
  function onInvalid(errors: FieldErrors<EditVendorFormValues>) {
    toast.error(t("error"), {
      description: firstErrorMessage(errors) ?? tCommon("checkFields"),
    });
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-20 text-muted-foreground">
        {tCommon("loading")}
      </div>
    );
  }

  // A failed load must NEVER fall through to the form. Without this guard an
  // expired session (the backend 500s with "Authentication error", so the 401
  // redirect never fires) rendered every field EMPTY over a live vendor — an
  // admin who didn't notice could save blanks over real data. An error page is
  // the only safe rendering when there is nothing to edit.
  if (isError || !vendor) {
    return (
      <div className="flex flex-col items-center justify-center gap-4 py-20">
        <p className="text-sm text-destructive">{tCommon("error")}</p>
        <Button
          variant="outline"
          onClick={() => router.back()}
          className="rounded-[var(--radius-pill)] px-6"
        >
          {tCommon("back")}
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-5 max-w-3xl">
      {/* Breadcrumb + back */}
      <div className="flex items-center gap-3">
        <Button
          variant="ghost"
          size="icon"
          onClick={() => router.back()}
          className="h-8 w-8 shrink-0"
          aria-label={tCommon("back")}
        >
          <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
        </Button>
        <Breadcrumbs items={breadcrumbItems} />
      </div>

      <h1 className="text-xl font-bold text-foreground">{t("titleEdit")}</h1>

      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit, onInvalid)} className="space-y-5">
          {/* Vendor Details */}
          <Card className="gap-0 py-0">
            <CardHeader className="px-5 py-4 border-b border-border">
              <CardTitle className="text-sm font-semibold">{t("sections.details")}</CardTitle>
            </CardHeader>
            <CardContent className="p-5 space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormField
                  control={form.control}
                  name="name"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs font-medium">{t("fields.name")}</FormLabel>
                      <FormControl>
                        <Input
                          placeholder={t("placeholders.name")}
                          className="bg-background"
                          {...field}
                        />
                      </FormControl>
                      <FormMessage className="text-xs" />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="ownerName"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs font-medium">{t("fields.ownerName")}</FormLabel>
                      <FormControl>
                        <Input
                          placeholder={t("placeholders.ownerName")}
                          className="bg-background"
                          {...field}
                        />
                      </FormControl>
                      <FormMessage className="text-xs" />
                    </FormItem>
                  )}
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormField
                  control={form.control}
                  name="phone"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs font-medium">{t("fields.phone")}</FormLabel>
                      <FormControl>
                        <Input
                          type="tel"
                          inputMode="numeric"
                          maxLength={11}
                          placeholder={t("placeholders.phone")}
                          className="bg-background"
                          {...field}
                        />
                      </FormControl>
                      <FormMessage className="text-xs" />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="email"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs font-medium">{t("fields.email")}</FormLabel>
                      <FormControl>
                        <Input
                          placeholder={t("placeholders.email")}
                          type="email"
                          className="bg-background"
                          {...field}
                        />
                      </FormControl>
                      <FormMessage className="text-xs" />
                    </FormItem>
                  )}
                />
              </div>

              {/* Owner CNIC — 13 digits, bare or dashed. maxLength 15 fits
                  the dashed form (12345-1234567-1); 13 would truncate it. */}
              <div className="sm:max-w-[50%]">
                <FormField
                  control={form.control}
                  name="cnic"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs font-medium">{t("fields.cnic")}</FormLabel>
                      <FormControl>
                        <Input
                          inputMode="numeric"
                          maxLength={15}
                          placeholder={t("placeholders.cnic")}
                          className="bg-background"
                          {...field}
                          value={field.value ?? ""}
                        />
                      </FormControl>
                      <FormMessage className="text-xs" />
                    </FormItem>
                  )}
                />
              </div>

              {/* Login password. The edit form had NO password input at all —
                  PasswordInput wasn't even imported — so a vendor's credential
                  could not be reset from the admin. Blank = unchanged; when
                  filled it goes to PATCH /admin/vendors/:id/password, never
                  into the profile body (which would 400). */}
              <div className="sm:max-w-[50%]">
                <FormField
                  control={form.control}
                  name="password"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs font-medium">{t("fields.password")}</FormLabel>
                      <FormControl>
                        <PasswordInput
                          placeholder={t("placeholders.passwordEdit")}
                          autoComplete="new-password"
                          className="bg-background"
                          {...field}
                          value={field.value ?? ""}
                        />
                      </FormControl>
                      <FormMessage className="text-xs" />
                    </FormItem>
                  )}
                />
              </div>

              <FormField
                control={form.control}
                name="address"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-xs font-medium">{t("fields.address")}</FormLabel>
                    <FormControl>
                      <Input
                        placeholder={t("placeholders.address")}
                        className="bg-background"
                        {...field}
                      />
                    </FormControl>
                    <FormMessage className="text-xs" />
                  </FormItem>
                )}
              />

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <FormField
                  control={form.control}
                  name="defaultSubflow"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs font-medium">
                        {t("fields.defaultSubflow")}
                      </FormLabel>
                      <Select onValueChange={field.onChange} value={field.value}>
                        <FormControl>
                          <SelectTrigger className="bg-background">
                            {/* Children override keeps the trigger to the short
                                label; the items carry the full description. */}
                            <SelectValue placeholder="—">
                              {field.value ? subflow.label(field.value) : null}
                            </SelectValue>
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {PAYMENT_SUBFLOWS.map((k) => (
                            <SelectItem key={k} value={k} textValue={subflow.label(k)}>
                              <span className="flex max-w-72 flex-col gap-0.5 py-0.5">
                                <span className="text-sm font-medium">{subflow.label(k)}</span>
                                <span className="text-xs text-muted-foreground whitespace-normal">
                                  {subflow.description(k)}
                                </span>
                              </span>
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage className="text-xs" />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="walletType"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs font-medium">{wallet.fieldLabel}</FormLabel>
                      <Select onValueChange={field.onChange} value={field.value}>
                        <FormControl>
                          <SelectTrigger className="bg-background">
                            {/* Short label on the trigger; the items carry the
                                full consequence of each choice. */}
                            <SelectValue placeholder="—">
                              {field.value ? wallet.label(field.value) : null}
                            </SelectValue>
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {/* Listed but not all choosable. The one whose ONLINE
                              fee path is not built yet stays VISIBLE and
                              disabled: hiding it would read as "unsupported"
                              when the backend supports it and its COD path is
                              tested — and a greyed row with a reason is how an
                              operator learns the choice is coming. Gate lives
                              in validations/adminValidation.ts. */}
                          {SELECTABLE_WALLET_TYPES.map((k) => {
                            const enabled = isWalletTypeEnabled(k);
                            return (
                              <SelectItem
                                key={k}
                                value={k}
                                disabled={!enabled}
                                textValue={wallet.label(k)}
                              >
                                <span className="flex max-w-72 flex-col gap-0.5 py-0.5">
                                  <span className="text-sm font-medium">
                                    {wallet.label(k)}
                                    {!enabled && (
                                      <span className="ms-2 text-xs font-normal text-muted-foreground">
                                        ({wallet.notAvailable})
                                      </span>
                                    )}
                                  </span>
                                  <span className="text-xs text-muted-foreground whitespace-normal">
                                    {wallet.description(k)}
                                  </span>
                                </span>
                              </SelectItem>
                            );
                          })}
                        </SelectContent>
                      </Select>

                      <FormMessage className="text-xs" />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="billingModel"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs font-medium">
                        {t("fields.billingModel")}
                      </FormLabel>
                      <Select onValueChange={field.onChange} value={field.value}>
                        <FormControl>
                          <SelectTrigger className="bg-background">
                            <SelectValue placeholder="—" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {BILLING_MODELS.map((k) => (
                            <SelectItem key={k} value={k}>
                              {t(`billingModels.${k}`)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage className="text-xs" />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="commissionRate"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs font-medium">
                        {t("fields.commissionRate")}
                      </FormLabel>
                      <FormControl>
                        <Input
                          type="number"
                          min={0}
                          max={100}
                          step={0.1}
                          placeholder={t("placeholders.commissionRate")}
                          className="bg-background"
                          value={field.value ?? ""}
                          onChange={(e) => field.onChange(e.target.valueAsNumber)}
                        />
                      </FormControl>
                      <FormMessage className="text-xs" />
                    </FormItem>
                  )}
                />
              </div>
            </CardContent>
          </Card>

          {/* Branding */}
          <Card className="gap-0 py-0">
            <CardHeader className="px-5 py-4 border-b border-border">
              <CardTitle className="text-sm font-semibold">{t("sections.branding")}</CardTitle>
            </CardHeader>
            <CardContent className="p-5">
              <div className="max-w-xs">
                {/* #AP3 — was a dead <input> that never uploaded. Wire the shared
                    uploader; seed from the vendor's current logo. */}
                <ImageUploadField
                  label={t("fields.logo")}
                  value={form.watch("logoUrl") ?? vendor?.logoUrl ?? null}
                  onChange={(url) => form.setValue("logoUrl", url, { shouldDirty: true })}
                />
              </div>
            </CardContent>
          </Card>

          {/* Delivery Pricing (Axis A — pricing engine, P1). Reads the form via
              context — must stay inside <Form {...form}>. */}
          <VendorPricingSection />

          {/* Delivery Configuration.
              The Zone/Fare repeater that used to live here was DEAD STATE: an
              admin typed zone names and fares, hit Save, got a success toast,
              and every value was silently discarded — `zones` was never read in
              onSubmit, never in the schema, never in the mutation payload. Worse,
              it sat directly below the REAL zone pricing UI (Delivery Pricing →
              mode `zone_slab`), so the form showed two zone/fare controls, one
              working and one fake. Removed rather than wired: the backend has no
              zone-keyed pricing mode to wire it to (pricing.service.js accepts
              zoneId for forward-compat and no mode consumes it), so wiring it
              would have invented a contract the server cannot honour. */}
          <Card className="gap-0 py-0">
            <CardHeader className="px-5 py-4 border-b border-border">
              <CardTitle className="text-sm font-semibold">{t("sections.delivery")}</CardTitle>
            </CardHeader>
            <CardContent className="p-5 space-y-4">
              <p className="text-xs text-muted-foreground leading-relaxed">
                {t("deliveryZonesMoved")}
              </p>

              <Separator />

              {/* Map placeholder */}
              <div className="rounded-[var(--radius)] border border-border bg-muted/20 min-h-36 flex flex-col items-center justify-center gap-2 text-muted-foreground">
                <div className="w-10 h-10 rounded-full bg-muted flex items-center justify-center">
                  <MapPin className="h-4 w-4 opacity-40" />
                </div>
                <p className="text-sm font-medium">{t("mapPlaceholder")}</p>
              </div>
            </CardContent>
          </Card>

          {/* Actions */}
          <div className="flex items-center justify-end gap-3">
            <Button
              type="button"
              variant="outline"
              className="rounded-[var(--radius-pill)] px-6"
              onClick={() => router.back()}
            >
              {tCommon("cancel")}
            </Button>
            <Button
              type="submit"
              disabled={updateVendor.isPending || setPassword.isPending}
              className="rounded-[var(--radius-pill)] px-6 bg-primary text-primary-foreground hover:bg-primary/90"
            >
              {updateVendor.isPending || setPassword.isPending ? t("submitting") : t("submit")}
            </Button>
          </div>
        </form>
      </Form>

      {/* Delivery Areas & Rates (area-rate-card contract). Deliberately OUTSIDE
          the profile <form>: it owns its own import mutation and its buttons
          must never submit the vendor edit. */}
      <VendorAreaRatesSection vendorId={id} />

      {/* Indolj merchant id. Same reasoning as the rates section above: its own
          mutation, outside the profile form, so its button cannot submit it.
          The branch ids this unlocks are shown on the DETAIL page. */}
      <VendorIndoljSection vendorId={id} />
    </div>
  );
}
