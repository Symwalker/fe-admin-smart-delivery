"use client";

// components/settlement/settlement-history.tsx
//
// VB#1 / VB#10 — the settlement HISTORY view.
//
// The existing Individual/Batch tabs only ever asked for `status=active`, so a
// settlement disappeared from the admin the moment its PIN was used. This tab
// asks for `status=all` and is the record of what actually happened.
//
// Three things this fixes specifically:
//   1. Pick & Pay rows render. They come back as `settlementType: 'pick_and_pay'`
//      with `settledAtPickup: true`, and get their own green "Paid at Pickup"
//      badge so they read differently from a settlement still owed.
//   2. The All / Settle with Vendor / Settle with Admin tabs filter correctly.
//      The tab is sent to the server as `settleTo` AND re-applied client-side —
//      if the server ignores the param, an unfiltered response would otherwise
//      make every tab look identical.
//   3. Day / week / month date filtering plus a free-text search.
//
// Mounted by BOTH portals. `GET /settlement` is role-scoped server-side, so the
// vendor sees only their own rows from the same component.
//
// RTL: the table uses text-start/text-end, numbers and dates are pinned dir="ltr".

import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Search, X, KeyRound, Layers, User } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/tailwindUtils/utils";
import { ExportMenu } from "@/components/settlement/export-menu";
import { exportTable, type ExportFormat } from "@/lib/export/export-table";
import {
  useSettlements,
  type SettlementListItem,
  type SettlementOrderLine,
} from "@/hooks/use-foodgo";
import { localDayRangeParams } from "@/lib/dates/local-day-range";
import { formatMoneyWithCurrency, DEFAULT_CURRENCY } from "@/lib/money/money";
import {
  addTenantDays,
  formatTenantDate,
  tenantDayEndMs,
  tenantDayStartMs,
  tenantTodayYmd,
} from "@/lib/dates/tenant-time";

// ─── Settle-to tabs ───────────────────────────────────────────────────────────

const SETTLE_TO_TABS = ["all", "vendor", "admin"] as const;
type SettleToTab = (typeof SETTLE_TO_TABS)[number];

// ─── Date presets ─────────────────────────────────────────────────────────────

const DATE_PRESETS = ["all", "day", "week", "month"] as const;
type DatePreset = (typeof DATE_PRESETS)[number];

/**
 * Resolve a preset to an inclusive [from, to] pair of YYYY-MM-DD days.
 *
 * The days are PAKISTAN days. The previous version built them from a browser
 * `Date` (`d.getFullYear()/getMonth()/getDate()`, then `from.setDate(... - 6)`)
 * on the reasoning that local beats `toISOString()`. That reasoning was half
 * right — UTC is indeed wrong — but the business day is a PKT day, not the
 * viewer's. On a UTC machine between 19:00 and 24:00 UTC (00:00–05:00 PKT) the
 * browser still calls it yesterday, so `localDayRangeParams` and
 * `tenantDayStartMs`/`EndMs` below would faithfully bracket the WRONG PKT day:
 * both passes agreed with each other and both were a day behind the vendor
 * looking at the same screen.
 *
 * The arithmetic now runs on the PKT day itself via `addTenantDays`, so nothing
 * in this path ever touches the browser's calendar.
 */
export function presetRange(preset: DatePreset): { dateFrom?: string; dateTo?: string } {
  if (preset === "all") return {};
  const today = tenantTodayYmd();
  // "today + N back", so the window is inclusive of today: 7 days = today − 6.
  const back = preset === "week" ? 6 : preset === "month" ? 29 : 0;
  return { dateFrom: addTenantDays(today, -back), dateTo: today };
}

// ─── Row helpers ──────────────────────────────────────────────────────────────

