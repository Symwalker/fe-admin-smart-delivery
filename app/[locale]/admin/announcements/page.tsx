"use client";

import { useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useForm, Controller, type FieldErrors } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Plus, Check, ChevronsUpDown, ImagePlus, X, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button/button";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ZoomableImage } from "@/components/shared/image-lightbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/tailwindUtils/utils";
import {
  useAnnouncements,
  useCreateAnnouncement,
  type Announcement,
  type AnnouncementStatus,
} from "@/hooks/use-announcements";
import { useRidersList, useVendorsList } from "@/hooks/use-foodgo";
import { useUploadChatMedia } from "@/hooks/use-chat";
import {
  announcementSchema,
  ANNOUNCEMENT_CATEGORIES,
  ANNOUNCEMENT_AUDIENCES,
  type AnnouncementFormValues,
} from "@/validations/announcementValidation";
import { firstErrorMessage } from "@/lib/forms/first-error-message";
import { formatTenantDate } from "@/lib/dates/tenant-time";

// ─── Status badge colours ─────────────────────────────────────────────────────

function statusBadgeClass(status: AnnouncementStatus): string {
  switch (status) {
    case "sent":
      return "bg-success/10 text-success border-success/20";
    case "scheduled":
      return "bg-info/10 text-info border-info/20";
    case "draft":
      return "bg-muted text-muted-foreground border-border";
  }
}

function formatDate(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return formatTenantDate(d, { year: "numeric", month: "short", day: "numeric" });
}

// ─── Field wrapper ─────────────────────────────────────────────────────────────

