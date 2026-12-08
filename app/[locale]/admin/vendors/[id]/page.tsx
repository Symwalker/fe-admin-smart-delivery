"use client";

import { use, useState, useEffect, useMemo } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useForm, type FieldErrors } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import {
  ArrowLeft,
  Banknote,
  Building2,
  MapPin,
  Package,
  PackageCheck,
  PackageX,
  Plus,
  RotateCcw,
  Search,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button/button";
import { VendorAreaRatesSection } from "@/components/shared/vendor-area-rates-section";
import { VendorIndoljBranchIds } from "@/components/shared/vendor-indolj-branch-ids";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Breadcrumbs } from "@/components/shared/breadcrumbs";
import { CoordinatePickerMapLoader } from "@/components/shared/coordinate-picker-map-loader";
import { cn } from "@/lib/tailwindUtils/utils";
import { resolveMediaUrl } from "@/validations/field-contracts";
import {
  useVendorById,
  useVendorPendingCod,
  useOrdersList,
  useVendorBranchesAdmin,
  useCreateBranch,
  useUpdateBranch,
  useZonesList,
  type AdminBranch,
  type Order,
} from "@/hooks/use-foodgo";
import { branchSchema, type BranchFormValues } from "@/validations/adminValidation";
import { firstErrorMessage } from "@/lib/forms/first-error-message";
import {
  OrderStatusBadge,
  VendorWalletTypeBadge,
  useLifecycleStatusLabel,
} from "@/components/shared/order-badges";
import { ORDER_STATUS_FILTERS } from "@/lib/orders/status-filters";
import { formatTenantDate } from "@/lib/dates/tenant-time";
import { formatMoneyWithCurrency, DEFAULT_CURRENCY } from "@/lib/money/money";

// ─── Helpers ─────────────────────────────────────────────────────────────────

// Status chip comes from components/shared/order-badges.tsx (VB#7).

function StatCard({
  label,
  value,
  icon,
  iconBg,
  className,
}: {
  label: string;
  value: string | number;
  icon: React.ReactNode;
  iconBg: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "bg-card rounded-[var(--radius)] border border-border p-4 flex items-center gap-4",
        className
      )}
    >
      <div
        className={cn("w-11 h-11 rounded-full flex items-center justify-center shrink-0", iconBg)}
      >
        {icon}
      </div>
      <div>
        <p className="text-xl font-bold tabular-nums text-foreground" dir="ltr">
          {value}
        </p>
        <p className="text-xs text-muted-foreground">{label}</p>
      </div>
    </div>
  );
}

/** Sentinel for "no filter" — a Radix Select item cannot carry an empty value. */
const ALL = "all";