/**
 * The per-order columns for a list row.
 *
 * ⚠️ GET /settlement does NOT ship these flat on the item — the backend nests
 * them per covered order in `orders[]` (hydrateOrders), and the route's response
 * schema only declares them there, so `item.tripId` / `item.customerName` /
 * `item.codCollection` / `item.deliveryFee` are ALWAYS undefined on this list.
 * Reading them flat rendered "—" in four columns and made Trip-ID search match
 * nothing, silently. Single-order settlements (incl. every Pick & Pay row) read
 * through to their one order; batch rows keep the aggregate rendering (count +
 * batch total). Flat values still win first so a backend that later ships them
 * flat needs no client change.
 */
export function settlementRowFields(item: SettlementListItem): {
  tripId: string | null;
  orderNumber: string | null;
  customerName: string | null;
  codCollection: string | number | null;
  deliveryFee: string | number | null;
  singleOrder: SettlementOrderLine | null;
} {
  const singleOrder = item.orders && item.orders.length === 1 ? item.orders[0] : null;
  return {
    tripId:
      item.tripId ?? singleOrder?.tripId ?? singleOrder?.orderNumber ?? item.orderNumber ?? null,
    orderNumber: item.orderNumber ?? singleOrder?.orderNumber ?? null,
    customerName: item.customerName ?? singleOrder?.customerName ?? null,
    codCollection: item.codCollection ?? singleOrder?.codCollection ?? null,
    deliveryFee: item.deliveryFee ?? singleOrder?.deliveryFee ?? null,
    singleOrder,
  };
}

/**
 * Everything the free-text search matches for one row. Includes every covered
 * order's Trip ID / order # / customer so a batch settlement is findable by any
 * order inside it — the flat item carries none of those (see settlementRowFields).
 */
