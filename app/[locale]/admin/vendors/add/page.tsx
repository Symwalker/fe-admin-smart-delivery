"use client";

import { use } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useForm, type Resolver, type FieldErrors } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { ArrowLeft, MapPin } from "lucide-react";
import { ImageUploadField } from "@/components/shared/image-upload-field";
import { BankNamePicker } from "@/components/shared/bank-name-picker";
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
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import {
  addVendorSchema,
  BILLING_MODELS,
  type AddVendorFormValues,
  SELECTABLE_WALLET_TYPES,
  isWalletTypeEnabled,
} from "@/validations/adminValidation";
import { PasswordInput } from "@/components/ui/password-input";
import { VendorPricingSection } from "@/components/shared/vendor-pricing-section";
import { useSubflowLabels, useWalletTypeLabels } from "@/components/shared/order-badges";
import { CoordinatePickerMapLoader } from "@/components/shared/coordinate-picker-map-loader";
import { PAYMENT_SUBFLOWS } from "@/lib/orders/order-display";
import { toCnic } from "@/validations/field-contracts";
import { firstErrorMessage } from "@/lib/forms/first-error-message";
import { useCreateVendor, useCitiesList, useZonesList } from "@/hooks/use-foodgo";

export default function AddVendorPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = use(params);
  const t = useTranslations("admin.addVendor");
  const tCommon = useTranslations("admin.common");
  const router = useRouter();
  // ONE shared vocabulary for the A/B/C letters (shared.subflow) — same source
  // the order tables read, so the wording cannot fork per page.
  const subflow = useSubflowLabels();
  const wallet = useWalletTypeLabels();

  const createVendor = useCreateVendor();
  const { data: citiesData } = useCitiesList(); // AP#11
  const { data: zonesData } = useZonesList(); // WS3e — first-branch zone binding

  const form = useForm<AddVendorFormValues>({
    // Cast bridges the Zod-coerce input/output type gap (z.coerce.number() inputs
    // are `unknown`) — same pattern the branch + order forms use in this repo.
    resolver: zodResolver(addVendorSchema) as Resolver<AddVendorFormValues>,
    defaultValues: {
      name: "",
      ownerName: "",
      phone: "",
      email: "",
      password: "",
      address: "",
      cnic: "",
      indoljMerchantId: "",
      payoutBankName: "",
      payoutAccountTitle: "",
      payoutIban: "",
      defaultSubflow: undefined,
      billingModel: undefined,
      walletType: undefined,
      commissionRate: undefined,
      pricingPackage: undefined,
      // WS3e — controlled empty branch row; the schema preprocess collapses an
      // untouched row back to undefined so it never blocks a branch-less create.
      branch: { name: "", address: "", zoneId: "", lat: undefined, lng: undefined },
    },
  });

  const breadcrumbItems = [
    { title: t("breadcrumb.dashboard"), link: `/${locale}/admin` },
    { title: t("breadcrumb.allVendors"), link: `/${locale}/admin/vendors` },
    { title: t("breadcrumb.add"), link: `/${locale}/admin/vendors/add` },
  ];

  async function onSubmit(values: AddVendorFormValues) {
    // Send the canonical 13 bare digits, or omit the key entirely.
    createVendor.mutate(
      { ...values, cnic: toCnic(values.cnic) || undefined },
      {
        onSuccess: () => {
          toast.success(t("success"));
          router.push(`/${locale}/admin/vendors`);
        },
        onError: (err: unknown) => {
          // Surface the server's reason — a generic toast made backend rejections
          // (e.g. duplicate email) impossible to diagnose from the UI.
          const msg = (err as { response?: { data?: { message?: string } } })?.response?.data
            ?.message;
          toast.error(t("error"), msg ? { description: msg } : undefined);
        },
      }
    );
  }

  /// A blocked submit used to no-op silently (handleSubmit swallows invalid
  /// forms), so the button looked dead. Always tell the user what's wrong.
  ///
  /// Scan DEPTH-FIRST: a nested failure (e.g. `pricingPackage.mode`) puts a
  /// plain container object at the top level with no `message` of its own, so a
  /// shallow scan fell through to the generic "check the highlighted fields" —
  /// while the offending field was inside a collapsed section and highlighted
  /// nothing. Naming the field makes the blocker actionable.
  function onInvalid(errors: FieldErrors<AddVendorFormValues>) {
    toast.error(t("error"), {
      description: firstErrorMessage(errors) ?? tCommon("checkFields"),
    });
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

      <h1 className="text-xl font-bold text-foreground">{t("titleAdd")}</h1>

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

              {/* Login password — the vendor signs in with email + THIS password */}
              <FormField
                control={form.control}
                name="password"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-xs font-medium">{t("fields.password")}</FormLabel>
                    <FormControl>
                      <PasswordInput
                        placeholder={t("placeholders.password")}
                        autoComplete="new-password"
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

              {/* AP#11 — location hierarchy: City (Trip-ID prefix) + Area + Block */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <FormField
                  control={form.control}
                  name="cityId"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs font-medium">{t("fields.city")}</FormLabel>
                      <Select onValueChange={field.onChange} value={field.value ?? ""}>
                        <FormControl>
                          <SelectTrigger className="bg-background">
                            <SelectValue placeholder="—" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {(citiesData?.items ?? []).map((c) => (
                            <SelectItem key={c.id} value={c.id}>
                              {c.name} ({c.code})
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
                  name="area"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs font-medium">{t("fields.area")}</FormLabel>
                      <FormControl>
                        <Input
                          placeholder={t("placeholders.area")}
                          className="bg-background"
                          {...field}
                          value={field.value ?? ""}
                        />
                      </FormControl>
                      <FormMessage className="text-xs" />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="block"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs font-medium">{t("fields.block")}</FormLabel>
                      <FormControl>
                        <Input
                          placeholder={t("placeholders.block")}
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
                {/* Indolj partner integration. Leave blank for an ordinary
                    vendor — this field is what marks the vendor as reachable
                    from Indolj, and their orders are refused until it is set. */}
                <FormField
                  control={form.control}
                  name="indoljMerchantId"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs font-medium">
                        {t("fields.indoljMerchantId")}
                      </FormLabel>
                      <FormControl>
                        <Input
                          placeholder={t("placeholders.indoljMerchantId")}
                          className="bg-background"
                          // Their ids are numeric strings — keep them LTR so they
                          // do not mirror inside an RTL form.
                          dir="ltr"
                          value={(field.value as string) ?? ""}
                          onChange={field.onChange}
                        />
                      </FormControl>
                      <FormDescription className="text-xs">
                        {t("hints.indoljMerchantId")}
                      </FormDescription>
                      <FormMessage className="text-xs" />
                    </FormItem>
                  )}
                />
              </div>
            </CardContent>
          </Card>

          {/* Saved payout bank account — optional. The vendor's withdrawal form
              "Prefetch" fills it in, so the admin pays out to an account
              captured once here instead of retyped on every request. */}
          <Card className="gap-0 py-0">
            <CardHeader className="px-5 py-4 border-b border-border">
              <CardTitle className="text-sm font-semibold">{t("sections.payout")}</CardTitle>
            </CardHeader>
            <CardContent className="p-5 space-y-4">
              <p className="text-xs text-muted-foreground leading-relaxed">{t("payoutHint")}</p>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormField
                  control={form.control}
                  name="payoutBankName"
                  render={({ field, fieldState }) => (
                    <FormItem>
                      <FormLabel className="text-xs font-medium">
                        {t("fields.payoutBankName")}
                      </FormLabel>
                      <FormControl>
                        <BankNamePicker
                          id="vendor-payout-bank"
                          value={(field.value as string) ?? ""}
                          onChange={field.onChange}
                          onBlur={field.onBlur}
                          invalid={!!fieldState.error}
                        />
                      </FormControl>
                      <FormMessage className="text-xs" />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="payoutAccountTitle"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs font-medium">
                        {t("fields.payoutAccountTitle")}
                      </FormLabel>
                      <FormControl>
                        <Input
                          placeholder={t("placeholders.payoutAccountTitle")}
                          className="bg-background"
                          maxLength={120}
                          value={(field.value as string) ?? ""}
                          onChange={field.onChange}
                        />
                      </FormControl>
                      <FormMessage className="text-xs" />
                    </FormItem>
                  )}
                />
              </div>
              <FormField
                control={form.control}
                name="payoutIban"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-xs font-medium">{t("fields.payoutIban")}</FormLabel>
                    <FormControl>
                      <Input
                        placeholder={t("placeholders.payoutIban")}
                        className="bg-background font-mono uppercase"
                        dir="ltr"
                        autoComplete="off"
                        // 34 characters + room for the spaces IBANs are pasted with.
                        maxLength={42}
                        value={(field.value as string) ?? ""}
                        onChange={field.onChange}
                      />
                    </FormControl>
                    <FormMessage className="text-xs" />
                  </FormItem>
                )}
              />
            </CardContent>
          </Card>

          {/* WS3e — First branch. POST /admin/vendors/full accepts the nested
              branch{name,address,zoneId,lat,lng}, so vendor + branch + zone bind
              atomically in one step instead of a second manual pass that was
              routinely forgotten (leaving vendors invisible to zone dispatch). */}
          <Card className="gap-0 py-0">
            <CardHeader className="px-5 py-4 border-b border-border">
              <CardTitle className="text-sm font-semibold">{t("sections.branch")}</CardTitle>
            </CardHeader>
            <CardContent className="p-5 space-y-4">
              <p className="text-xs text-muted-foreground leading-relaxed">{t("branchHint")}</p>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormField
                  control={form.control}
                  name="branch.name"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs font-medium">
                        {t("fields.branchName")}
                      </FormLabel>
                      <FormControl>
                        <Input
                          placeholder={t("placeholders.branchName")}
                          className="bg-background"
                          {...field}
                          value={field.value ?? ""}
                        />
                      </FormControl>
                      <FormMessage className="text-xs" />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="branch.zoneId"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs font-medium">
                        {t("fields.branchZone")}
                      </FormLabel>
                      <Select onValueChange={field.onChange} value={field.value ?? ""}>
                        <FormControl>
                          <SelectTrigger className="bg-background">
                            <SelectValue placeholder="—" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {(zonesData?.items ?? []).map((z) => (
                            <SelectItem key={z.id} value={z.id}>
                              {z.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage className="text-xs" />
                    </FormItem>
                  )}
                />
              </div>
              <FormField
                control={form.control}
                name="branch.address"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-xs font-medium">
                      {t("fields.branchAddress")}
                    </FormLabel>
                    <FormControl>
                      <Input
                        placeholder={t("placeholders.branchAddress")}
                        className="bg-background"
                        {...field}
                        value={field.value ?? ""}
                      />
                    </FormControl>
                    <FormMessage className="text-xs" />
                  </FormItem>
                )}
              />
              {/* Map picker — click the map or drag the pin to set the branch
                  location; two-way sync with the numeric fields below (typing
                  coordinates moves the pin). */}
              <CoordinatePickerMapLoader
                lat={form.watch("branch.lat")}
                lng={form.watch("branch.lng")}
                onChange={({ lat, lng }) => {
                  form.setValue("branch.lat", lat, { shouldValidate: true, shouldDirty: true });
                  form.setValue("branch.lng", lng, { shouldValidate: true, shouldDirty: true });
                }}
              />
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormField
                  control={form.control}
                  name="branch.lat"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs font-medium">{t("fields.branchLat")}</FormLabel>
                      <FormControl>
                        <Input
                          type="number"
                          step="any"
                          dir="ltr"
                          placeholder={t("placeholders.branchLat")}
                          className="bg-background"
                          value={field.value ?? ""}
                          onChange={(e) => field.onChange(e.target.valueAsNumber)}
                        />
                      </FormControl>
                      <FormMessage className="text-xs" />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="branch.lng"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs font-medium">{t("fields.branchLng")}</FormLabel>
                      <FormControl>
                        <Input
                          type="number"
                          step="any"
                          dir="ltr"
                          placeholder={t("placeholders.branchLng")}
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
                    uploader so the logo actually uploads + persists on create. */}
                <ImageUploadField
                  label={t("fields.logo")}
                  value={form.watch("logoUrl") ?? null}
                  onChange={(url) => form.setValue("logoUrl", url)}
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
              disabled={createVendor.isPending}
              className="rounded-[var(--radius-pill)] px-6 bg-primary text-primary-foreground hover:bg-primary/90"
            >
              {createVendor.isPending ? t("submitting") : t("submit")}
            </Button>
          </div>
        </form>
      </Form>
    </div>
  );
}