function Field({
  label,
  error,
  children,
  required,
  htmlFor,
}: {
  label: string;
  error?: string;
  children: React.ReactNode;
  required?: boolean;
  htmlFor?: string;
}) {
  return (
    <div className="space-y-1.5">
      <Label className="text-sm font-medium" htmlFor={htmlFor}>
        {label}
        {required && <span className="text-destructive ms-0.5">*</span>}
      </Label>
      {children}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

// ─── Recipient multiselect (audience === "specific") ───────────────────────────

type RecipientOption = { userId: string; name: string; group: "riders" | "vendors" };

function RecipientMultiSelect({
  value,
  onChange,
  error,
}: {
  value: string[];
  onChange: (next: string[]) => void;
  error?: string;
}) {
  const t = useTranslations("admin.announcements.dialog");
  const [open, setOpen] = useState(false);

  const { data: ridersData, isLoading: ridersLoading } = useRidersList();
  const { data: vendorsData, isLoading: vendorsLoading } = useVendorsList();
  const isLoading = ridersLoading || vendorsLoading;

  // Only users that have a login User id can be targeted (targetUserIds = USER ids).
  const riderOptions: RecipientOption[] = useMemo(
    () =>
      (ridersData?.items ?? [])
        .filter((r) => !!r.userId)
        .map((r) => ({ userId: r.userId as string, name: r.fullName, group: "riders" as const })),
    [ridersData]
  );
  const vendorOptions: RecipientOption[] = useMemo(
    () =>
      (vendorsData?.items ?? [])
        .filter((v) => !!v.userId)
        .map((v) => ({ userId: v.userId as string, name: v.name, group: "vendors" as const })),
    [vendorsData]
  );

  const selectedSet = new Set(value);

  function toggle(userId: string) {
    if (selectedSet.has(userId)) {
      onChange(value.filter((id) => id !== userId));
    } else {
      onChange([...value, userId]);
    }
  }

  const triggerLabel =
    value.length > 0 ? t("specific.selectedCount", { count: value.length }) : t("specific.none");

  return (
    <div className="space-y-1.5">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            role="combobox"
            aria-expanded={open}
            className={cn(
              "w-full justify-between bg-card font-normal",
              value.length === 0 && "text-muted-foreground",
              error && "border-destructive"
            )}
          >
            <span className="truncate">{triggerLabel}</span>
            <ChevronsUpDown className="h-4 w-4 shrink-0 opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start">
          <Command>
            <CommandInput placeholder={t("placeholders.searchUsers")} />
            <CommandList>
              {isLoading ? (
                <div className="py-6 text-center text-sm text-muted-foreground">
                  {t("specific.loading")}
                </div>
              ) : (
                <>
                  <CommandEmpty>{t("specific.empty")}</CommandEmpty>
                  {riderOptions.length > 0 && (
                    <CommandGroup heading={t("specific.ridersGroup")}>
                      {riderOptions.map((opt) => (
                        <CommandItem
                          key={opt.userId}
                          value={`${opt.name} ${opt.userId}`}
                          onSelect={() => toggle(opt.userId)}
                        >
                          <Check
                            className={cn(
                              "me-2 h-4 w-4",
                              selectedSet.has(opt.userId) ? "opacity-100" : "opacity-0"
                            )}
                          />
                          <span className="truncate">{opt.name}</span>
                        </CommandItem>
                      ))}
                    </CommandGroup>
                  )}
                  {vendorOptions.length > 0 && (
                    <CommandGroup heading={t("specific.vendorsGroup")}>
                      {vendorOptions.map((opt) => (
                        <CommandItem
                          key={opt.userId}
                          value={`${opt.name} ${opt.userId}`}
                          onSelect={() => toggle(opt.userId)}
                        >
                          <Check
                            className={cn(
                              "me-2 h-4 w-4",
                              selectedSet.has(opt.userId) ? "opacity-100" : "opacity-0"
                            )}
                          />
                          <span className="truncate">{opt.name}</span>
                        </CommandItem>
                      ))}
                    </CommandGroup>
                  )}
                </>
              )}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

// ─── Image upload field (reuses useUploadChatMedia → POST /chat/upload) ─────────

function ImageUploadField({
  value,
  onChange,
}: {
  value: string | undefined;
  onChange: (url: string | undefined) => void;
}) {
  const t = useTranslations("admin.announcements.dialog.image");
  const inputRef = useRef<HTMLInputElement>(null);
  const upload = useUploadChatMedia();

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    // Reset the input so re-selecting the same file fires onChange again.
    e.target.value = "";
    if (!file) return;
    try {
      const res = await upload.mutateAsync({ file, kind: "image" });
      onChange(res.mediaUrl);
    } catch {
      toast.error(t("error"));
    }
  }

  return (
    <div className="space-y-2">
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleFile}
        disabled={upload.isPending}
      />
      {value ? (
        <div className="flex items-center gap-3">
          {/* ZoomableImage resolves the stored path and enlarges on click — the
              banner is what every rider and vendor will see, so the author
              should be able to check it at full size before publishing. */}
          <div className="w-16 shrink-0">
            <ZoomableImage
              src={value}
              alt={t("alt")}
              className="h-16 object-cover"
              fallbackClassName="h-16"
            />
          </div>
          <div className="flex flex-col gap-1">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => inputRef.current?.click()}
              disabled={upload.isPending}
            >
              {t("change")}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="text-destructive hover:text-destructive"
              onClick={() => onChange(undefined)}
              disabled={upload.isPending}
            >
              <X className="me-1 h-3.5 w-3.5" />
              {t("remove")}
            </Button>
          </div>
        </div>
      ) : (
        <Button
          type="button"
          variant="outline"
          onClick={() => inputRef.current?.click()}
          disabled={upload.isPending}
          className="gap-2 bg-card"
        >
          {upload.isPending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <ImagePlus className="h-4 w-4" />
          )}
          {upload.isPending ? t("uploading") : t("upload")}
        </Button>
      )}
    </div>
  );
}

// ─── Composer dialog ───────────────────────────────────────────────────────────

function ComposerDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const t = useTranslations("admin.announcements");
  const create = useCreateAnnouncement();

  const {
    register,
    handleSubmit,
    control,
    watch,
    reset,
    formState: { errors },
  } = useForm<AnnouncementFormValues>({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    resolver: zodResolver(announcementSchema) as any,
    defaultValues: {
      title: "",
      body: "",
      category: undefined,
      audience: undefined,
      imageUrl: undefined,
      targetUserIds: [],
    },
  });

  const audience = watch("audience");

  async function onSubmit(values: AnnouncementFormValues) {
    try {
      await create.mutateAsync(values);
      reset();
      onOpenChange(false);
    } catch {
      // Error toast is surfaced by the mutation's onError handler.
    }
  }

  // Same latent class as the vendor-create bug: without onInvalid, handleSubmit
  // swallows an invalid form — no request, no toast, a Send that "does nothing".
  function onInvalid(invalidErrors: FieldErrors<AnnouncementFormValues>) {
    toast.error(t("dialog.error"), { description: firstErrorMessage(invalidErrors) });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v) reset();
        onOpenChange(v);
      }}
    >
      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t("dialog.title")}</DialogTitle>
          <DialogDescription>{t("dialog.description")}</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit, onInvalid)} noValidate className="space-y-4">
          {/* Title */}
          <Field
            label={t("dialog.fields.title")}
            error={errors.title?.message}
            required
            htmlFor="ann-title"
          >
            <Input
              id="ann-title"
              placeholder={t("dialog.placeholders.title")}
              className="bg-card"
              {...register("title")}
            />
          </Field>

          {/* Body */}
          <Field
            label={t("dialog.fields.body")}
            error={errors.body?.message}
            required
            htmlFor="ann-body"
          >
            <Textarea
              id="ann-body"
              placeholder={t("dialog.placeholders.body")}
              rows={4}
              className="resize-none bg-card"
              {...register("body")}
            />
          </Field>

          {/* Category */}
          <Field label={t("dialog.fields.category")} error={errors.category?.message} required>
            <Controller
              control={control}
              name="category"
              render={({ field }) => (
                <Select value={field.value ?? ""} onValueChange={field.onChange}>
                  <SelectTrigger
                    className={cn("w-full bg-card", errors.category && "border-destructive")}
                  >
                    <SelectValue placeholder={t("dialog.placeholders.category")} />
                  </SelectTrigger>
                  <SelectContent>
                    {ANNOUNCEMENT_CATEGORIES.map((c) => (
                      <SelectItem key={c} value={c}>
                        {t(`category.${c}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          </Field>

          {/* Audience */}
          <Field label={t("dialog.fields.audience")} error={errors.audience?.message} required>
            <Controller
              control={control}
              name="audience"
              render={({ field }) => (
                <Select value={field.value ?? ""} onValueChange={field.onChange}>
                  <SelectTrigger
                    className={cn("w-full bg-card", errors.audience && "border-destructive")}
                  >
                    <SelectValue placeholder={t("dialog.placeholders.audience")} />
                  </SelectTrigger>
                  <SelectContent>
                    {ANNOUNCEMENT_AUDIENCES.map((a) => (
                      <SelectItem key={a} value={a}>
                        {t(`audience.${a}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          </Field>

          {/* Specific recipients — only when audience === "specific" */}
          {audience === "specific" && (
            <Field label={t("dialog.fields.specificUsers")} required>
              <Controller
                control={control}
                name="targetUserIds"
                render={({ field }) => (
                  <RecipientMultiSelect
                    value={field.value ?? []}
                    onChange={field.onChange}
                    error={errors.targetUserIds?.message}
                  />
                )}
              />
            </Field>
          )}

          {/* Image (optional) */}
          <Field label={t("dialog.fields.image")} error={errors.imageUrl?.message}>
            <Controller
              control={control}
              name="imageUrl"
              render={({ field }) => (
                <ImageUploadField
                  value={field.value ?? undefined}
                  onChange={(url) => field.onChange(url ?? undefined)}
                />
              )}
            />
          </Field>

          {/* Phase-2: sends immediately. Scheduling is intentionally not wired. */}
          <p className="text-[11px] text-muted-foreground bg-muted/50 border border-border rounded px-3 py-2">
            {t("dialog.scheduleComingSoon")}
          </p>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={create.isPending}
            >
              {t("dialog.cancel")}
            </Button>
            <Button
              type="submit"
              disabled={create.isPending}
              className="bg-primary text-primary-foreground hover:bg-primary/90 rounded-[var(--radius-pill)]"
            >
              {create.isPending ? t("dialog.sending") : t("dialog.sendNow")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ─── History table row ─────────────────────────────────────────────────────────

function HistoryRow({ ann, t }: { ann: Announcement; t: ReturnType<typeof useTranslations> }) {
  const sentAt = formatDate(ann.sentAt);
  return (
    <TableRow className="hover:bg-muted/30">
      <TableCell>
        <p className="text-sm font-medium text-foreground">{ann.title}</p>
      </TableCell>
      <TableCell>
        <Badge className="text-[10px] border font-normal bg-muted text-muted-foreground border-border">
          {t(`audience.${ann.audience}`)}
        </Badge>
      </TableCell>
      <TableCell>
        <Badge className="text-[10px] border font-normal bg-muted text-muted-foreground border-border">
          {t(`category.${ann.category}`)}
        </Badge>
      </TableCell>
      <TableCell>
        <p className="text-sm text-muted-foreground">{sentAt ?? t("table.notSent")}</p>
      </TableCell>
      <TableCell className="text-end">
        <Badge
          className={cn(
            "text-[10px] px-2.5 py-0.5 rounded-full border font-medium",
            statusBadgeClass(ann.status)
          )}
        >
          {t(`status.${ann.status}`)}
        </Badge>
      </TableCell>
    </TableRow>
  );
}

// ─── Page ──────────────────────────────────────────────────────────────────────

export default function AnnouncementsPage() {
  const t = useTranslations("admin.announcements");
  const [dialogOpen, setDialogOpen] = useState(false);

  const { data, isLoading, isError } = useAnnouncements();
  const announcements = data?.items ?? [];

  return (
    <div className="space-y-4">
      {/* Page header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold text-foreground">{t("title")}</h1>
        <Button
          size="sm"
          onClick={() => setDialogOpen(true)}
          className="h-9 gap-2 bg-primary text-primary-foreground hover:bg-primary/90 rounded-[var(--radius-pill)]"
        >
          <Plus className="h-4 w-4" />
          {t("newButton")}
        </Button>
      </div>

      {/* History table */}
      <div className="bg-card rounded-[var(--radius)] border border-border overflow-hidden">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="text-start">{t("table.title")}</TableHead>
                <TableHead className="text-start">{t("table.audience")}</TableHead>
                <TableHead className="text-start">{t("table.category")}</TableHead>
                <TableHead className="text-start">{t("table.sentAt")}</TableHead>
                <TableHead className="text-end">{t("table.status")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={5} className="text-center py-10 text-muted-foreground">
                    {t("loading")}
                  </TableCell>
                </TableRow>
              ) : isError ? (
                <TableRow>
                  <TableCell colSpan={5} className="text-center py-10 text-destructive">
                    {t("loadError")}
                  </TableCell>
                </TableRow>
              ) : announcements.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="text-center py-10 text-muted-foreground">
                    {t("table.empty")}
                  </TableCell>
                </TableRow>
              ) : (
                announcements.map((ann) => <HistoryRow key={ann.id} ann={ann} t={t} />)
              )}
            </TableBody>
          </Table>
        </div>
      </div>

      {/* Composer */}
      <ComposerDialog open={dialogOpen} onOpenChange={setDialogOpen} />
    </div>
  );
}