export function settlementSearchHaystack(item: SettlementListItem): string {
  return [
    item.tripId,
    item.orderNumber,
    item.customerName,
    item.riderName,
    item.vendorName,
    ...(item.orders ?? []).flatMap((o) => [o.tripId, o.orderNumber, o.customerName]),
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

/** The settlement's own date. `expiresAt` is the PIN TTL and is NOT the date. */
function rowDate(item: SettlementListItem): Date | null {
  // settledAt (PIN verifiedAt) → the covered order's own money-moved date →
  // PIN creation. The middle fallback matters for Pick & Pay rows, where the
  // order settled at the counter regardless of the PIN's lifecycle stamps.
  const single = item.orders && item.orders.length === 1 ? item.orders[0] : null;
  const raw = item.settledAt ?? single?.date ?? item.createdAt;
  if (!raw) return null;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Format an amount the same way the sibling settlement tables do ("PKR 1,250").
 * The settlement endpoints don't carry a per-row currency, so the prefix is
 * fixed here exactly as it is in admin/settlements and vendor/settlements.
 */
function money(value: number | string | null | undefined, locale = "en"): string | null {
  // DELEGATES to lib/money/money — it does not re-spell the rule. A local
  // `PKR ${n.toLocaleString()}` formats in the VIEWER's browser locale, not the
  // page's, so an Urdu page could render Latin digits and an Arabic-locale
  // browser could render Eastern-Arabic ones in an otherwise English table.
  // The null return is this component's own contract (missing money renders as
  // an em dash, not "PKR 0.00") and is kept.
  if (value === null || value === undefined || value === "") return null;
  if (Number.isNaN(Number(value))) return null;
  return formatMoneyWithCurrency(value, locale, DEFAULT_CURRENCY);
}

/**
 * Chip tone for a settlement row's status.
 *
 * ⚠️ The API vocabulary is the pin_events ENUM — 'issued' | 'verified' |
 * 'expired' | 'failed' (pinEvent.model.js); the service returns `pe.status`
 * untranslated. The original 'active'/'used' cases matched NOTHING the list
 * ever sends, so on the history tab — the first surface to show non-active
 * rows — every settled ('verified') row fell to the default grey chip with the
 * raw English word, in all three locales. Both vocabularies are kept: the real
 * enum first, the aliases in case a future backend maps them.
 */
export function settlementStatusClass(status: string): string {
  switch (status) {
    case "issued":
    case "active":
      return "bg-success/10 text-success border-success/20";
    case "verified":
    case "used":
      return "bg-info/10 text-info border-info/20";
    case "expired":
      return "bg-destructive/10 text-destructive border-destructive/20";
    case "failed":
      return "bg-destructive/10 text-destructive border-destructive/20";
    default:
      return "bg-muted/20 text-muted-foreground border-border";
  }
}

/** True when this row is a Pick & Pay settlement (cash taken at the counter). */
function isPickAndPay(item: SettlementListItem): boolean {
  return item.settlementType === "pick_and_pay" || item.settledAtPickup === true;
}

function SettlementTypeBadge({ item, t }: { item: SettlementListItem; t: TFn }) {
  if (isPickAndPay(item)) {
    return (
      <Badge className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full border border-success/30 bg-success/10 text-success font-medium w-fit">
        <KeyRound className="h-3 w-3 shrink-0" />
        {t("history.type.pick_and_pay")}
      </Badge>
    );
  }
  if (item.settlementType === "batch") {
    return (
      <Badge className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full border border-info/30 bg-info/10 text-info font-medium w-fit">
        <Layers className="h-3 w-3 shrink-0" />
        {t("history.type.batch")}
      </Badge>
    );
  }
  if (item.settlementType === "single") {
    return (
      <Badge className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full border border-primary/30 bg-primary/10 text-primary font-medium w-fit">
        <User className="h-3 w-3 shrink-0" />
        {t("history.type.single")}
      </Badge>
    );
  }
  return null;
}

type TFn = ReturnType<typeof useTranslations>;

// ─── Component ────────────────────────────────────────────────────────────────

interface SettlementHistoryProps {
  onRowClick?: (pinEventId: string) => void;
  /**
   * Where the Download menu renders. The owning page wants it on the tabs row
   * (right-aligned, beside the History tab) rather than inside this card, but
   * the menu needs THIS component's filtered rows — so the page hands over a
   * mount node and the menu is portalled into it. Without a slot it falls back
   * to rendering inline above the table.
   */
  exportSlot?: HTMLElement | null;
}

export function SettlementHistory({ onRowClick, exportSlot }: SettlementHistoryProps) {
  const t = useTranslations("admin.settlements");
  const tCommon = useTranslations("admin.common");

  const [tab, setTab] = useState<SettleToTab>("all");
  const [preset, setPreset] = useState<DatePreset>("all");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [search, setSearch] = useState("");
  const [exporting, setExporting] = useState(false);

  // An explicit from/to always wins over the preset pills.
  const range =
    customFrom || customTo
      ? { dateFrom: customFrom || undefined, dateTo: customTo || undefined }
      : presetRange(preset);

  const { data, isLoading, isError } = useSettlements("all", {
    // The SERVER applies these as instants (`new Date(param)` — midnight UTC for
    // a bare day string), so a bare YYYY-MM-DD pair excluded most of the chosen
    // end day, and the "Day" preset (dateFrom === dateTo) became an EMPTY range:
    // >= midnight AND <= the same midnight. Send the local day's boundary
    // instants instead; the client-side re-filter below keeps the same local-day
    // semantics, so the two passes agree.
    ...localDayRangeParams(range.dateFrom, range.dateTo),
    ...(tab === "all" ? {} : { settleTo: tab }),
  });

  const rows = useMemo(() => {
    let list: SettlementListItem[] = data?.items ?? [];

    // Re-apply the tab client-side. If the backend ignores `settleTo`, filtering
    // only server-side would leave all three tabs showing the same rows — which
    // is exactly the "tabs don't filter" half of this bug.
    if (tab !== "all") list = list.filter((i) => i.settleTo === tab);

    // Same reasoning for dates: `rowDate` is the settlement date, never expiresAt.
    // These are the SAME PKT bounds `localDayRangeParams` puts on the wire above,
    // so the client pass and the server pass describe one window rather than two
    // that drift apart by five hours on a non-PKT machine.
    const from = tenantDayStartMs(range.dateFrom);
    const to = tenantDayEndMs(range.dateTo);
    if (from !== null || to !== null) {
      list = list.filter((i) => {
        const d = rowDate(i);
        // Keep undated rows rather than hiding history the backend hasn't
        // stamped yet — a missing date is a gap, not a non-match.
        if (!d) return true;
        const stamp = d.getTime();
        if (from !== null && stamp < from) return false;
        if (to !== null && stamp > to) return false;
        return true;
      });
    }

    // Free-text search is client-side ON PURPOSE: `GET /settlement` validates with
    // additionalProperties:false, so an unrecognised `q` would 400 the whole list.
    // The list is unpaginated, so this searches everything that was fetched.
    // Matching runs over the NESTED order lines too — the flat item does not
    // carry tripId/orderNumber/customerName at all (see settlementRowFields).
    const q = search.trim().toLowerCase();
    if (q) {
      list = list.filter((i) => settlementSearchHaystack(i).includes(q));
    }

    return list;
  }, [data?.items, tab, range.dateFrom, range.dateTo, search]);

  const filtersActive =
    tab !== "all" || preset !== "all" || !!customFrom || !!customTo || search.trim() !== "";

  function resetFilters() {
    setTab("all");
    setPreset("all");
    setCustomFrom("");
    setCustomTo("");
    setSearch("");
  }

  /**
   * Download what the table is showing. `rows` is the list AFTER the tab, date
   * and search passes, so an active filter exports only its matches and no
   * filter exports everything fetched — the file never disagrees with the screen.
   * Cells are rendered with the same helpers as HistoryRow (same fallbacks, same
   * money/date formatting) rather than from raw API fields, for the same reason.
   */
  async function handleExport(format: ExportFormat) {
    if (rows.length === 0 || exporting) return;
    const settleToLabel = (item: SettlementListItem) =>
      item.settleTo === "vendor" ? t("settleToVendor") : t("settleToAdmin");
    const statusLabel = (item: SettlementListItem) =>
      t.has(`statusBadge.${item.status}`) ? t(`statusBadge.${item.status}`) : item.status;
    const typeLabel = (item: SettlementListItem) => {
      if (isPickAndPay(item)) return t("history.type.pick_and_pay");
      if (item.settlementType === "batch" || item.settlementType === "single") {
        return t(`history.type.${item.settlementType}`);
      }
      return "";
    };

    const today = tenantTodayYmd();
    const span =
      range.dateFrom || range.dateTo ? `${range.dateFrom ?? ""}_${range.dateTo ?? ""}` : today;
    const subtitle = [
      t(`history.settleTo.${tab}`),
      range.dateFrom || range.dateTo
        ? `${range.dateFrom ?? ""} - ${range.dateTo ?? ""}`
        : t("history.range.all"),
      search.trim() ? `"${search.trim()}"` : null,
    ]
      .filter(Boolean)
      .join(" · ");

    setExporting(true);
    try {
      await exportTable(format, {
        fileName: `${t("history.export.fileName")}-${span}`,
        title: t("history.export.title"),
        subtitle,
        rows,
        columns: [
          { header: t("history.columns.tripId"), value: (i) => settlementRowFields(i).tripId },
          { header: t("history.export.columns.type"), value: typeLabel },
          {
            header: t("history.columns.date"),
            value: (i) => {
              const d = rowDate(i);
              return d ? formatTenantDate(d) : "";
            },
          },
          {
            header: t("history.columns.orderNumber"),
            value: (i) =>
              settlementRowFields(i).orderNumber ??
              (i.orderCount > 1 ? t("history.orderCount", { count: i.orderCount }) : ""),
          },
          {
            header: t("history.columns.customerName"),
            value: (i) => settlementRowFields(i).customerName,
          },
          { header: t("history.columns.riderName"), value: (i) => i.riderName },
          {
            header: t("history.columns.codCollection"),
            value: (i) => money(settlementRowFields(i).codCollection) ?? money(i.total),
          },
          {
            header: t("history.columns.deliveryFee"),
            value: (i) => money(settlementRowFields(i).deliveryFee),
          },
          { header: t("columns.settleTo"), value: settleToLabel },
          { header: t("columns.status"), value: statusLabel },
        ],
      });
    } catch {
      toast.error(t("history.export.failed"));
    } finally {
      setExporting(false);
    }
  }

  // Exports `rows` — the filtered list — so it follows whatever the pills,
  // dates and search currently say.
  const exportMenu = (
    <ExportMenu
      onExport={(format) => void handleExport(format)}
      disabled={isLoading || rows.length === 0}
      pending={exporting}
      className="text-xs"
    />
  );

  return (
    <div className="space-y-4">
      {exportSlot ? (
        createPortal(exportMenu, exportSlot)
      ) : (
        <div className="flex justify-end">{exportMenu}</div>
      )}

      {/* Settle-to tabs + date presets + search */}
      <div className="bg-card rounded-[var(--radius)] border border-border p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          {SETTLE_TO_TABS.map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setTab(value)}
              className={cn(
                "px-3 py-1 text-xs rounded-full border font-medium transition-colors",
                tab === value
                  ? "bg-primary text-primary-foreground border-primary"
                  : "bg-transparent text-muted-foreground border-border hover:bg-muted/50"
              )}
            >
              {t(`history.settleTo.${value}`)}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {DATE_PRESETS.map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => {
                  setPreset(value);
                  // Picking a preset clears any explicit range, otherwise the
                  // explicit one would keep winning and the pill would do nothing.
                  setCustomFrom("");
                  setCustomTo("");
                }}
                className={cn(
                  "px-3 py-1 text-xs rounded-full border font-medium transition-colors",
                  preset === value && !customFrom && !customTo
                    ? "bg-foreground text-background border-foreground"
                    : "bg-transparent text-muted-foreground border-border hover:bg-muted/50"
                )}
              >
                {t(`history.range.${value}`)}
              </button>
            ))}
          </div>

          <div className="flex items-end gap-2">
            <div className="space-y-1">
              <label className="block text-[11px] font-medium text-muted-foreground">
                {t("filters.dateFrom")}
              </label>
              <Input
                type="date"
                value={customFrom}
                max={customTo || undefined}
                onChange={(e) => setCustomFrom(e.target.value)}
                className="h-9 text-xs bg-background w-40"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-[11px] font-medium text-muted-foreground">
                {t("filters.dateTo")}
              </label>
              <Input
                type="date"
                value={customTo}
                min={customFrom || undefined}
                onChange={(e) => setCustomTo(e.target.value)}
                className="h-9 text-xs bg-background w-40"
              />
            </div>
          </div>

          <div className="relative flex-1 min-w-[180px]">
            <Search className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("history.searchPlaceholder")}
              aria-label={t("history.searchPlaceholder")}
              className="ps-9 h-9 text-sm bg-background"
            />
          </div>

          {filtersActive && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={resetFilters}
              className="h-9 text-xs text-muted-foreground"
            >
              <X className="h-3.5 w-3.5 me-1" />
              {t("filters.reset")}
            </Button>
          )}
        </div>
      </div>

      {/* Records */}
      <div className="bg-card rounded-[var(--radius)] border border-border overflow-hidden">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="text-start">{t("history.columns.tripId")}</TableHead>
                <TableHead className="text-start">{t("history.columns.date")}</TableHead>
                <TableHead className="text-start">{t("history.columns.orderNumber")}</TableHead>
                <TableHead className="text-start">{t("history.columns.customerName")}</TableHead>
                <TableHead className="text-start">{t("history.columns.riderName")}</TableHead>
                <TableHead className="text-start">{t("history.columns.codCollection")}</TableHead>
                <TableHead className="text-start">{t("history.columns.deliveryFee")}</TableHead>
                <TableHead className="text-start">{t("columns.settleTo")}</TableHead>
                <TableHead className="text-start">{t("columns.status")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={9} className="text-center py-8 text-muted-foreground">
                    {tCommon("loading")}
                  </TableCell>
                </TableRow>
              ) : isError ? (
                <TableRow>
                  <TableCell colSpan={9} className="text-center py-8 text-destructive">
                    {t("loadError")}
                  </TableCell>
                </TableRow>
              ) : rows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={9} className="text-center py-8 text-muted-foreground">
                    {filtersActive ? t("history.noMatch") : t("history.empty")}
                  </TableCell>
                </TableRow>
              ) : (
                rows.map((item) => (
                  <HistoryRow
                    key={item.pinEventId}
                    item={item}
                    t={t}
                    onClick={onRowClick ? () => onRowClick(item.pinEventId) : undefined}
                  />
                ))
              )}
            </TableBody>
          </Table>
        </div>
        <div className="flex items-center justify-between px-6 py-3 border-t border-border">
          <p className="text-xs text-muted-foreground">
            {t("history.count", { shown: rows.length, total: data?.count ?? 0 })}
          </p>
        </div>
      </div>
    </div>
  );
}

