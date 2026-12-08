"use client";

import { use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useForm, type FieldErrors } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { ArrowLeft, Copy, Fingerprint, UserCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Breadcrumbs } from "@/components/shared/breadcrumbs";
import { ImageUploadField } from "@/components/shared/image-upload-field";
import { RiderPasswordCard } from "@/components/shared/rider-password-card";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { makeEditRiderSchema, type EditRiderFormValues } from "@/validations/adminValidation";
import { firstErrorMessage } from "@/lib/forms/first-error-message";
import {
  buildRiderEditDefaults,
  buildRiderKycPatch,
  buildRiderProfilePatch,
  type RiderEditDirtyFields,
} from "@/lib/forms/rider-edit-prefill";
import { useRiderById, useUpdateRider, useRiderKyc, useUpdateRiderKyc } from "@/hooks/use-foodgo";
import { formatTenantDateTime } from "@/lib/dates/tenant-time";
import { ZoneMultiSelect } from "@/components/shared/zone-multi-select";

// ─── Identity strip ──────────────────────────────────────────────────────────

/**
 * A read-only identity cell. `code` and the row UUID are server-generated, so
 * they are labelled values, never inputs — an editable-looking field for a value
 * the server owns invites an edit that silently does nothing.
 */
function IdentityCell({
  label,
  value,
  copyLabel,
  onCopy,
}: {
  label: string;
  value: string;
  copyLabel?: string;
  onCopy?: () => void;
}) {
  return (
    <div className="min-w-0">
      <p className="text-[10px] uppercase tracking-wide text-muted-foreground font-medium mb-0.5">
        {label}
      </p>
      <div className="flex items-center gap-1.5">
        <p className="truncate text-sm font-semibold text-foreground" title={value}>
          {value}
        </p>
        {onCopy && (
          <button
            type="button"
            onClick={onCopy}
            aria-label={copyLabel}
            title={copyLabel}
            className="shrink-0 rounded-[var(--radius)] p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <Copy className="h-3 w-3" />
          </button>
        )}
      </div>
    </div>
  );
}

// ─── Page ────────────────────────────────────────────────────────────────────

