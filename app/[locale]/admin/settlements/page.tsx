"use client";

import { use, useState, useMemo } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { Receipt, Wallet, X, History } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { SettlementHistory } from "@/components/settlement/settlement-history";
import { cn } from "@/lib/tailwindUtils/utils";
import { localDayRangeParams } from "@/lib/dates/local-day-range";
import { formatMoneyWithCurrency, DEFAULT_CURRENCY } from "@/lib/money/money";
import { useCurrentLocale } from "@/hooks/use-current-locale";
import {
  useSettlements,
  useSettlementsPerOrder,
  useVendorsList,
  type SettlementFilters,
  type SettlementListItem,
  type SettlementPerOrderItem,
  type AdminVendor,
} from "@/hooks/use-foodgo";

// ─── Status colour helper ─────────────────────────────────────────────────────

function settlementStatusClass(status: string): string {
  switch (status) {
    case "active":
      return "bg-success/10 text-success border-success/20";
    case "used":
      return "bg-info/10 text-info border-info/20";
    case "expired":
      return "bg-destructive/10 text-destructive border-destructive/20";
    default:
      return "bg-muted/20 text-muted-foreground border-border";
  }
}

// ─── Expiry countdown ─────────────────────────────────────────────────────────

function ExpiryCountdown({ expiresAt }: { expiresAt: string }) {
  const expiresDate = new Date(expiresAt);
  const now = new Date();
  const isExpired = expiresDate < now;

  if (isExpired) {
    return <span className="text-xs text-destructive font-medium">—</span>;
  }

  const diffMs = expiresDate.getTime() - now.getTime();
  const diffMins = Math.floor(diffMs / 60_000);
  const diffHrs = Math.floor(diffMins / 60);
  const diffDays = Math.floor(diffHrs / 24);

  let label: string;
  if (diffDays > 0) {
    label = `${diffDays}d ${diffHrs % 24}h`;
  } else if (diffHrs > 0) {
    label = `${diffHrs}h ${diffMins % 60}m`;
  } else {
    label = `${diffMins}m`;
  }

  return (
    <span
      className={cn(
        "text-xs font-medium",
        diffMins < 30 ? "text-warning" : "text-muted-foreground"
      )}
    >
      {label}
    </span>
  );
}

// ─── Settlement filter bar (#14) ──────────────────────────────────────────────
// Feeds the backend-accepted query params: dateFrom, dateTo, vendorId,
// orderNumber, riderName, amountMin, amountMax, settleTo. Keeps a local draft and
// only commits to the parent on Apply so text/amount typing doesn't spam the API.
// All layout uses logical Tailwind properties so it mirrors correctly in RTL.

const SETTLE_TO_ANY = "any";

type FilterDraft = {
  dateFrom: string;
  dateTo: string;
  vendorId: string; // "all" sentinel
  orderNumber: string;
  riderName: string;
  amountMin: string;
  amountMax: string;
  settleTo: string; // "any" sentinel
};

const EMPTY_DRAFT: FilterDraft = {
  dateFrom: "",
  dateTo: "",
  vendorId: "all",
  orderNumber: "",
  riderName: "",
  amountMin: "",
  amountMax: "",
  settleTo: SETTLE_TO_ANY,
};

/** Translate a draft into the typed filter object the hooks consume. */
function draftToFilters(draft: FilterDraft): SettlementFilters {
  const amountMin = draft.amountMin.trim() === "" ? undefined : Number(draft.amountMin);
  const amountMax = draft.amountMax.trim() === "" ? undefined : Number(draft.amountMax);
  return {
    // The two `<input type="date">` fields yield a bare YYYY-MM-DD, and the
    // server applies a range param as an INSTANT (`new Date(param)` — midnight
    // UTC). Sent raw, `dateTo` therefore cut the chosen end day at 05:00 PKT and
    // a same-day from/to pair produced an empty window. Send the PKT day's
    // boundary instants instead — the same fix settlement-history already uses.
    ...localDayRangeParams(draft.dateFrom, draft.dateTo),
    vendorId: draft.vendorId !== "all" ? draft.vendorId : undefined,
    orderNumber: draft.orderNumber.trim() || undefined,
    riderName: draft.riderName.trim() || undefined,
    amountMin: amountMin !== undefined && !Number.isNaN(amountMin) ? amountMin : undefined,
    amountMax: amountMax !== undefined && !Number.isNaN(amountMax) ? amountMax : undefined,
    settleTo:
      draft.settleTo === "admin" || draft.settleTo === "vendor" ? draft.settleTo : undefined,
  };
}

