"use client";

import { use } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useForm, type FieldErrors } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { ArrowLeft, UserCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button/button";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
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
import { ImageUploadField } from "@/components/shared/image-upload-field";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { addRiderSchema, type AddRiderFormValues } from "@/validations/adminValidation";
import { toCnic } from "@/validations/field-contracts";
import { firstErrorMessage } from "@/lib/forms/first-error-message";
import { useCreateRider } from "@/hooks/use-foodgo";
import { ZoneMultiSelect } from "@/components/shared/zone-multi-select";

// ─── Page ────────────────────────────────────────────────────────────────────

export default function AddRiderPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = use(params);
  const t = useTranslations("admin.addRider");
  const tCommon = useTranslations("admin.common");
  const router = useRouter();

  const createRider = useCreateRider();
  const form = useForm<AddRiderFormValues>({
    resolver: zodResolver(addRiderSchema),
    defaultValues: {
      fullName: "",
      phone: "",
      email: "",
      password: "",
      cnic: "",
      vehicleType: "",
      licensePlate: "",
      address: "",
      category: "",
      zoneIds: [],
      cnicFrontUrl: "",
      cnicBackUrl: "",
      licenseUrl: "",
      billPhotoUrl: "",
      photoUrl: "",
      selfieUrl: "",
      guarantors: [
        { name: "", contact: "", address: "", cnicFrontUrl: "", cnicBackUrl: "" },
        { name: "", contact: "", address: "", cnicFrontUrl: "", cnicBackUrl: "" },
      ],
    },
  });

  const breadcrumbItems = [
    { title: t("breadcrumb.dashboard"), link: `/${locale}/admin` },
    { title: t("breadcrumb.allRiders"), link: `/${locale}/admin/riders` },
    { title: t("breadcrumb.add"), link: `/${locale}/admin/riders/add` },
  ];

  function onSubmit(values: AddRiderFormValues) {
    // Shape a clean payload: drop blank KYC doc URLs, and include guarantors only
    // when BOTH are fully filled (the backend wants exactly 2 complete guarantors
    // — or none). This lets ops create a rider with just the core fields.
    const completeGuarantors = (values.guarantors ?? [])
      .filter(
        (g) =>
          g.name?.trim() &&
          g.contact?.trim() &&
          g.address?.trim() &&
          g.cnicFrontUrl?.trim() &&
          g.cnicBackUrl?.trim()
      )
      .map((g) => ({
        name: g.name!.trim(),
        contact: g.contact!.trim(),
        address: g.address!.trim(),
        cnicFrontUrl: g.cnicFrontUrl!.trim(),
        cnicBackUrl: g.cnicBackUrl!.trim(),
      }));

    const payload = {
      fullName: values.fullName,
      phone: values.phone,
      email: values.email,
      password: values.password,
      vehicleType: values.vehicleType,
      licensePlate: values.licensePlate,
      address: values.address,
      // Send the canonical 13 bare digits. The backend accepts the dashed form
      // too and normalises, but there is no reason to store two shapes.
      cnic: toCnic(values.cnic) || undefined,
      category: values.category || undefined,
      // Compulsory (validated min(1) client-side, and by the backend).
      zoneIds: values.zoneIds,
      cnicFrontUrl: values.cnicFrontUrl?.trim() || undefined,
      cnicBackUrl: values.cnicBackUrl?.trim() || undefined,
      licenseUrl: values.licenseUrl?.trim() || undefined,
      billPhotoUrl: values.billPhotoUrl?.trim() || undefined,
      selfieUrl: values.selfieUrl?.trim() || undefined,
      photoUrl: values.photoUrl?.trim() || undefined,
      guarantors: completeGuarantors.length === 2 ? completeGuarantors : undefined,
    };

    createRider.mutate(payload, {
      onSuccess: () => {
        toast.success(t("success"));
        router.push(`/${locale}/admin/riders`);
      },
      // Surface the server's reason (zone_required / invalid_zone / phone
      // clash) — same pattern as the Edit page; a bare toast hid it.
      onError: (err: unknown) => {
        const msg = (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message;
        toast.error(t("error"), msg ? { description: msg } : undefined);
      },
    });
  }

  /// Without this, handleSubmit swallowed an invalid form: no request, no toast,
  /// and — for any field in a collapsed/conditional section — no visible
  /// highlight either, so Save just looked dead. Name the blocking field.
  function onInvalid(errors: FieldErrors<AddRiderFormValues>) {
    toast.error(t("error"), {
      description: firstErrorMessage(errors) ?? tCommon("checkFields"),
    });
  }

  const VEHICLE_TYPE_KEYS = ["motorcycle", "bicycle", "car", "van"] as const;
  // Must match the backend enum (POST /admin/riders/full → category). A free-text
  // field let "standard" through and the API 400'd on the enum.
  const CATEGORY_KEYS = ["prepaid", "salaried", "hybrid"] as const;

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

      <h1 className="text-xl font-bold text-foreground">{t("title")}</h1>

      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit, onInvalid)} className="space-y-5">
          {/* Profile */}
          <Card className="gap-0 py-0">
            <CardHeader className="px-5 py-4 border-b border-border">
              <CardTitle className="text-sm font-semibold flex items-center gap-2">
                <UserCircle2 className="h-4 w-4 text-muted-foreground" />
                {t("sections.profile")}
              </CardTitle>
            </CardHeader>
            <CardContent className="p-5 space-y-5">
              {/* Profile photo — same field the Edit page has, so a new rider no
                  longer needs a second trip to Edit just to add their picture. */}
              <div className="sm:max-w-[50%]">
                <FormField
                  control={form.control}
                  name="photoUrl"
                  render={({ field }) => (
                    <FormItem>
                      <FormControl>
                        <ImageUploadField
                          label={t("fields.profilePicture")}
                          value={field.value || null}
                          onChange={(url) => field.onChange(url ?? "")}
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
                  name="fullName"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs font-medium">{t("fields.fullName")}</FormLabel>
                      <FormControl>
                        <Input
                          placeholder={t("placeholders.fullName")}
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
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormField
                  control={form.control}
                  name="email"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs font-medium">{t("fields.email")}</FormLabel>
                      <FormControl>
                        <Input
                          type="email"
                          autoComplete="off"
                          placeholder={t("placeholders.email")}
                          className="bg-background"
                          {...field}
                        />
                      </FormControl>
                      <FormMessage className="text-xs" />
                    </FormItem>
                  )}
                />
                {/* CNIC number. The form has always uploaded CNIC *images*; the
                    number itself had no input anywhere in the admin, on any
                    form. maxLength 15 fits the dashed form (12345-1234567-1) —
                    13 would silently truncate it. */}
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

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormField
                  control={form.control}
                  name="password"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs font-medium">{t("fields.password")}</FormLabel>
                      <FormControl>
                        <PasswordInput
                          placeholder={t("placeholders.password")}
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
              </div>
            </CardContent>
          </Card>

          {/* Vehicle */}
          <Card className="gap-0 py-0">
            <CardHeader className="px-5 py-4 border-b border-border">
              <CardTitle className="text-sm font-semibold">{t("sections.vehicle")}</CardTitle>
            </CardHeader>
            <CardContent className="p-5 space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <FormField
                  control={form.control}
                  name="vehicleType"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs font-medium">
                        {t("fields.vehicleType")}
                      </FormLabel>
                      <Select onValueChange={field.onChange} value={field.value}>
                        <FormControl>
                          <SelectTrigger className="bg-background">
                            <SelectValue placeholder={t("placeholders.vehicleType")} />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {VEHICLE_TYPE_KEYS.map((k) => (
                            <SelectItem key={k} value={k}>
                              {t(`vehicleTypes.${k}`)}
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
                  name="licensePlate"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs font-medium">
                        {t("fields.licensePlate")}
                      </FormLabel>
                      <FormControl>
                        <Input
                          placeholder={t("placeholders.licensePlate")}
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
                  name="category"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs font-medium">{t("fields.category")}</FormLabel>
                      <Select onValueChange={field.onChange} value={field.value}>
                        <FormControl>
                          <SelectTrigger className="bg-background">
                            <SelectValue placeholder={t("placeholders.category")} />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {CATEGORY_KEYS.map((k) => (
                            <SelectItem key={k} value={k}>
                              {t(`categories.${k}`)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage className="text-xs" />
                    </FormItem>
                  )}
                />
              </div>
            </CardContent>
          </Card>

          {/* Zones — COMPULSORY. A zone-less rider never shows under a zone on
              the live map and is skipped by zone dispatch. Shared picker. */}
          <Card className="gap-0 py-0">
            <CardHeader className="px-5 py-4 border-b border-border">
              <CardTitle className="text-sm font-semibold">{t("sections.zones")}</CardTitle>
            </CardHeader>
            <CardContent className="p-5">
              <FormField
                control={form.control}
                name="zoneIds"
                render={({ field, fieldState }) => (
                  <FormItem>
                    <FormLabel className="text-xs font-medium">{t("fields.zones")}</FormLabel>
                    <FormControl>
                      <ZoneMultiSelect
                        value={field.value}
                        onChange={field.onChange}
                        emptyText={t("zonesEmpty")}
                        invalid={!!fieldState.error}
                      />
                    </FormControl>
                    <FormMessage className="text-xs" />
                  </FormItem>
                )}
              />
            </CardContent>
          </Card>

          {/* Documents — real uploads (rider CNIC + license + utility bill) */}
          <Card className="gap-0 py-0">
            <CardHeader className="px-5 py-4 border-b border-border">
              <CardTitle className="text-sm font-semibold">{t("sections.documents")}</CardTitle>
            </CardHeader>
            <CardContent className="p-5 space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <FormField
                  control={form.control}
                  name="cnicFrontUrl"
                  render={({ field }) => (
                    <FormItem>
                      <FormControl>
                        <ImageUploadField
                          label={t("fields.cnicFront")}
                          value={field.value || null}
                          onChange={(url) => field.onChange(url ?? "")}
                        />
                      </FormControl>
                      <FormMessage className="text-xs" />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="cnicBackUrl"
                  render={({ field }) => (
                    <FormItem>
                      <FormControl>
                        <ImageUploadField
                          label={t("fields.cnicBack")}
                          value={field.value || null}
                          onChange={(url) => field.onChange(url ?? "")}
                        />
                      </FormControl>
                      <FormMessage className="text-xs" />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="licenseUrl"
                  render={({ field }) => (
                    <FormItem>
                      <FormControl>
                        <ImageUploadField
                          label={t("fields.driverLicense")}
                          value={field.value || null}
                          onChange={(url) => field.onChange(url ?? "")}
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
                  name="billPhotoUrl"
                  render={({ field }) => (
                    <FormItem>
                      <FormControl>
                        <ImageUploadField
                          label={t("fields.billPhoto")}
                          value={field.value || null}
                          onChange={(url) => field.onChange(url ?? "")}
                        />
                      </FormControl>
                      <FormMessage className="text-xs" />
                    </FormItem>
                  )}
                />
                {/* Rider selfie — the tile item 7 reported missing. The self-
                    onboarding flow has always captured one; the admin-created
                    path had nowhere to put it. */}
                <FormField
                  control={form.control}
                  name="selfieUrl"
                  render={({ field }) => (
                    <FormItem>
                      <FormControl>
                        <ImageUploadField
                          label={t("fields.selfie")}
                          value={field.value || null}
                          onChange={(url) => field.onChange(url ?? "")}
                        />
                      </FormControl>
                      <FormMessage className="text-xs" />
                    </FormItem>
                  )}
                />
              </div>
            </CardContent>
          </Card>

          {/* Guarantors — exactly 2 (name, contact, address + CNIC front/back) */}
          <Card className="gap-0 py-0">
            <CardHeader className="px-5 py-4 border-b border-border">
              <CardTitle className="text-sm font-semibold">{t("sections.guarantors")}</CardTitle>
            </CardHeader>
            <CardContent className="p-5 space-y-6">
              {[0, 1].map((gi) => (
                <div key={gi} className="space-y-4">
                  {gi > 0 && <Separator />}
                  <p className="text-xs font-semibold text-foreground">
                    {t("guarantor.title", { number: gi + 1 })}
                  </p>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <FormField
                      control={form.control}
                      name={`guarantors.${gi}.name`}
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel className="text-xs font-medium">
                            {t("guarantor.name")}
                          </FormLabel>
                          <FormControl>
                            <Input
                              placeholder={t("guarantor.placeholders.name")}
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
                      name={`guarantors.${gi}.contact`}
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel className="text-xs font-medium">
                            {t("guarantor.contact")}
                          </FormLabel>
                          <FormControl>
                            <Input
                              placeholder={t("guarantor.placeholders.contact")}
                              className="bg-background"
                              {...field}
                            />
                          </FormControl>
                          <FormMessage className="text-xs" />
                        </FormItem>
                      )}
                    />
                  </div>
                  <FormField
                    control={form.control}
                    name={`guarantors.${gi}.address`}
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="text-xs font-medium">
                          {t("guarantor.address")}
                        </FormLabel>
                        <FormControl>
                          <Input
                            placeholder={t("guarantor.placeholders.address")}
                            className="bg-background"
                            {...field}
                          />
                        </FormControl>
                        <FormMessage className="text-xs" />
                      </FormItem>
                    )}
                  />
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <FormField
                      control={form.control}
                      name={`guarantors.${gi}.cnicFrontUrl`}
                      render={({ field }) => (
                        <FormItem>
                          <FormControl>
                            <ImageUploadField
                              label={t("guarantor.cnicFront")}
                              value={field.value || null}
                              onChange={(url) => field.onChange(url ?? "")}
                            />
                          </FormControl>
                          <FormMessage className="text-xs" />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name={`guarantors.${gi}.cnicBackUrl`}
                      render={({ field }) => (
                        <FormItem>
                          <FormControl>
                            <ImageUploadField
                              label={t("guarantor.cnicBack")}
                              value={field.value || null}
                              onChange={(url) => field.onChange(url ?? "")}
                            />
                          </FormControl>
                          <FormMessage className="text-xs" />
                        </FormItem>
                      )}
                    />
                  </div>
                </div>
              ))}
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
              disabled={createRider.isPending}
              className="rounded-[var(--radius-pill)] px-6 bg-primary text-primary-foreground hover:bg-primary/90"
            >
              {createRider.isPending ? t("submitting") : t("submit")}
            </Button>
          </div>
        </form>
      </Form>
    </div>
  );
}