// ─── Row ──────────────────────────────────────────────────────────────────────

function HistoryRow({
  item,
  t,
  onClick,
}: {
  item: SettlementListItem;
  t: TFn;
  onClick?: () => void;
}) {
  const date = rowDate(item);
  const fields = settlementRowFields(item);
  const cod = money(fields.codCollection);
  const fee = money(fields.deliveryFee);
  const pickAndPay = isPickAndPay(item);

  return (
    <TableRow
      onClick={onClick}
      className={cn(
        onClick && "cursor-pointer",
        "hover:bg-muted/30",
        // Pick & Pay rows carry a tinted start-border so they are distinguishable
        // at a glance, not only by the badge.
        pickAndPay && "bg-success/5 border-s-2 border-s-success"
      )}
    >
      <TableCell>
        <div className="space-y-1">
          {/* Trip ID falls back to the order number — they are the same value in
              this system. Read via settlementRowFields: on this list the value
              lives on the nested order line, never flat on the item. */}
          <p className="font-mono text-xs font-semibold" dir="ltr">
            {fields.tripId ?? "—"}
          </p>
          <SettlementTypeBadge item={item} t={t} />
        </div>
      </TableCell>
      <TableCell>
        <p className="text-xs text-muted-foreground tabular-nums" dir="ltr">
          {date ? formatTenantDate(date) : "—"}
        </p>
      </TableCell>
      <TableCell>
        <p className="font-mono text-xs" dir="ltr">
          {/* A batch settlement covers many orders, so show the count instead. */}
          {fields.orderNumber ??
            (item.orderCount > 1 ? t("history.orderCount", { count: item.orderCount }) : "—")}
        </p>
      </TableCell>
      <TableCell>
        <p className="text-xs font-medium">{fields.customerName ?? "—"}</p>
      </TableCell>
      <TableCell>
        <p className="text-xs font-medium">{item.riderName ?? "—"}</p>
      </TableCell>
      <TableCell>
        <p className="text-xs font-semibold tabular-nums" dir="ltr">
          {/* Fall back to the settlement total: on a single-order row they are the
              same number, and showing a dash would read as "no cash collected". */}
          {cod ?? money(item.total) ?? "—"}
        </p>
      </TableCell>
      <TableCell>
        <p className="text-xs tabular-nums" dir="ltr">
          {fee ?? "—"}
        </p>
      </TableCell>
      <TableCell>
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
          {t.has(`statusBadge.${item.status}`) ? t(`statusBadge.${item.status}`) : item.status}
        </Badge>
      </TableCell>
    </TableRow>
  );
}