function activeFilterCount(filters: SettlementFilters): number {
  return Object.values(filters).filter((v) => v !== undefined).length;
}

function SettlementFilterBar({
  vendors,
  onApply,
  showSettleTo,
  t,
}: {
  vendors: AdminVendor[];
  onApply: (filters: SettlementFilters) => void;
  /** Batch settlements can settle to vendor OR admin; per-order is always vendor. */
  showSettleTo: boolean;
  t: ReturnType<typeof useTranslations>;
}) {
  const [draft, setDraft] = useState<FilterDraft>(EMPTY_DRAFT);

  function patch(part: Partial<FilterDraft>) {
    setDraft((d) => ({ ...d, ...part }));
  }

  function apply() {
    onApply(draftToFilters(draft));
  }

  function reset() {
    setDraft(EMPTY_DRAFT);
    onApply({});
  }

  return (
    <div className="bg-card rounded-[var(--radius)] border border-border p-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {/* Date from */}
        <div className="space-y-1.5">
          <Label className="text-[11px] font-medium text-muted-foreground">
            {t("filters.dateFrom")}
          </Label>
          <Input
            type="date"
            value={draft.dateFrom}
            onChange={(e) => patch({ dateFrom: e.target.value })}
            className="h-9 text-xs bg-background"
          />
        </div>

        {/* Date to */}
        <div className="space-y-1.5">
          <Label className="text-[11px] font-medium text-muted-foreground">
            {t("filters.dateTo")}
          </Label>
          <Input
            type="date"
            value={draft.dateTo}
            onChange={(e) => patch({ dateTo: e.target.value })}
            className="h-9 text-xs bg-background"
          />
        </div>

        {/* Vendor */}
        <div className="space-y-1.5">
          <Label className="text-[11px] font-medium text-muted-foreground">
            {t("filters.vendor")}
          </Label>
          <Select value={draft.vendorId} onValueChange={(v) => patch({ vendorId: v })}>
            <SelectTrigger className="h-9 text-xs bg-background">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("filters.allVendors")}</SelectItem>
              {vendors.map((v) => (
                <SelectItem key={v.id} value={v.id}>
                  {v.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Order number */}
        <div className="space-y-1.5">
          <Label className="text-[11px] font-medium text-muted-foreground">
            {t("filters.orderNumber")}
          </Label>
          <Input
            value={draft.orderNumber}
            onChange={(e) => patch({ orderNumber: e.target.value })}
            placeholder={t("filters.orderNumberPlaceholder")}
            className="h-9 text-xs bg-background"
          />
        </div>

        {/* Rider name */}
        <div className="space-y-1.5">
          <Label className="text-[11px] font-medium text-muted-foreground">
            {t("filters.riderName")}
          </Label>
          <Input
            value={draft.riderName}
            onChange={(e) => patch({ riderName: e.target.value })}
            placeholder={t("filters.riderNamePlaceholder")}
            className="h-9 text-xs bg-background"
          />
        </div>

        {/* Amount min */}
        <div className="space-y-1.5">
          <Label className="text-[11px] font-medium text-muted-foreground">
            {t("filters.amountMin")}
          </Label>
          <Input
            type="number"
            inputMode="decimal"
            value={draft.amountMin}
            onChange={(e) => patch({ amountMin: e.target.value })}
            placeholder="0"
            className="h-9 text-xs bg-background"
          />
        </div>

        {/* Amount max */}
        <div className="space-y-1.5">
          <Label className="text-[11px] font-medium text-muted-foreground">
            {t("filters.amountMax")}
          </Label>
          <Input
            type="number"
            inputMode="decimal"
            value={draft.amountMax}
            onChange={(e) => patch({ amountMax: e.target.value })}
            placeholder="0"
            className="h-9 text-xs bg-background"
          />
        </div>

        {/* Settle to (batch only) */}
        {showSettleTo && (
          <div className="space-y-1.5">
            <Label className="text-[11px] font-medium text-muted-foreground">
              {t("filters.settleTo")}
            </Label>
            <Select value={draft.settleTo} onValueChange={(v) => patch({ settleTo: v })}>
              <SelectTrigger className="h-9 text-xs bg-background">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={SETTLE_TO_ANY}>{t("filters.settleToAny")}</SelectItem>
                <SelectItem value="vendor">{t("settleToVendor")}</SelectItem>
                <SelectItem value="admin">{t("settleToAdmin")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        )}
      </div>

      {/* Actions */}
      <div className="flex items-center justify-end gap-2 mt-4">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={reset}
          className="h-8 text-xs text-muted-foreground"
        >
          <X className="h-3.5 w-3.5 me-1" />
          {t("filters.reset")}
        </Button>
        <Button
          type="button"
          size="sm"
          onClick={apply}
          className="h-8 text-xs bg-primary text-primary-foreground hover:bg-primary/90 rounded-[var(--radius-pill)] px-4"
        >
          {t("filters.apply")}
        </Button>
      </div>
    </div>
  );
}

// ─── Batch tab (existing table verbatim) ─────────────────────────────────────

function BatchRow({
  item,
  onView,
  t,
}: {
  item: SettlementListItem;
  onView: () => void;
  t: ReturnType<typeof useTranslations>;
}) {
  const locale = useCurrentLocale();
  const settleToLabel = item.settleTo === "vendor" ? t("settleToVendor") : t("settleToAdmin");

  return (
    <TableRow className="hover:bg-muted/30 cursor-pointer" onClick={onView}>
      <TableCell>
        <p className="text-xs font-medium">{item.riderName ?? "—"}</p>
      </TableCell>
      <TableCell>
        <p className="text-xs font-medium">{item.vendorName ?? "—"}</p>
      </TableCell>
      <TableCell>
        <p className="text-xs font-semibold tabular-nums">{item.orderCount}</p>
      </TableCell>
      <TableCell>
        <p className="text-xs font-semibold tabular-nums">
          {formatMoneyWithCurrency(item.total, locale, DEFAULT_CURRENCY)}
        </p>
      </TableCell>
      <TableCell>
        <div className="flex flex-wrap items-center gap-1">
          <Badge
            className={cn(
              "text-[10px] px-2 py-0.5 rounded-full border font-medium",
              item.settleTo === "vendor"
                ? "bg-info/10 text-info border-info/20"
                : "bg-primary/10 text-primary border-primary/20"
            )}
          >
            {settleToLabel}
          </Badge>
          {item.settlementMode === "vendor_direct" && (
            <Badge className="text-[10px] px-2 py-0.5 rounded-full border font-medium bg-success/10 text-success border-success/20">
              {t("directPayment")}
            </Badge>
          )}
        </div>
      </TableCell>
      <TableCell>
        <Badge
          className={cn(
            "text-[10px] px-2 py-0.5 rounded-full border font-medium capitalize",
            settlementStatusClass(item.status)
          )}
        >
          {item.status}
        </Badge>
      </TableCell>
      <TableCell>
        <ExpiryCountdown expiresAt={item.expiresAt} />
      </TableCell>
      <TableCell className="text-end">
        <Button
          size="sm"
          onClick={(e) => {
            e.stopPropagation();
            onView();
          }}
          className="bg-primary text-primary-foreground hover:bg-primary/90 rounded-[var(--radius-pill)] text-xs px-4"
        >
          {t("viewDetail")}
        </Button>
      </TableCell>
    </TableRow>
  );
}

function BatchTab({
  locale,
  t,
  tCommon,
}: {
  locale: string;
  t: ReturnType<typeof useTranslations>;
  tCommon: ReturnType<typeof useTranslations>;
}) {
  const router = useRouter();
  const [filters, setFilters] = useState<SettlementFilters>({});

  const { data: vendorsData } = useVendorsList();
  const vendors = vendorsData?.items ?? [];

  const { data, isLoading, isError } = useSettlements("active", filters);

  // GET /settlement applies NO purpose filter — it returns every active PIN,
  // single-order ones included. That is why a rider's individual settlement
  // appeared here: this tab was showing everything and calling it "Batch".
  // Now it shows what its name says, and the Individual tab owns the singles,
  // so one settlement is never listed under both.
  const items: SettlementListItem[] = useMemo(
    () => (data?.items ?? []).filter((i) => i.orderCount > 1),
    [data?.items]
  );
  const appliedCount = activeFilterCount(filters);

  return (
    <div className="space-y-4">
      <SettlementFilterBar vendors={vendors} onApply={setFilters} showSettleTo t={t} />
      {data && (
        <p className="text-xs text-muted-foreground">
          {appliedCount > 0
            ? t("filters.resultsFiltered", { count: items.length, filters: appliedCount })
            : `${items.length} ${items.length === 1 ? "settlement" : "settlements"}`}
        </p>
      )}
      <div className="bg-card rounded-[var(--radius)] border border-border overflow-hidden">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="text-start">{t("columns.rider")}</TableHead>
                <TableHead className="text-start">{t("columns.vendor")}</TableHead>
                <TableHead className="text-start">{t("columns.orders")}</TableHead>
                <TableHead className="text-start">{t("columns.total")}</TableHead>
                <TableHead className="text-start">{t("columns.settleTo")}</TableHead>
                <TableHead className="text-start">{t("columns.status")}</TableHead>
                <TableHead className="text-start">{t("columns.expires")}</TableHead>
                <TableHead className="text-end">{tCommon("viewDetail")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={8} className="text-center py-8 text-muted-foreground">
                    {tCommon("loading")}
                  </TableCell>
                </TableRow>
              ) : isError ? (
                <TableRow>
                  <TableCell colSpan={8} className="text-center py-8 text-destructive">
                    {t("loadError")}
                  </TableCell>
                </TableRow>
              ) : items.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="text-center py-8 text-muted-foreground">
                    {t("empty")}
                  </TableCell>
                </TableRow>
              ) : (
                items.map((item) => (
                  <BatchRow
                    key={item.pinEventId}
                    item={item}
                    t={t}
                    onView={() => router.push(`/${locale}/admin/settlements/${item.pinEventId}`)}
                  />
                ))
              )}
            </TableBody>
          </Table>
        </div>
        <div className="flex items-center justify-between px-6 py-3 border-t border-border">
          <p className="text-xs text-muted-foreground">
            1–{items.length} of {data?.count ?? 0}
          </p>
        </div>
      </div>
    </div>
  );
}

// ─── Individual tab ────────────────────────────────────────────────────────────

function IndividualTab({
  locale,
  t,
  tCommon,
}: {
  locale: string;
  t: ReturnType<typeof useTranslations>;
  tCommon: ReturnType<typeof useTranslations>;
}) {
  const router = useRouter();
  const [filters, setFilters] = useState<SettlementFilters>({});

  const { data: vendorsData } = useVendorsList();
  const vendors = vendorsData?.items ?? [];

  // vendorId travels via the dedicated 2nd arg (kept for back-compat) and the
  // rest via the filters.
  const { vendorId, ...restFilters } = filters;

  // `purposes: "all"` — INDIVIDUAL MEANS ONE ORDER, not "one order settled
  // with the vendor".
  //
  // settlement.service.js picks the purpose as
  //   settleTo === 'admin' ? 'settle_with_admin'
  //                        : (orderIds.length === 1 ? 'settle_per_order' : 'settle_bulk')
  // so settleTo wins over the count: a rider settling ONE order with the ADMIN
  // gets `settle_with_admin`. This tab used the endpoint's default filter
  // (`purpose = 'settle_per_order'`), which excluded that row structurally,
  // while the Batch tab applies no purpose filter and therefore showed it. A
  // rider would apply for an individual settlement and the admin could only
  // find it under Batch.
  const { data, isLoading, isError } = useSettlementsPerOrder("active", vendorId, {
    ...restFilters,
    purposes: "all",
  });

  // Widening also pulls in settle_bulk and pick_and_pay, so narrow to what
  // this tab means. `orderCount` is the server's own count of covered orders,
  // which is the honest test — a purpose whitelist here would have to be
  // re-edited every time a new one is added.
  const items: SettlementPerOrderItem[] = useMemo(
    () => (data?.items ?? []).filter((i) => i.orderCount === 1),
    [data?.items]
  );
  const appliedCount = activeFilterCount(filters);

  return (
    <div className="space-y-4">
      {/* Filter bar — per-order is always vendor-settled, so no settle-to filter */}
      <SettlementFilterBar vendors={vendors} onApply={setFilters} showSettleTo={false} t={t} />
      {data && (
        <p className="text-xs text-muted-foreground">
          {appliedCount > 0
            ? t("filters.resultsFiltered", { count: items.length, filters: appliedCount })
            : `${items.length} ${items.length === 1 ? "settlement" : "settlements"}`}
        </p>
      )}

      <div className="bg-card rounded-[var(--radius)] border border-border overflow-hidden">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="text-start">{t("columns.order")}</TableHead>
                <TableHead className="text-start">{t("columns.vendor")}</TableHead>
                <TableHead className="text-start">{t("columns.rider")}</TableHead>
                <TableHead className="text-start">{t("columns.total")}</TableHead>
                <TableHead className="text-start">{t("columns.settleTo")}</TableHead>
                <TableHead className="text-start">{t("columns.status")}</TableHead>
                <TableHead className="text-start">{t("columns.expires")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                    {tCommon("loading")}
                  </TableCell>
                </TableRow>
              ) : isError ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center py-8 text-destructive">
                    {t("loadError")}
                  </TableCell>
                </TableRow>
              ) : items.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                    {t("empty")}
                  </TableCell>
                </TableRow>
              ) : (
                items.map((item) => (
                  <TableRow
                    key={item.pinEventId}
                    className="hover:bg-muted/30 cursor-pointer"
                    onClick={() =>
                      router.push(`/${locale}/admin/orders/${item.orderId}?from=settlement`)
                    }
                  >
                    <TableCell>
                      <p className="font-mono text-xs font-semibold">{item.orderNumber}</p>
                    </TableCell>
                    <TableCell>
                      <p className="text-xs font-medium">{item.vendorName ?? "—"}</p>
                    </TableCell>
                    <TableCell>
                      <p className="text-xs font-medium">{item.riderName ?? "—"}</p>
                    </TableCell>
                    <TableCell>
                      <p className="text-xs font-semibold tabular-nums">
                        {formatMoneyWithCurrency(item.total, locale, DEFAULT_CURRENCY)}
                      </p>
                    </TableCell>
                    <TableCell>
                      {/* This tab used to be settle_per_order only, so "with
                          the vendor" could be left implied. It now also
                          carries single-order settle_with_admin rows, and WHO
                          the rider is settling with decides who has to act —
                          an admin reading this list needs to see which ones
                          are theirs. */}
                      <Badge
                        className={cn(
                          "text-[10px] px-2 py-0.5 rounded-full border font-medium",
                          item.settleTo === "vendor"
                            ? "bg-info/10 text-info border-info/20"
                            : "bg-primary/10 text-primary border-primary/20"
                        )}
                      >
                        {item.settleTo === "vendor" ? t("settleToVendor") : t("settleToAdmin")}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Badge
                        className={cn(
                          "text-[10px] px-2 py-0.5 rounded-full border font-medium capitalize",
                          settlementStatusClass(item.status)
                        )}
                      >
                        {item.status}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <ExpiryCountdown expiresAt={item.expiresAt} />
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
        <div className="flex items-center justify-between px-6 py-3 border-t border-border">
          <p className="text-xs text-muted-foreground">
            1–{items.length} of {data?.count ?? 0}
          </p>
        </div>
      </div>
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function SettlementsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = use(params);
  const t = useTranslations("admin.settlements");
  const tCommon = useTranslations("admin.common");
  const router = useRouter();
  const [exportSlot, setExportSlot] = useState<HTMLDivElement | null>(null);

  return (
    <div className="space-y-4">
      {/* Page header */}
      <div className="flex items-center gap-2">
        <Receipt className="h-5 w-5 text-primary shrink-0" />
        <h1 className="text-xl font-bold text-foreground">{t("title")}</h1>
      </div>

      <Tabs defaultValue="batch">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <TabsList>
            <TabsTrigger value="individual">
              <Wallet className="h-4 w-4" />
              {t("tabs.individual")}
            </TabsTrigger>
            <TabsTrigger value="batch">
              <Receipt className="h-4 w-4" />
              {t("tabs.batch")}
            </TabsTrigger>
            {/* VB#1 / VB#10 — the other two tabs only ever show status=active, so a
              settlement vanished the moment its PIN was used. */}
            <TabsTrigger value="history">
              <History className="h-4 w-4" />
              {t("history.tab")}
            </TabsTrigger>
          </TabsList>
          {/* Mount point for the History tab's Download menu (portalled in by
              SettlementHistory, so it only shows while that tab is open). */}
          <div ref={setExportSlot} className="ms-auto" />
        </div>

        <TabsContent value="individual" className="mt-4">
          <IndividualTab locale={locale} t={t} tCommon={tCommon} />
        </TabsContent>

        <TabsContent value="batch" className="mt-4">
          <BatchTab locale={locale} t={t} tCommon={tCommon} />
        </TabsContent>

        <TabsContent value="history" className="mt-4">
          <SettlementHistory
            exportSlot={exportSlot}
            onRowClick={(pinEventId) => router.push(`/${locale}/admin/settlements/${pinEventId}`)}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