function RecentOrdersTable({
  orders,
  empty,
  showAll = false,
}: {
  orders: Order[];
  empty: string;
  /** A search/filter is active: list every match, not just the latest 10. */
  showAll?: boolean;
}) {
  return (
    <div className="overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="text-start">Order #</TableHead>
            <TableHead className="text-start">Customer</TableHead>
            <TableHead className="text-start">Status</TableHead>
            <TableHead className="text-start">Total</TableHead>
            <TableHead className="text-start">Date</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {orders.length === 0 ? (
            <TableRow>
              <TableCell colSpan={5} className="text-center py-8 text-muted-foreground">
                {empty}
              </TableCell>
            </TableRow>
          ) : (
            (showAll ? orders : orders.slice(0, 10)).map((order) => (
              <TableRow key={order.id} className="hover:bg-muted/30">
                <TableCell>
                  <p className="font-mono text-xs font-semibold">{order.orderNumber}</p>
                </TableCell>
                <TableCell>
                  <p className="text-xs font-medium">{order.customerName}</p>
                  <p className="text-[10px] text-muted-foreground">{order.customerAddress}</p>
                </TableCell>
                <TableCell>
                  <OrderStatusBadge order={order} />
                </TableCell>
                <TableCell>
                  <p className="text-xs tabular-nums">
                    {order.currency} {Number(order.orderTotal).toLocaleString()}
                  </p>
                </TableCell>
                <TableCell>
                  <p className="text-xs text-muted-foreground">
                    {formatTenantDate(order.createdAt)}
                  </p>
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </div>
  );
}

// ─── Branches table ───────────────────────────────────────────────────────────

function BranchesTable({
  branches,
  zoneNameById,
  empty,
  columns,
  statusLabels,
  vendorId,
  deliveryAreasLabel,
  t,
}: {
  branches: AdminBranch[];
  /** zoneId → display name, so the Zone column reads as a place, not a uuid. */
  zoneNameById?: Map<string, string>;
  empty: string;
  columns: Record<string, string>;
  statusLabels: { active: string; inactive: string };
  vendorId: string;
  deliveryAreasLabel: string;
  t: ReturnType<typeof useTranslations>;
}) {
  // The row that is open for editing. Null = closed. Keyed by the whole branch
  // (not just an id) so the dialog can seed its form without a second lookup.
  const [editing, setEditing] = useState<AdminBranch | null>(null);

  return (
    <div className="overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="text-start">{columns.name}</TableHead>
            <TableHead className="text-start">{columns.address}</TableHead>
            <TableHead className="text-start">{columns.zone}</TableHead>
            <TableHead className="text-start">{columns.phone}</TableHead>
            <TableHead className="text-start">{columns.coordinates}</TableHead>
            <TableHead className="text-start">{columns.status}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {branches.length === 0 ? (
            <TableRow>
              <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">
                {empty}
              </TableCell>
            </TableRow>
          ) : (
            branches.map((branch) => (
              <TableRow
                key={branch.id}
                onClick={() => setEditing(branch)}
                className="hover:bg-muted/30 cursor-pointer"
                title={deliveryAreasLabel}
              >
                <TableCell>
                  <p className="text-xs font-semibold">{branch.name}</p>
                </TableCell>
                <TableCell>
                  <p className="text-xs text-muted-foreground max-w-[160px] truncate">
                    {branch.address}
                  </p>
                </TableCell>
                <TableCell>
                  <p className="text-xs text-muted-foreground">
                    {branch.zoneId ? (zoneNameById?.get(branch.zoneId) ?? branch.zoneId) : "—"}
                  </p>
                </TableCell>
                <TableCell>
                  <p className="text-xs text-muted-foreground">{branch.phone ?? "—"}</p>
                </TableCell>
                <TableCell>
                  {branch.lat != null && branch.lng != null ? (
                    <p className="text-[10px] font-mono text-muted-foreground tabular-nums whitespace-nowrap">
                      {Number(branch.lat).toFixed(4)}, {Number(branch.lng).toFixed(4)}
                    </p>
                  ) : (
                    <p className="text-xs text-muted-foreground">—</p>
                  )}
                </TableCell>
                <TableCell>
                  <Badge
                    className={cn(
                      "text-[10px] px-2 py-0.5 rounded-full border font-medium",
                      branch.isActive !== false
                        ? "bg-[#00AA2F]/10 text-[#00AA2F] border-[#00AA2F]/20"
                        : "bg-muted text-muted-foreground border-border"
                    )}
                  >
                    {branch.isActive !== false ? statusLabels.active : statusLabels.inactive}
                  </Badge>
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>

      {/* ONE dialog for whichever row is open — mounted outside the table so it
          is not unmounted by a re-render of the row that opened it. */}
      <BranchDialog
        vendorId={vendorId}
        t={t}
        branch={editing}
        open={editing != null}
        onOpenChange={(next) => {
          if (!next) setEditing(null);
        }}
        showTrigger={false}
      />
    </div>
  );
}

// ─── Add Branch Dialog ────────────────────────────────────────────────────────

/**
 * One dialog, two modes.
 *
 * Pass `branch` to EDIT it (PATCH), omit it to ADD one (POST). The fields are
 * identical, so forking this into an AddBranchDialog and an EditBranchDialog
 * would mean two copies of the same six FormFields drifting apart — the exact
 * duplication that put the same phone rule in eight files.
 *
 * In edit mode the branch's delivery-area CSV is mounted INSIDE the dialog:
 * clicking a branch should open everything about that branch in one place,
 * which is where operators kept looking for it.
 */
function BranchDialog({
  vendorId,
  t,
  branch = null,
  open: controlledOpen,
  onOpenChange: controlledOnOpenChange,
  showTrigger = true,
}: {
  vendorId: string;
  t: ReturnType<typeof useTranslations>;
  /** Present = edit mode. */
  branch?: AdminBranch | null;
  /** Controlled open, for the row-click entry point (no visible trigger). */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  showTrigger?: boolean;
}) {
  const isEdit = branch != null;
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const open = controlledOpen ?? uncontrolledOpen;
  const setOpen = controlledOnOpenChange ?? setUncontrolledOpen;

  const { data: zonesData, isLoading: zonesLoading, isError: zonesError } = useZonesList();
  const { mutateAsync: createBranch, isPending: creating } = useCreateBranch();
  const { mutateAsync: updateBranch, isPending: updating } = useUpdateBranch();
  const isPending = creating || updating;

  const form = useForm<BranchFormValues>({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    resolver: zodResolver(branchSchema) as any,
    defaultValues: {
      name: branch?.name ?? "",
      address: branch?.address ?? "",
      phone: branch?.phone ?? "",
      zoneId: branch?.zoneId ?? "",
      lat: (branch?.lat as number | undefined) ?? (undefined as unknown as number),
      lng: (branch?.lng as number | undefined) ?? (undefined as unknown as number),
    },
  });

  // Re-seed when a DIFFERENT branch row is opened. defaultValues is only read on
  // first mount, so without this the second branch you click shows the first
  // one's values — and you would silently PATCH the wrong details onto it.
  useEffect(() => {
    if (!open) return;
    form.reset({
      name: branch?.name ?? "",
      address: branch?.address ?? "",
      phone: branch?.phone ?? "",
      zoneId: branch?.zoneId ?? "",
      lat: (branch?.lat as number | undefined) ?? (undefined as unknown as number),
      lng: (branch?.lng as number | undefined) ?? (undefined as unknown as number),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, branch?.id]);

  async function onSubmit(values: BranchFormValues) {
    try {
      if (isEdit && branch) {
        await updateBranch({
          id: branch.id,
          vendorId,
          zoneId: values.zoneId,
          name: values.name,
          address: values.address,
          phone: values.phone || undefined,
          lat: values.lat,
          lng: values.lng,
        });
        toast.success(t("branches.dialog.editSuccess"));
      } else {
        await createBranch({
          vendorId,
          zoneId: values.zoneId,
          name: values.name,
          address: values.address,
          phone: values.phone || undefined,
          lat: values.lat,
          lng: values.lng,
        });
        toast.success(t("branches.dialog.success"));
        form.reset();
      }
      setOpen(false);
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : ((err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
            t("branches.dialog.error"));
      toast.error(t("branches.dialog.error"), { description: msg });
    }
  }

  // Same latent class as the vendor-create bug: without onInvalid, handleSubmit
  // swallows an invalid form — no request, no toast, a Save that "does nothing".
  function onInvalid(errors: FieldErrors<BranchFormValues>) {
    toast.error(t("branches.dialog.error"), { description: firstErrorMessage(errors) });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {/* Edit mode or hidden trigger has no trigger button. */}
      {!isEdit && showTrigger && (
        <DialogTrigger asChild>
          <Button
            size="sm"
            className="h-8 rounded-[var(--radius-pill)] text-xs px-3 gap-1.5 bg-primary text-primary-foreground hover:bg-primary/90"
          >
            <Plus className="h-3.5 w-3.5" />
            {t("branches.addBranch")}
          </Button>
        </DialogTrigger>
      )}
      <DialogContent
        className={cn("max-h-[88vh] overflow-y-auto", isEdit ? "sm:max-w-3xl" : "sm:max-w-md")}
      >
        <DialogHeader>
          <DialogTitle className="text-base font-semibold">
            {t(isEdit ? "branches.dialog.editTitle" : "branches.dialog.title")}
          </DialogTitle>
          <DialogDescription className="text-sm text-muted-foreground">
            {t("branches.dialog.description")}
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form
            onSubmit={form.handleSubmit(onSubmit, onInvalid)}
            noValidate
            className="space-y-4 pt-1"
          >
            {/* Name */}
            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-xs font-medium">
                    {t("branches.dialog.fields.name")}
                    <span className="text-destructive ms-0.5">*</span>
                  </FormLabel>
                  <FormControl>
                    <Input
                      placeholder={t("branches.dialog.placeholders.name")}
                      className="bg-background text-sm h-9"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage className="text-xs" />
                </FormItem>
              )}
            />

            {/* Address */}
            <FormField
              control={form.control}
              name="address"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-xs font-medium">
                    {t("branches.dialog.fields.address")}
                    <span className="text-destructive ms-0.5">*</span>
                  </FormLabel>
                  <FormControl>
                    <Input
                      placeholder={t("branches.dialog.placeholders.address")}
                      className="bg-background text-sm h-9"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage className="text-xs" />
                </FormItem>
              )}
            />

            {/* Phone */}
            <FormField
              control={form.control}
              name="phone"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-xs font-medium">
                    {t("branches.dialog.fields.phone")}
                  </FormLabel>
                  <FormControl>
                    <Input
                      type="tel"
                      dir="ltr"
                      placeholder={t("branches.dialog.placeholders.phone")}
                      className="bg-background text-sm h-9 ltr"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage className="text-xs" />
                </FormItem>
              )}
            />

            {/* Zone */}
            <FormField
              control={form.control}
              name="zoneId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-xs font-medium">
                    {t("branches.dialog.fields.zone")}
                    <span className="text-destructive ms-0.5">*</span>
                  </FormLabel>
                  <Select onValueChange={field.onChange} value={field.value}>
                    <FormControl>
                      <SelectTrigger
                        className={cn(
                          "bg-background text-sm h-9",
                          form.formState.errors.zoneId && "border-destructive"
                        )}
                      >
                        {zonesLoading ? (
                          <span className="text-muted-foreground text-xs">
                            {t("branches.dialog.zonesLoading")}
                          </span>
                        ) : zonesError ? (
                          <span className="text-destructive text-xs">
                            {t("branches.dialog.zonesError")}
                          </span>
                        ) : (
                          <SelectValue placeholder={t("branches.dialog.placeholders.zone")} />
                        )}
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {(zonesData?.items ?? []).map((zone) => (
                        <SelectItem key={zone.id} value={zone.id}>
                          {zone.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormMessage className="text-xs" />
                </FormItem>
              )}
            />

            {/* Map picker — click the map or drag the pin to set the branch
                location; two-way sync with the numeric fields below (typing
                coordinates moves the pin). */}
            <CoordinatePickerMapLoader
              lat={form.watch("lat")}
              lng={form.watch("lng")}
              height={220}
              onChange={({ lat, lng }) => {
                form.setValue("lat", lat, { shouldValidate: true, shouldDirty: true });
                form.setValue("lng", lng, { shouldValidate: true, shouldDirty: true });
              }}
            />

            {/* Lat / Lng — side-by-side */}
            <div className="grid grid-cols-2 gap-3">
              <FormField
                control={form.control}
                name="lat"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-xs font-medium">
                      {t("branches.dialog.fields.lat")}
                      <span className="text-destructive ms-0.5">*</span>
                    </FormLabel>
                    <FormControl>
                      <Input
                        type="number"
                        step="any"
                        dir="ltr"
                        placeholder={t("branches.dialog.placeholders.lat")}
                        className={cn(
                          "bg-background text-sm h-9 ltr",
                          form.formState.errors.lat && "border-destructive"
                        )}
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
                name="lng"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-xs font-medium">
                      {t("branches.dialog.fields.lng")}
                      <span className="text-destructive ms-0.5">*</span>
                    </FormLabel>
                    <FormControl>
                      <Input
                        type="number"
                        step="any"
                        dir="ltr"
                        placeholder={t("branches.dialog.placeholders.lng")}
                        className={cn(
                          "bg-background text-sm h-9 ltr",
                          form.formState.errors.lng && "border-destructive"
                        )}
                        value={field.value ?? ""}
                        onChange={(e) => field.onChange(e.target.valueAsNumber)}
                      />
                    </FormControl>
                    <FormMessage className="text-xs" />
                  </FormItem>
                )}
              />
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9"
                onClick={() => setOpen(false)}
                disabled={isPending}
              >
                {t("branches.dialog.cancel")}
              </Button>
              <Button
                type="submit"
                size="sm"
                className="h-9 bg-primary text-primary-foreground hover:bg-primary/90 rounded-[var(--radius-pill)] min-w-[100px]"
                disabled={isPending || zonesLoading}
              >
                {isPending ? (
                  <span className="flex items-center gap-2">
                    <span className="animate-spin rounded-full h-3.5 w-3.5 border-2 border-current border-t-transparent" />
                    {t("branches.dialog.submitting")}
                  </span>
                ) : (
                  t(isEdit ? "branches.dialog.editSubmit" : "branches.dialog.submit")
                )}
              </Button>
            </DialogFooter>
          </form>
        </Form>

        {/* The branch's own delivery-area CSV, in the same dialog. Same
            VendorAreaRatesSection the vendor edit screen mounts, opened already
            pointed at this branch — not a second uploader. */}
        {isEdit && branch && (
          <div className="border-t border-border pt-4 mt-2">
            <VendorAreaRatesSection vendorId={vendorId} initialBranchId={branch.id} />
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

// ─── Page ────────────────────────────────────────────────────────────────────

export default function VendorDetailPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = use(params);
  const t = useTranslations("admin.vendorDetail");
  const tCommon = useTranslations("admin.common");
  const router = useRouter();

  const { data: vendor, isLoading, isError } = useVendorById(id);
  // COD Pending Amount — the same inbound-only figure as the All Vendors column.
  const { data: pendingCod, isLoading: pendingCodLoading } = useVendorPendingCod(id);
  const { data: ordersData, isLoading: ordersLoading } = useOrdersList({
    vendorId: id,
    limit: 100,
  });
  const {
    data: branches,
    isLoading: branchesLoading,
    isError: branchesError,
  } = useVendorBranchesAdmin(id);

  const orders = useMemo(() => ordersData?.orders ?? [], [ordersData?.orders]);
  const { data: zonesData } = useZonesList();
  const zoneNameById = useMemo(
    () => new Map((zonesData?.items ?? []).map((z) => [z.id, z.name])),
    [zonesData?.items]
  );
  const statusLabel = useLifecycleStatusLabel();

  // Branches — search + status + zone, all client-side over the loaded list.
  const [branchSearch, setBranchSearch] = useState("");
  const [branchStatus, setBranchStatus] = useState<string>(ALL);
  const [branchZone, setBranchZone] = useState<string>(ALL);
  const branchZoneIds = useMemo(
    () => [...new Set((branches ?? []).map((b) => b.zoneId).filter((z): z is string => !!z))],
    [branches]
  );
  const shownBranches = useMemo(() => {
    const q = branchSearch.trim().toLowerCase();
    return (branches ?? []).filter((b) => {
      const active = b.isActive !== false;
      if (branchStatus === "active" && !active) return false;
      if (branchStatus === "inactive" && active) return false;
      if (branchZone !== ALL && b.zoneId !== branchZone) return false;
      if (!q) return true;
      return [b.name, b.address, b.phone, b.zoneId ? zoneNameById.get(b.zoneId) : null]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [branches, branchSearch, branchStatus, branchZone, zoneNameById]);

  // Recent orders — search + lifecycle status, over the loaded orders (limit 100).
  const [orderSearch, setOrderSearch] = useState("");
  const [orderStatus, setOrderStatus] = useState<string>(ALL);
  const ordersFiltered = orderSearch.trim() !== "" || orderStatus !== ALL;
  const shownOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return orders.filter((o) => {
      if (orderStatus !== ALL && o.status !== orderStatus) return false;
      if (!q) return true;
      return [o.orderNumber, o.customerName, o.customerAddress, o.customerPhone]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [orders, orderSearch, orderStatus]);

  const breadcrumbItems = [
    { title: t("breadcrumb.dashboard"), link: `/${locale}/admin` },
    { title: t("breadcrumb.allVendors"), link: `/${locale}/admin/vendors` },
    { title: t("breadcrumb.detail"), link: `/${locale}/admin/vendors/${id}` },
  ];

  // Derived stats from orders
  const totalOrders = orders.length;
  const activeCount = orders.filter((o) =>
    [
      "assigned",
      "on_route_to_pickup",
      "arrived_at_vendor",
      "order_picked_up",
      "on_the_way",
      "arrived_at_customer",
    ].includes(o.status)
  ).length;
  const unassignedCount = orders.filter((o) => o.status === "pending_assignment").length;
  const returnedCount = orders.filter(
    (o) => o.status === "failed_delivery" || o.status === "conflicted"
  ).length;

  const initials = vendor
    ? vendor.name
        .split(" ")
        .slice(0, 2)
        .map((n) => n[0])
        .join("")
        .toUpperCase()
    : "—";

  return (
    <div className="space-y-5">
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

      {isLoading && (
        <div className="flex items-center justify-center py-20 text-muted-foreground">
          {tCommon("loading")}
        </div>
      )}

      {isError && (
        <div className="flex items-center justify-center py-20 text-destructive">
          {tCommon("error")}
        </div>
      )}

      {vendor && (
        <>
          {/* Header */}
          <div className="bg-card rounded-[var(--radius)] border border-border p-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-center gap-4">
                <div className="relative w-14 h-14 rounded-[var(--radius)] bg-info/10 text-info font-bold text-xl flex items-center justify-center shrink-0 overflow-hidden">
                  {initials}
                  {vendor.logoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      // Resolve the stored path — a relative `/uploads/…` value
                      // resolves against the ADMIN origin and silently 404s,
                      // leaving the initials showing as if no logo were set.
                      src={resolveMediaUrl(vendor.logoUrl) ?? undefined}
                      alt={vendor.name}
                      className="absolute inset-0 h-full w-full object-cover"
                      onError={(e) => {
                        e.currentTarget.style.display = "none";
                      }}
                    />
                  ) : null}
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h1 className="text-xl font-bold text-foreground">{vendor.name}</h1>
                    <Badge
                      className={cn(
                        "text-[10px] px-2 py-0.5 rounded-full border font-medium",
                        vendor.isActive
                          ? "bg-[#00AA2F]/10 text-[#00AA2F] border-[#00AA2F]/20"
                          : "bg-muted text-muted-foreground border-border"
                      )}
                    >
                      {vendor.isActive ? t("status.active") : t("status.inactive")}
                    </Badge>
                    {/* Wallet type — the money axis an admin has to know BEFORE
                        touching this vendor's settlements, and the thing the
                        edit form is about to let them change. It governs new
                        orders only (orders.walletTypeAtOrder snapshots it), so
                        the badge's tooltip carries that caveat rather than this
                        header restating it. Same component as both vendor
                        forms; falls back to the backend column default. */}
                    <VendorWalletTypeBadge walletType={vendor.walletType ?? "cash_wallet"} />
                  </div>
                  {vendor.ownerName && (
                    <p className="text-sm text-muted-foreground mt-0.5">{vendor.ownerName}</p>
                  )}
                  {vendor.address && (
                    <p className="text-xs text-muted-foreground flex items-center gap-1 mt-1">
                      <MapPin className="h-3 w-3 shrink-0" />
                      {vendor.address}
                    </p>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  className="h-9 rounded-[var(--radius-pill)] text-xs px-4 border-destructive text-destructive hover:bg-destructive/10"
                >
                  {t("deactivate")}
                </Button>
                <Button
                  size="sm"
                  className="h-9 rounded-[var(--radius-pill)] text-xs px-4 bg-primary text-primary-foreground hover:bg-primary/90"
                  onClick={() => router.push(`/${locale}/admin/vendors/${id}/edit`)}
                >
                  {t("editVendor")}
                </Button>
              </div>
            </div>
          </div>

          {/* Stat cards + map */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="grid grid-cols-2 gap-3">
              <StatCard
                label={t("stats.totalOrders")}
                value={totalOrders}
                icon={<Package className="h-5 w-5 text-info" />}
                iconBg="bg-info/10"
              />
              <StatCard
                label={t("stats.active")}
                value={activeCount}
                icon={<PackageCheck className="h-5 w-5 text-[#00AA2F]" />}
                iconBg="bg-[#00AA2F]/10"
              />
              <StatCard
                label={t("stats.unassigned")}
                value={unassignedCount}
                icon={<PackageX className="h-5 w-5 text-warning" />}
                iconBg="bg-warning/10"
              />
              <StatCard
                label={t("stats.returned")}
                value={returnedCount}
                icon={<RotateCcw className="h-5 w-5 text-destructive" />}
                iconBg="bg-destructive/10"
              />
              {/* COD Pending Amount (3F) — INBOUND ONLY: cash riders are holding
                  FOR this vendor, exactly what the All Vendors column shows. It
                  was missing here because the detail endpoint is a raw row with
                  no stats pipeline; see useVendorPendingCod. Spans the row so a
                  money figure isn't squeezed into a count-sized tile. */}
              <StatCard
                label={t("stats.pendingCod")}
                value={
                  pendingCodLoading
                    ? "…"
                    : pendingCod != null
                      ? formatMoneyWithCurrency(pendingCod, locale, DEFAULT_CURRENCY)
                      : "—"
                }
                icon={<Banknote className="h-5 w-5 text-primary" />}
                iconBg="bg-primary/10"
                className="col-span-2"
              />
            </div>

            {/* Map placeholder */}
            <div className="lg:col-span-2 bg-muted/20 rounded-[var(--radius)] border border-border min-h-44 flex flex-col items-center justify-center gap-3 text-muted-foreground">
              <div className="w-12 h-12 rounded-full bg-muted flex items-center justify-center">
                <MapPin className="h-5 w-5 opacity-40" />
              </div>
              <p className="text-sm font-medium">{t("mapPlaceholder")}</p>
            </div>
          </div>

          {/* Branches card */}
          <Card className="gap-0 py-0">
            <CardHeader className="px-5 py-4 border-b border-border">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Building2 className="h-4 w-4 text-muted-foreground" />
                  <CardTitle className="text-sm font-semibold">{t("branches.title")}</CardTitle>
                  {!branchesLoading && !branchesError && (
                    <Badge className="bg-muted text-muted-foreground border-border text-[10px] px-1.5 py-0 rounded-full">
                      {branches?.length ?? 0}
                    </Badge>
                  )}
                </div>
                <BranchDialog vendorId={id} t={t} />
              </div>
              {(branches?.length ?? 0) > 0 && (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
                    <Input
                      placeholder={tCommon("search")}
                      aria-label={tCommon("search")}
                      value={branchSearch}
                      onChange={(e) => setBranchSearch(e.target.value)}
                      className="ps-9 h-8 w-48 text-xs bg-background"
                    />
                  </div>
                  <Select value={branchStatus} onValueChange={setBranchStatus}>
                    <SelectTrigger
                      size="sm"
                      className="h-8 w-36 text-xs bg-background"
                      aria-label={t("branches.statusFilterLabel")}
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={ALL}>{t("branches.allStatuses")}</SelectItem>
                      <SelectItem value="active">{t("branches.status.active")}</SelectItem>
                      <SelectItem value="inactive">{t("branches.status.inactive")}</SelectItem>
                    </SelectContent>
                  </Select>
                  {branchZoneIds.length > 1 && (
                    <Select value={branchZone} onValueChange={setBranchZone}>
                      <SelectTrigger
                        size="sm"
                        className="h-8 w-40 text-xs bg-background"
                        aria-label={t("branches.zoneFilterLabel")}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={ALL}>{t("branches.allZones")}</SelectItem>
                        {branchZoneIds.map((zid) => (
                          <SelectItem key={zid} value={zid}>
                            {zoneNameById.get(zid) ?? zid}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </div>
              )}
            </CardHeader>
            <CardContent className="p-0">
              {branchesLoading ? (
                <div className="p-5 space-y-2">
                  <Skeleton className="h-8 w-full" />
                  <Skeleton className="h-8 w-full" />
                  <Skeleton className="h-8 w-3/4" />
                </div>
              ) : branchesError ? (
                <p className="text-center py-8 text-destructive text-sm">{t("branches.error")}</p>
              ) : (
                <BranchesTable
                  vendorId={id}
                  t={t}
                  deliveryAreasLabel={t("branches.deliveryAreas")}
                  branches={shownBranches}
                  zoneNameById={zoneNameById}
                  empty={(branches?.length ?? 0) > 0 ? t("branches.noMatch") : t("branches.empty")}
                  columns={{
                    name: t("branches.columns.name"),
                    address: t("branches.columns.address"),
                    zone: t("branches.columns.zone"),
                    phone: t("branches.columns.phone"),
                    status: t("branches.columns.status"),
                    coordinates: t("branches.columns.coordinates"),
                  }}
                  statusLabels={{
                    active: t("branches.status.active"),
                    inactive: t("branches.status.inactive"),
                  }}
                />
              )}
            </CardContent>
          </Card>

          {/* The branch ids Indolj put in their order URL. READ ONLY, and on the
              DETAIL page rather than behind Edit: handing a partner their
              configuration is an ops lookup, not an edit. Directly under
              Branches because it is those branches' ids it lists. The merchant
              id itself is edited on the Edit screen. */}
          <VendorIndoljBranchIds vendorId={id} />

          {/* Recent orders table */}
          <Card className="gap-0 py-0">
            <CardHeader className="px-5 py-4 border-b border-border">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <CardTitle className="text-sm font-semibold">{t("recentOrders.title")}</CardTitle>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
                    <Input
                      placeholder={tCommon("search")}
                      aria-label={tCommon("search")}
                      value={orderSearch}
                      onChange={(e) => setOrderSearch(e.target.value)}
                      className="ps-9 h-8 w-48 text-xs bg-background"
                    />
                  </div>
                  <Select value={orderStatus} onValueChange={setOrderStatus}>
                    <SelectTrigger
                      size="sm"
                      className="h-8 w-44 text-xs bg-background"
                      aria-label={t("recentOrders.statusFilterLabel")}
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={ALL}>{t("recentOrders.allStatuses")}</SelectItem>
                      {ORDER_STATUS_FILTERS.map((s) => (
                        <SelectItem key={s} value={s}>
                          {statusLabel(s)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              {ordersLoading ? (
                <p className="text-center py-8 text-muted-foreground text-sm">
                  {tCommon("loading")}
                </p>
              ) : (
                <RecentOrdersTable
                  orders={shownOrders}
                  showAll={ordersFiltered}
                  empty={
                    orders.length > 0 && ordersFiltered
                      ? t("recentOrders.noMatch")
                      : t("recentOrders.empty")
                  }
                />
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
