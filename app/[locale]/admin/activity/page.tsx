"use client";

// Activity Log — the readable face of the system-wide `audit_log`.
//
// The rows were always written; what was missing was everything that makes them
// usable. This screen used to collapse each one to a generated sentence
// ("admin updated rider #4f2a1c"), never read the before/after payload, printed
// the SAME fallback operator code on every row so every entry looked like the
// same admin, and shipped a Filter button and an Export button that did nothing.
// A security question — "who changed this rider's phone number, and to what" —
// was unanswerable from the one screen built to answer it.

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Search, Filter, Download, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button/button";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/tailwindUtils/utils";
import { AuditFieldDiff, diffAuditPayload } from "@/components/shared/audit-field-diff";
import { useAuditLog, type AuditLogItem } from "@/hooks/use-foodgo";
import { toast } from "sonner";
import { formatTenantDate, formatTenantTime, tenantTodayYmd } from "@/lib/dates/tenant-time";

/** `audit_log.actorType` is a strict ENUM on the backend — a value outside it is
 *  rejected on write, so this list is the whole vocabulary, not a sample. */
const ACTOR_TYPES = [
  "admin",
  "supervisor",
  "vendor",
  "rider",
  "customer",
  "system",
  "cron",
  "api_client",
] as const;

/** Sentinel for "no filter". An empty string is not a legal <Select> item value. */
const ANY = "__any__";

function roleBadgeClass(actorType: string): string {
  const lower = actorType.toLowerCase();
  if (lower === "rider") return "bg-success/10 text-success border-success/20";
  if (lower === "vendor") return "bg-info/10 text-info border-info/20";
  if (lower === "admin") return "bg-accent/10 text-accent border-accent/20";
  return "bg-muted text-muted-foreground border-border";
}

function formatDate(iso: string): { date: string; time: string } {
  try {
    const d = new Date(iso);
    return {
      date: formatTenantDate(d, {
        locale: "en-US",
        month: "short",
        day: "2-digit",
        year: "numeric",
      }),
      time: formatTenantTime(d, { locale: "en-US", hour12: false }),
    };
  } catch {
    return { date: iso, time: "" };
  }
}

function buildDescription(item: AuditLogItem): string {
  const id = item.entityId ? `#${item.entityId.slice(0, 8)}` : "";
  return `${item.actorType} ${item.action.replace(/_/g, " ")} ${item.entityType} ${id}`.trim();
}

/** The audit payload pair for a row, tolerating both column spellings. */
function payloadOf(item: AuditLogItem) {
  return { before: item.beforeJsonb ?? item.before, after: item.afterJsonb ?? item.after };
}

