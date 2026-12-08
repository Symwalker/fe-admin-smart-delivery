"use client";

import { useTranslations } from "next-intl";
import { Search, Plus, KeyRound } from "lucide-react";
import { useRouter } from "next/navigation";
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
import { IssuePinDialog } from "@/components/shared/issue-pin-dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/tailwindUtils/utils";
import { useRidersList, useZonesList, type AdminRider } from "@/hooks/use-foodgo";
import { useMemo, useState } from "react";
import { useCurrentLocale } from "@/hooks/use-current-locale";
import { formatMoneyWithCurrency, DEFAULT_CURRENCY } from "@/lib/money/money";
import { RiderZoneNames } from "@/components/shared/rider-zone-names";
import { RiderAvatar } from "@/components/shared/rider-avatar";

// Extended rider type — walletBalance/totalOrders are being added to the API response.
// Handle their absence gracefully. `pendingCod` (3F) is typed on AdminRider
// itself, where its definition and the "never re-derive it" rule live.
type ExtendedRider = AdminRider & {
  totalOrders?: number;
  walletBalance?: number | string;
};

// rider.model.js availabilityStatus ENUM — the filter offers exactly these, nothing derived.
const RIDER_STATUSES = ["available", "on_break", "not_available", "on_ride"] as const;

/** Sentinel for "no filter" — a Radix Select item cannot carry an empty value. */
const ALL = "all";
/** Zone filter sentinel: riders with no zone assigned. */
const NO_ZONE = "__no_zone__";