export default function EditRiderPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = use(params);
  const t = useTranslations("admin.riderEdit");
  const tKyc = useTranslations("admin.addRider"); // bill + guarantor + upload labels
  const tCommon = useTranslations("admin.common");
  const router = useRouter();

  const { data: rider, isLoading, isError } = useRiderById(id);
  const { data: kyc, isLoading: kycLoading, isFetched: kycFetched } = useRiderKyc(id);
  const updateRider = useUpdateRider();
  const updateRiderKyc = useUpdateRiderKyc();

  // The password lives in its own sibling form. Its dirty state is lifted here
  // ONLY so this page can refuse to navigate away over an unapplied credential —
  // see the guard on the profile submit and the beforeunload below.
  const [passwordDirty, setPasswordDirty] = useState(false);

  // The CNIC rule has to know the value as STORED so a legacy row stays
  // saveable (see cnicEditable in validations/field-contracts.ts). react-hook-form
  // re-reads `control._options` on every render, so swapping the resolver once
  // the rider loads takes effect without remounting the form.
  const editRiderSchema = useMemo(() => makeEditRiderSchema(rider?.cnic), [rider?.cnic]);

  const form = useForm<EditRiderFormValues>({
    resolver: zodResolver(editRiderSchema),
    defaultValues: {
      fullName: "",
      phone: "",
      email: "",
      photoUrl: "",
      cnic: "",
      vehicleType: "",
      licensePlate: "",
      address: "",
      cnicFrontUrl: "",
      cnicBackUrl: "",
      licenseUrl: "",
      billPhotoUrl: "",
      selfieUrl: "",
      zoneIds: [],
      guarantors: [
        { name: "", contact: "", address: "", cnicFrontUrl: "", cnicBackUrl: "" },
        { name: "", contact: "", address: "", cnicFrontUrl: "", cnicBackUrl: "" },
      ],
    },
  });

  // Read during render so react-hook-form actually MAINTAINS dirtyFields: it only
  // computes them when something has subscribed to that slice of formState.
  // The submit handler below is built entirely out of this — reading it lazily
  // inside the handler alone would hand back an object that was never filled in.
  const { dirtyFields } = form.formState;
  const hasPendingEdits = Object.keys(dirtyFields).length > 0;

  // Does the API know about the rider's login identity yet? `loginEmail` lives on
  // the linked User row, not on `riders`, so an API that has not shipped the
  // serializer omits the key entirely. `undefined` is NOT "no email" — the field
  // renders read-only and nothing is sent, because a payload key this backend
  // does not handle would be dropped in silence, which is the exact bug class
  // this screen exists to close.
  const loginIdentityKnown = rider?.loginEmail !== undefined;
  const hasLoginAccount = rider?.hasLoginAccount;

  // Prefill once the rider has loaded and the KYC request has SETTLED — not
  // once it has succeeded. The old guard was `rider && kyc`, so a 404 or a
  // `data: null` from /kyc left every field on the page empty, including the
  // name and phone that came from a perfectly good /riders/:id response. An
  // operator reads that as "the rider's data is gone".
  //
  // One-shot by design: ["rider", id] is now invalidated by a password reset, so
  // a refetch mid-edit must never re-reset over an operator's typing.
  const didReset = useRef(false);
  useEffect(() => {
    if (rider && kycFetched && !didReset.current) {
      didReset.current = true;
      // buildRiderEditDefaults owns the binding — including the two fields this
      // page used to hard-code to "" (licensePlate, address) and the normalisation
      // that keeps a legacy +92 phone or a dashed CNIC from prefilling a value the
      // resolver rejects on sight. See lib/forms/rider-edit-prefill.ts.
      form.reset(buildRiderEditDefaults(rider, kyc));
    }
  }, [rider, kyc, kycFetched, form]);

  // Guard the tab against losing work that only exists in the DOM: an unapplied
  // credential (unrecoverable — the only remedy is another reset) or unsaved
  // profile edits. Not a substitute for the in-page warning on the password
  // card; browsers show a generic message and suppress it without interaction.
  useEffect(() => {
    if (!passwordDirty && !hasPendingEdits) return;
    function warn(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = "";
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [passwordDirty, hasPendingEdits]);

  const breadcrumbItems = [
    { title: t("breadcrumb.dashboard"), link: `/${locale}/admin` },
    { title: t("breadcrumb.allRiders"), link: `/${locale}/admin/riders` },
    { title: rider?.fullName ?? t("breadcrumb.detail"), link: `/${locale}/admin/riders/${id}` },
    { title: t("breadcrumb.edit"), link: `/${locale}/admin/riders/${id}/edit` },
  ];

  const copyToClipboard = useCallback(
    async (value: string) => {
      try {
        await navigator.clipboard?.writeText(value);
        toast.success(t("identity.copied"));
      } catch {
        // A clipboard permission denial is not worth an error toast — the value
        // is on screen and selectable.
      }
    },
    [t]
  );

  async function onSubmit(values: EditRiderFormValues) {
    // Read fresh at submit time; the render-time read above is what keeps
    // react-hook-form computing this slice at all.
    const dirty = form.formState.dirtyFields as RiderEditDirtyFields;

    // Both payloads are built by lib/forms/rider-edit-prefill.ts: a key is sent
    // only when the operator changed it, and it IS sent when the new value is
    // empty. The old handler's `if (values.field)` guard made clearing a field
    // impossible while reporting success — see that file for the full history.
    const basic = buildRiderProfilePatch(values, dirty, { loginIdentityKnown });
    const kycPayload = buildRiderKycPatch(values, dirty);

    if (Object.keys(basic).length === 0 && Object.keys(kycPayload).length === 0) {
      toast.info(t("noChanges"));
      return;
    }

    try {
      if (Object.keys(basic).length > 0) {
        await updateRider.mutateAsync({ id, ...basic });
      }
      if (Object.keys(kycPayload).length > 0) {
        await updateRiderKyc.mutateAsync({ id, ...kycPayload });
      }

      // A typed-but-unapplied password must never be carried off this page by a
      // profile save. Stay put and name the unfinished action instead.
      if (passwordDirty) {
        toast.success(t("success"), { description: t("password.unsavedWarning") });
        // Re-baseline so the saved values are no longer "dirty" and a second
        // Save does not re-send fields that already landed.
        form.reset(values);
        return;
      }

      toast.success(t("success"));
      router.push(`/${locale}/admin/riders/${id}`);
    } catch (err: unknown) {
      // Surface the server's reason. A bare `catch { toast.error(t("error")) }`
      // turned "409 no_user — this rider has no login account" into "Failed to
      // update rider", which is unactionable and hides a real data problem.
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(t("error"), msg ? { description: msg } : undefined);
    }
  }

  /// THE bug behind "Save does nothing". handleSubmit swallows an invalid form
  /// entirely when no onInvalid is given: no request, no toast, no highlight.
  /// This was the last form in the repo still missing it. Scan depth-first so a
  /// nested failure (guarantors.0.contact) is named rather than dropped.
  function onInvalid(errors: FieldErrors<EditRiderFormValues>) {
    toast.error(t("error"), {
      description: firstErrorMessage(errors) ?? tCommon("checkFields"),
    });
  }

  if (isLoading || kycLoading) {
    return (
      <div className="flex items-center justify-center py-20 text-muted-foreground">
        {tCommon("loading")}
      </div>
    );
  }

  // Only the RIDER load is fatal — a failed /kyc read is tolerated by design
  // (the prefill above proceeds with the profile fields). Without this guard a
  // failed /riders/:id (expired session surfacing as a 500, network, bad id)
  // rendered the whole form EMPTY, and a save from that state would write
  // blanks over a live rider. An error page is the only safe rendering.
  if (isError || !rider) {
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

  const saving = updateRider.isPending || updateRiderKyc.isPending;

  const loginStatusLabel = !loginIdentityKnown
    ? t("identity.unavailable")
    : hasLoginAccount === false
      ? t("password.noAccount")
      : (rider.userStatus ?? t("identity.unavailable"));

  const lastLoginLabel = !loginIdentityKnown
    ? t("identity.unavailable")
    : rider.lastLoginAt
      ? formatTenantDateTime(rider.lastLoginAt)
      : t("identity.never");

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

      {/* Identity — WHICH rider is being edited, and WHICH login is attached.
          Without it an operator resetting a password could not tell whose
          credential they were about to replace. Read-only, outside the form. */}
      <Card className="gap-0 py-0">
        <CardHeader className="px-5 py-4 border-b border-border">
          <CardTitle className="text-sm font-semibold flex items-center gap-2">
            <Fingerprint className="h-4 w-4 text-muted-foreground" />
            {t("sections.identity")}
          </CardTitle>
        </CardHeader>
        <CardContent className="p-5">
          <div className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
            <IdentityCell
              label={t("fields.riderId")}
              value={rider.code}
              copyLabel={t("identity.copy")}
              onCopy={() => void copyToClipboard(rider.code)}
            />
            <IdentityCell
              label={t("fields.riderUuid")}
              value={rider.id}
              copyLabel={t("identity.copy")}
              onCopy={() => void copyToClipboard(rider.id)}
            />
            <IdentityCell label={t("fields.loginStatus")} value={loginStatusLabel} />
            <IdentityCell label={t("fields.lastLogin")} value={lastLoginLabel} />
          </div>
        </CardContent>
      </Card>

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
              {/* Profile photo. `riders.photoUrl` had a column, a type and three
                  unused i18n keys but no way to fill it — the field was designed
                  and dropped. ImageUploadField already wraps ZoomableImage, so the
                  photo gets the same resolve + zoom every document has. */}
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
                {/* Login email — the address the rider actually types to sign in.
                    Read-only until the API serves it, so the page can never send
                    a key this backend would drop without a word. */}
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
                          readOnly={!loginIdentityKnown || hasLoginAccount === false}
                          placeholder={t("placeholders.email")}
                          className="bg-background read-only:text-muted-foreground"
                          {...field}
                          value={field.value ?? ""}
                        />
                      </FormControl>
                      <FormDescription className="text-[11px]">
                        {!loginIdentityKnown
                          ? t("emailUnavailable")
                          : hasLoginAccount === false
                            ? t("password.noAccount")
                            : t("emailHelp")}
                      </FormDescription>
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
              {/* CNIC number — 13 digits, bare or dashed. maxLength 15 fits the
                  dashed form; 13 would silently truncate it. */}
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
            </CardContent>
          </Card>

          {/* Zones — COMPULSORY. The only place an existing rider's zones can
              be changed, and how riders created before zones were required
              get one: the form won't save until at least one is picked. */}
          <Card className="gap-0 py-0">
            <CardHeader className="px-5 py-4 border-b border-border">
              <CardTitle className="text-sm font-semibold">{tKyc("sections.zones")}</CardTitle>
            </CardHeader>
            <CardContent className="p-5">
              <FormField
                control={form.control}
                name="zoneIds"
                render={({ field, fieldState }) => (
                  <FormItem>
                    <FormLabel className="text-xs font-medium">{tKyc("fields.zones")}</FormLabel>
                    <FormControl>
                      <ZoneMultiSelect
                        value={field.value}
                        onChange={(next) => field.onChange(next)}
                        emptyText={tKyc("zonesEmpty")}
                        invalid={!!fieldState.error}
                      />
                    </FormControl>
                    <FormMessage className="text-xs" />
                  </FormItem>
                )}
              />
            </CardContent>
          </Card>

          {/* Vehicle */}
          <Card className="gap-0 py-0">
            <CardHeader className="px-5 py-4 border-b border-border">
              <CardTitle className="text-sm font-semibold">{t("sections.vehicle")}</CardTitle>
            </CardHeader>
            <CardContent className="p-5 space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormField
                  control={form.control}
                  name="vehicleType"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs font-medium">
                        {t("fields.vehicleMakeModel")}
                      </FormLabel>
                      {/* Constrained to the add-rider vehicle set (was free-text). */}
                      <Select onValueChange={field.onChange} value={field.value || undefined}>
                        <FormControl>
                          <SelectTrigger className="bg-background">
                            <SelectValue placeholder={t("placeholders.vehicleMakeModel")} />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value="motorcycle">Motorcycle</SelectItem>
                          <SelectItem value="bicycle">Bicycle</SelectItem>
                          <SelectItem value="car">Car</SelectItem>
                          <SelectItem value="van">Van</SelectItem>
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
              </div>
            </CardContent>
          </Card>

          {/* Documents — real uploads. Every tile is an ImageUploadField, which
              renders through ZoomableImage: resolved URL + full-screen zoom. */}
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
                {/* Driving licence. It round-trips through rider.kycDocuments —
                    admin Add seeds it and the KYC PUT persists it — so this tile
                    is the only place a licence can be recorded for a rider who
                    self-registered. Removing it would orphan stored documents. */}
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
                          label={tKyc("fields.billPhoto")}
                          value={field.value || null}
                          onChange={(url) => field.onChange(url ?? "")}
                        />
                      </FormControl>
                      <FormMessage className="text-xs" />
                    </FormItem>
                  )}
                />
                {/* Rider selfie. It was persisted all along — approve() writes it
                    to kycDocuments as type 'selfie' — but getRiderKyc never
                    returned the key, so this tile did not exist and the photo
                    looked lost. Nothing was ever deleted. */}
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

          {/* Guarantors — 2 (uniform with Add) */}
          <Card className="gap-0 py-0">
            <CardHeader className="px-5 py-4 border-b border-border">
              <CardTitle className="text-sm font-semibold">{tKyc("sections.guarantors")}</CardTitle>
            </CardHeader>
            <CardContent className="p-5 space-y-6">
              {[0, 1].map((gi) => (
                <div key={gi} className="space-y-4">
                  {gi > 0 && <Separator />}
                  <p className="text-xs font-semibold text-foreground">
                    {tKyc("guarantor.title", { number: gi + 1 })}
                  </p>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <FormField
                      control={form.control}
                      name={`guarantors.${gi}.name`}
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel className="text-xs font-medium">
                            {tKyc("guarantor.name")}
                          </FormLabel>
                          <FormControl>
                            <Input
                              placeholder={tKyc("guarantor.placeholders.name")}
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
                            {tKyc("guarantor.contact")}
                          </FormLabel>
                          <FormControl>
                            <Input
                              placeholder={tKyc("guarantor.placeholders.contact")}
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
                          {tKyc("guarantor.address")}
                        </FormLabel>
                        <FormControl>
                          <Input
                            placeholder={tKyc("guarantor.placeholders.address")}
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
                              label={tKyc("guarantor.cnicFront")}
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
                              label={tKyc("guarantor.cnicBack")}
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
              disabled={saving}
              className="rounded-[var(--radius-pill)] px-6 bg-primary text-primary-foreground hover:bg-primary/90"
            >
              {saving ? t("submitting") : t("submit")}
            </Button>
          </div>
        </form>
      </Form>

      {/* Password — a SIBLING form, never nested inside the profile form. Its own
          submit is the whole point: as a field on the form above it was sent
          last and skipped in silence whenever an earlier call failed. */}
      <RiderPasswordCard
        riderId={id}
        hasLoginAccount={hasLoginAccount}
        onDirtyChange={setPasswordDirty}
      />
    </div>
  );
}