function csvCell(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

export default function ActivityLogPage() {
  const t = useTranslations("admin.activity");
  const tCommon = useTranslations("admin.common");

  const [search, setSearch] = useState("");
  const [showFilters, setShowFilters] = useState(false);
  const [entityType, setEntityType] = useState<string>(ANY);
  const [actorType, setActorType] = useState<string>(ANY);
  const [action, setAction] = useState<string>(ANY);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  // Server-side filtering: audit.service already supports every one of these, so
  // narrowing here reads one page of the RIGHT rows instead of 100 rows the
  // client then throws away. `search` stays client-side — it is a free-text
  // convenience over the loaded page, not a query the API offers.
  const query = useMemo(
    () => ({
      limit: 100,
      ...(entityType !== ANY ? { entityType } : {}),
      ...(actorType !== ANY ? { actorType } : {}),
      ...(action !== ANY ? { action } : {}),
      ...(from ? { from } : {}),
      ...(to ? { to } : {}),
    }),
    [entityType, actorType, action, from, to]
  );

  const { data, isLoading, isError } = useAuditLog(query);
  const allItems = useMemo<AuditLogItem[]>(() => data?.items ?? [], [data]);

  const items = allItems.filter((item) =>
    search
      ? item.action.toLowerCase().includes(search.toLowerCase()) ||
        item.actorType.toLowerCase().includes(search.toLowerCase()) ||
        item.entityType.toLowerCase().includes(search.toLowerCase()) ||
        (item.actorName ?? "").toLowerCase().includes(search.toLowerCase())
      : true
  );

  // Options come from the rows actually present, so the vocabulary can never
  // drift from the backend's. The active value is unioned in, otherwise applying
  // a filter empties the list it was chosen from and the <Select> shows blank.
  const entityOptions = useMemo(
    () =>
      [
        ...new Set([
          ...allItems.map((i) => i.entityType),
          ...(entityType !== ANY ? [entityType] : []),
        ]),
      ]
        .filter(Boolean)
        .sort(),
    [allItems, entityType]
  );
  const actionOptions = useMemo(
    () =>
      [...new Set([...allItems.map((i) => i.action), ...(action !== ANY ? [action] : [])])]
        .filter(Boolean)
        .sort(),
    [allItems, action]
  );

  const activeFilterCount = [
    entityType !== ANY,
    actorType !== ANY,
    action !== ANY,
    Boolean(from),
    Boolean(to),
  ].filter(Boolean).length;

  function clearFilters() {
    setEntityType(ANY);
    setActorType(ANY);
    setAction(ANY);
    setFrom("");
    setTo("");
  }

  /**
   * Export exactly what is on screen. It goes through the SAME diff helper the
   * rows render with, so the masking applies to the file too — this table is an
   * audit trail, and a CSV that leaks a value the UI hides would be worse than
   * having no export at all (which is what the button did before).
   */
  function exportCsv() {
    if (items.length === 0) {
      toast.info(t("exportEmpty"));
      return;
    }
    const header = [
      "occurredAt",
      "actorType",
      "actor",
      "actorId",
      "action",
      "entityType",
      "entityId",
      "changes",
    ];
    const rows = items.map((item) => {
      const { before, after } = payloadOf(item);
      const changes = diffAuditPayload(before, after)
        .map((c) =>
          c.masked
            ? `${c.key}: ${t("masked")}`
            : `${c.key}: ${JSON.stringify(c.before ?? null)} -> ${JSON.stringify(c.after ?? null)}`
        )
        .join("; ");
      return [
        item.occurredAt,
        item.actorType,
        item.actorName ?? item.actorCode ?? "",
        item.actorId ?? "",
        item.action,
        item.entityType,
        item.entityId,
        changes,
      ].map((v) => csvCell(String(v)));
    });

    const csv = [header.map(csvCell).join(","), ...rows.map((r) => r.join(","))].join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
    const a = document.createElement("a");
    a.href = url;
    // PKT day, not the UTC one: the rows inside are stamped in PKT, so an
    // export taken at 02:00 PKT must not be filed under yesterday's date.
    a.download = `activity-log-${tenantTodayYmd()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold text-foreground">{t("title")}</h1>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowFilters((v) => !v)}
            aria-expanded={showFilters}
            className="h-9 gap-2"
          >
            <Filter className="h-4 w-4" />
            {showFilters ? t("filters.hide") : t("filters.show")}
            {activeFilterCount > 0 && (
              <Badge className="ms-1 rounded-full bg-primary/10 text-primary border-primary/20 px-1.5 py-0 text-[10px]">
                {activeFilterCount}
              </Badge>
            )}
          </Button>
          <div className="relative">
            <Search className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
            <Input
              placeholder={tCommon("search")}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="ps-9 h-9 w-48 text-sm bg-card"
            />
          </div>
          <Button
            size="sm"
            onClick={exportCsv}
            className="h-9 gap-2 bg-primary text-primary-foreground hover:bg-primary/90 rounded-[var(--radius-pill)]"
          >
            <Download className="h-4 w-4" />
            {t("exportLogs")}
          </Button>
        </div>
      </div>

      {showFilters && (
        <div className="bg-card rounded-[var(--radius)] border border-border p-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <label className="space-y-1.5">
              <span className="text-xs font-medium text-muted-foreground">
                {t("filters.entityType")}
              </span>
              <Select value={entityType} onValueChange={setEntityType}>
                <SelectTrigger className="h-9 bg-background">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ANY}>{t("filters.all")}</SelectItem>
                  {entityOptions.map((option) => (
                    <SelectItem key={option} value={option}>
                      {option}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </label>

            <label className="space-y-1.5">
              <span className="text-xs font-medium text-muted-foreground">
                {t("filters.actorType")}
              </span>
              <Select value={actorType} onValueChange={setActorType}>
                <SelectTrigger className="h-9 bg-background">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ANY}>{t("filters.all")}</SelectItem>
                  {ACTOR_TYPES.map((option) => (
                    <SelectItem key={option} value={option}>
                      {option}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </label>

            <label className="space-y-1.5">
              <span className="text-xs font-medium text-muted-foreground">
                {t("filters.action")}
              </span>
              <Select value={action} onValueChange={setAction}>
                <SelectTrigger className="h-9 bg-background">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ANY}>{t("filters.all")}</SelectItem>
                  {actionOptions.map((option) => (
                    <SelectItem key={option} value={option}>
                      {option}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </label>

            <label className="space-y-1.5">
              <span className="text-xs font-medium text-muted-foreground">{t("filters.from")}</span>
              <Input
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                className="h-9 bg-background"
              />
            </label>

            <label className="space-y-1.5">
              <span className="text-xs font-medium text-muted-foreground">{t("filters.to")}</span>
              <Input
                type="date"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                className="h-9 bg-background"
              />
            </label>
          </div>

          {activeFilterCount > 0 && (
            <div className="mt-3 flex items-center justify-between gap-3">
              <p className="text-xs text-muted-foreground">
                {t("filters.applied", { count: activeFilterCount })}
              </p>
              <Button variant="ghost" size="sm" onClick={clearFilters} className="h-8 gap-1.5">
                <X className="h-3.5 w-3.5" />
                {t("filters.clear")}
              </Button>
            </div>
          )}
        </div>
      )}

      <div className="bg-card rounded-[var(--radius)] border border-border overflow-hidden">
        {isLoading ? (
          <div className="text-center py-12 text-muted-foreground">{tCommon("loading")}</div>
        ) : isError ? (
          <div className="text-center py-12 text-destructive">{tCommon("error")}</div>
        ) : items.length === 0 ? (
          <div className="text-center py-12 text-muted-foreground">{t("empty")}</div>
        ) : (
          <div className="divide-y divide-border">
            {items.map((item) => {
              const { date, time } = formatDate(item.occurredAt);
              const actorDisplay = item.actorType.charAt(0).toUpperCase() + item.actorType.slice(1);
              // The operator, as far as the row can actually prove. This used to
              // print a hardcoded "A - 01" on EVERY row, so a feed of edits by
              // five different admins read as one person's work. A shortened
              // actorId is far less pretty and far more true.
              const actorIdentity =
                item.actorName ||
                item.actorCode ||
                (item.actorId ? `#${String(item.actorId).slice(0, 8)}` : t("actorUnknown"));
              const { before, after } = payloadOf(item);

              return (
                <div
                  key={item.id}
                  className="grid grid-cols-1 gap-3 px-6 py-4 hover:bg-muted/20 md:grid-cols-[160px_1fr_1.4fr_90px] md:gap-4"
                >
                  {/* Date + time */}
                  <div>
                    <p className="text-sm font-semibold text-foreground">{date}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">{time}</p>
                  </div>

                  {/* User */}
                  <div className="min-w-0">
                    <p className="text-xs text-muted-foreground">{t("columns.user")}</p>
                    <p className="text-sm font-medium text-foreground mt-0.5 truncate">
                      {actorDisplay} ({actorIdentity})
                    </p>
                    <p className="text-xs text-muted-foreground mt-0.5">{buildDescription(item)}</p>
                  </div>

                  {/* What changed — the whole point of the screen. */}
                  <div className="min-w-0">
                    <p className="text-xs text-muted-foreground">{t("columns.changes")}</p>
                    <AuditFieldDiff className="mt-0.5" before={before} after={after} />
                  </div>

                  {/* Role badge */}
                  <div className="flex items-start md:justify-end">
                    <Badge
                      className={cn(
                        "text-[10px] px-2.5 py-0.5 rounded-full border font-medium",
                        roleBadgeClass(item.actorType)
                      )}
                    >
                      {actorDisplay}
                    </Badge>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