/** Every text field an operator might type into the search box, lowercased. */
function riderSearchText(r: ExtendedRider, statusLabel: string): string {
  return [r.fullName, r.code, r.phone, r.cnic, r.vehicleType, r.availabilityStatus, statusLabel]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

function riderStatusColor(status: string): string {
  const lower = status.toLowerCase();
  if (lower.includes("online") || lower.includes("active"))
    return "bg-success/10 text-success border-success/20";
  if (lower.includes("offline") || lower.includes("inactive"))
    return "bg-muted text-muted-foreground border-border";
  return "bg-warning/10 text-warning border-warning/20";
}

export default function AllRidersPage() {
  const t = useTranslations("admin.riders");
  const tCommon = useTranslations("admin.common");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<string>(ALL);
  // Zone filter: ALL, NO_ZONE (riders still missing the compulsory zone), or a
  // zone id. Matches the rider's ASSIGNED zones — the same rule as the live
  // map's zone filter.
  const [zone, setZone] = useState<string>(ALL);
  const { data: zonesData } = useZonesList();
  const [issuePinOpen, setIssuePinOpen] = useState(false);
  const locale = useCurrentLocale();
  const router = useRouter();

  const { data, isLoading, isError } = useRidersList();
  const riders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ((data?.items ?? []) as ExtendedRider[]).filter((r) => {
      if (status !== ALL && r.availabilityStatus !== status) return false;
      if (zone !== ALL) {
        const zs = Array.isArray(r.zoneIds) ? r.zoneIds : [];
        if (zone === NO_ZONE ? zs.length > 0 : !zs.includes(zone)) return false;
      }
      if (!q) return true;
      const label = t.has(`status.${r.availabilityStatus}`)
        ? t(`status.${r.availabilityStatus}`)
        : "";
      // Phone search ignores spaces/dashes so "0300 123" matches "0300-1234567".
      const digits = q.replace(/[\s-]/g, "");
      return (
        riderSearchText(r, label).includes(q) ||
        (digits.length > 0 && (r.phone ?? "").replace(/[\s-]/g, "").includes(digits))
      );
    });
  }, [data?.items, search, status, zone, t]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold text-foreground">{t("title")}</h1>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
            <Input
              placeholder={tCommon("search")}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="ps-9 h-9 w-48 text-sm bg-card"
            />
          </div>
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger className="h-9 w-40 text-sm bg-card" aria-label={t("filters.status")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>{t("filters.allStatuses")}</SelectItem>
              {RIDER_STATUSES.map((s) => (
                <SelectItem key={s} value={s}>
                  {t(`status.${s}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={zone} onValueChange={setZone}>
            <SelectTrigger className="h-9 w-44 text-sm bg-card" aria-label={t("filters.zone")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>{t("filters.allZones")}</SelectItem>
              <SelectItem value={NO_ZONE}>{t("noZone")}</SelectItem>
              {(zonesData?.items ?? []).map((z) => (
                <SelectItem key={z.id} value={z.id}>
                  {z.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            variant="outline"
            size="sm"
            className="h-9 gap-2 border-primary text-primary hover:bg-primary/10 rounded-[var(--radius-pill)]"
            onClick={() => setIssuePinOpen(true)}
          >
            <KeyRound className="h-4 w-4" />
            {t("issuePin.trigger")}
          </Button>
          <Button
            size="sm"
            className="h-9 gap-2 bg-primary text-primary-foreground hover:bg-primary/90 rounded-[var(--radius-pill)]"
            onClick={() => router.push(`/${locale}/admin/riders/add`)}
          >
            <Plus className="h-4 w-4" />
            {t("addNew")}
          </Button>
        </div>
      </div>

      <IssuePinDialog open={issuePinOpen} onOpenChange={setIssuePinOpen} />

      <div className="bg-card rounded-[var(--radius)] border border-border overflow-hidden">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="text-start">{t("columns.name")}</TableHead>
                <TableHead className="text-start">{t("columns.phone")}</TableHead>
                <TableHead className="text-start">{t("columns.riderId")}</TableHead>
                <TableHead className="text-start">{t("columns.zone")}</TableHead>
                <TableHead className="text-start">{t("columns.totalOrders")}</TableHead>
                <TableHead className="text-start">{t("columns.status")}</TableHead>
                <TableHead className="text-start">{t("columns.walletBalance")}</TableHead>
                {/* 3F — money column: logical `text-end` so it sits at the
                    reading end in both LTR and RTL. */}
                <TableHead className="text-end">{t("columns.pendingCod")}</TableHead>
                <TableHead className="text-end">{t("columns.action")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={9} className="text-center py-8 text-muted-foreground">
                    Loading…
                  </TableCell>
                </TableRow>
              ) : isError ? (
                <TableRow>
                  <TableCell colSpan={9} className="text-center py-8 text-destructive">
                    Failed to load riders.
                  </TableCell>
                </TableRow>
              ) : riders.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={9} className="text-center py-8 text-muted-foreground">
                    {t("empty")}
                  </TableCell>
                </TableRow>
              ) : (
                riders.map((rider) => (
                  <RiderRow
                    key={rider.id}
                    rider={rider}
                    detailLabel={t("orderDetail")}
                    walletLockedLabel={t("walletLocked")}
                    statusLabel={
                      t.has(`status.${rider.availabilityStatus}`)
                        ? t(`status.${rider.availabilityStatus}`)
                        : rider.availabilityStatus
                    }
                    onRowClick={() => router.push(`/${locale}/admin/riders/${rider.id}`)}
                  />
                ))
              )}
            </TableBody>
          </Table>
        </div>
        <div className="flex items-center justify-between px-6 py-3 border-t border-border">
          <p className="text-xs text-muted-foreground">
            1-{riders.length} of {data?.count ?? 0}
          </p>
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            {tCommon("resultsPerPage")}
            <select className="border border-border rounded px-2 py-1 bg-card text-foreground text-xs">
              <option>10</option>
              <option>20</option>
              <option>50</option>
            </select>
          </div>
        </div>
      </div>
    </div>
  );
}

function RiderRow({
  rider,
  detailLabel,
  walletLockedLabel,
  statusLabel,
  onRowClick,
}: {
  rider: ExtendedRider;
  detailLabel: string;
  walletLockedLabel: string;
  statusLabel: string;
  onRowClick: () => void;
}) {
  const locale = useCurrentLocale();
  return (
    <TableRow className="hover:bg-muted/30 cursor-pointer" onClick={onRowClick}>
      <TableCell>
        <div className="flex items-center gap-3">
          <RiderAvatar name={rider.fullName} photoUrl={rider.photoUrl} className="size-8" />
          <div>
            <p className="text-sm font-medium">{rider.fullName}</p>
            <p className="text-xs text-muted-foreground">{rider.code}</p>
          </div>
        </div>
      </TableCell>
      <TableCell>
        <p className="text-xs">{rider.phone}</p>
      </TableCell>
      <TableCell>
        <p className="font-mono text-xs">{rider.code}</p>
      </TableCell>
      <TableCell className="max-w-[180px] truncate">
        <RiderZoneNames zoneIds={rider.zoneIds} />
      </TableCell>
      <TableCell>
        <p className="text-xs tabular-nums">{rider.totalOrders ?? "—"}</p>
      </TableCell>
      <TableCell>
        <Badge
          className={cn(
            "text-[10px] px-2 py-0.5 rounded-full border font-medium",
            riderStatusColor(rider.availabilityStatus)
          )}
        >
          {statusLabel}
        </Badge>
        {/* Server-derived (live ledger balance < 0): the rider cannot go online
            or be assigned until a top-up. Shown next to duty status because it
            explains why an "available"-looking rider never gets an order. */}
        {rider.walletLocked && (
          <Badge className="ms-1 text-[10px] px-2 py-0.5 rounded-full border font-medium bg-destructive/10 text-destructive border-destructive/20">
            {walletLockedLabel}
          </Badge>
        )}
      </TableCell>
      {/* Money goes through the one admin formatter — a hardcoded "PKR" and
          `toLocaleString()` (the VIEWER's browser locale, not the page's) are
          how the same amount rendered three ways across the app. */}
      <TableCell>
        <p className="text-xs tabular-nums" dir="ltr">
          {rider.walletBalance != null
            ? formatMoneyWithCurrency(rider.walletBalance, locale, DEFAULT_CURRENCY)
            : "—"}
        </p>
      </TableCell>
      {/* COD Pending Amount (3F) — the cash this rider is holding right now, so
          an operator can spot an over-float rider without opening every
          profile. Server-computed under the registered rule; the admin renders
          it and never re-derives it. "—" means the aggregate is not being
          served, which is NOT the same as zero. */}
      <TableCell className="text-end">
        <p className="text-xs font-medium tabular-nums" dir="ltr">
          {rider.pendingCod != null
            ? formatMoneyWithCurrency(rider.pendingCod, locale, DEFAULT_CURRENCY)
            : "—"}
        </p>
      </TableCell>
      <TableCell className="text-end">
        <Button
          size="sm"
          variant="outline"
          onClick={(e) => {
            e.stopPropagation();
            onRowClick();
          }}
          className="rounded-[var(--radius-pill)] text-xs px-4 border-primary text-primary hover:bg-primary/10"
        >
          {detailLabel}
        </Button>
      </TableCell>
    </TableRow>
  );
}
