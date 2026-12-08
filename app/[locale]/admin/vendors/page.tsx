"use client";

import { useTranslations } from "next-intl";
import { Search, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { Input } from "@/components/ui/input";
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/tailwindUtils/utils";
import {
  useAdminBranches,
  useCitiesList,
  useVendorsList,
  useZonesList,
  type AdminVendor,
} from "@/hooks/use-foodgo";
import { useMemo, useState } from "react";
import { useCurrentLocale } from "@/hooks/use-current-locale";
import { formatMoneyWithCurrency, DEFAULT_CURRENCY } from "@/lib/money/money";

type ExtendedVendor = AdminVendor & {
  phoneNumber?: string;
  /** AP#11 — the vendor's city (vendors.cityId), resolved to a name via the city list. */
  cityId?: string | null;
  /**
   * Zone hydrated onto the vendor row itself. The vendor model has no zone
   * column (zones hang off branches), but some backends ship one flat on the
   * list item — read it FIRST, then fall back to the branch-derived set.
   */
  zoneId?: string | null;
  zoneName?: string | null;
  zoneNames?: string[] | null;
  zones?: Array<{ id?: string | null; name?: string | null }> | null;
};

// vendor.model.js status ENUM — the filter offers exactly these, nothing derived.
const VENDOR_STATUSES = ["pending", "active", "suspended", "deactivated"] as const;

/** Sentinel for "no filter" — a Radix Select item cannot carry an empty value. */
const ALL = "all";

type ZoneNames = Map<string, string>;
type VendorZones = Map<string, Set<string>>;

/**
 * The zone names to print for one vendor. Flat fields on the item win
 * (`zoneName` / `zoneNames` / `zones[]`), then its branches' zoneIds mapped
 * through the zone list. Returned de-duplicated and in a stable order.
 */
function zoneNamesFor(
  v: ExtendedVendor,
  zoneNameById: ZoneNames,
  vendorZones: VendorZones
): string[] {
  const names = new Set<string>();
  if (v.zoneName) names.add(v.zoneName);
  for (const n of v.zoneNames ?? []) if (n) names.add(n);
  for (const z of v.zones ?? []) {
    const n = z?.name ?? (z?.id ? zoneNameById.get(z.id) : null);
    if (n) names.add(n);
  }
  if (v.zoneId) {
    const n = zoneNameById.get(v.zoneId);
    if (n) names.add(n);
  }
  for (const id of vendorZones.get(v.id) ?? []) {
    const n = zoneNameById.get(id);
    if (n) names.add(n);
  }
  return [...names];
}

/** Zone filter match: by id on the item or its branches, else by name. */
function inZone(
  v: ExtendedVendor,
  id: string,
  zoneNameById: ZoneNames,
  vendorZones: VendorZones
): boolean {
  if (v.zoneId === id) return true;
  if (v.zones?.some((z) => z?.id === id)) return true;
  if (vendorZones.get(v.id)?.has(id)) return true;
  const name = zoneNameById.get(id);
  return !!name && zoneNamesFor(v, zoneNameById, vendorZones).includes(name);
}

function vendorStatusColor(status: string): string {
  if (status === "active") return "bg-success/10 text-success border-success/20";
  if (status === "inactive") return "bg-muted text-muted-foreground border-border";
  return "bg-warning/10 text-warning border-warning/20";
}

export default function AllVendorsPage() {
  const t = useTranslations("admin.vendors");
  const tCommon = useTranslations("admin.common");
  const [search, setSearch] = useState("");
  const [zoneId, setZoneId] = useState<string>(ALL);
  const [status, setStatus] = useState<string>(ALL);
  const locale = useCurrentLocale();
  const router = useRouter();

  const { data, isLoading, isError } = useVendorsList();
  const zones = useZonesList();
  const branches = useAdminBranches();
  const cities = useCitiesList();

  // A vendor has no zone of its own — it operates in the zones of its BRANCHES
  // (branch.zoneId). So "vendors in zone X" = vendors with at least one branch
  // there, built once from the global branch list rather than per row.
  const vendorZones = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const b of branches.data ?? []) {
      if (!b.zoneId) continue;
      const set = map.get(b.vendorId) ?? new Set<string>();
      set.add(b.zoneId);
      map.set(b.vendorId, set);
    }
    return map;
  }, [branches.data]);

  // id → display name, so a row can print "Gulshan, DHA" from its branch zoneIds.
  const zoneNameById = useMemo(
    () => new Map((zones.data?.items ?? []).map((z) => [z.id, z.name])),
    [zones.data?.items]
  );

  const cityNameById = useMemo(
    () => new Map((cities.data?.items ?? []).map((c) => [c.id, c.name])),
    [cities.data?.items]
  );

  const vendors = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ((data?.items ?? []) as ExtendedVendor[]).filter((v) => {
      if (q && !v.name.toLowerCase().includes(q) && !v.code.toLowerCase().includes(q)) {
        return false;
      }
      if (status !== ALL && v.status !== status) return false;
      if (zoneId !== ALL && !inZone(v, zoneId, zoneNameById, vendorZones)) return false;
      return true;
    });
  }, [data?.items, search, status, zoneId, vendorZones, zoneNameById]);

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
          <Select value={zoneId} onValueChange={setZoneId}>
            <SelectTrigger className="h-9 w-44 text-sm bg-card" aria-label={t("filters.zone")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>{t("filters.allZones")}</SelectItem>
              {(zones.data?.items ?? []).map((z) => (
                <SelectItem key={z.id} value={z.id}>
                  {z.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger className="h-9 w-40 text-sm bg-card" aria-label={t("filters.status")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>{t("filters.allStatuses")}</SelectItem>
              {VENDOR_STATUSES.map((s) => (
                <SelectItem key={s} value={s}>
                  {t(`status.${s}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            size="sm"
            className="h-9 gap-2 bg-primary text-primary-foreground hover:bg-primary/90 rounded-[var(--radius-pill)]"
            onClick={() => router.push(`/${locale}/admin/vendors/add`)}
          >
            <Plus className="h-4 w-4" />
            {t("addNew")}
          </Button>
        </div>
      </div>

      <div className="bg-card rounded-[var(--radius)] border border-border overflow-hidden">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="text-start">{t("columns.name")}</TableHead>
                <TableHead className="text-start">{t("columns.city")}</TableHead>
                <TableHead className="text-start">{t("columns.zone")}</TableHead>
                <TableHead className="text-start">{t("columns.phoneNumber")}</TableHead>
                <TableHead className="text-start">{t("columns.vendorId")}</TableHead>
                <TableHead className="text-start">{t("columns.status")}</TableHead>
                {/* 3F — money column: logical `text-end` so it sits at the
                    reading end in both LTR and RTL. */}
                <TableHead className="text-end">{t("columns.pendingCod")}</TableHead>
                <TableHead className="text-end">{t("columns.action")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={8} className="text-center py-8 text-muted-foreground">
                    Loading…
                  </TableCell>
                </TableRow>
              ) : isError ? (
                <TableRow>
                  <TableCell colSpan={8} className="text-center py-8 text-destructive">
                    Failed to load vendors.
                  </TableCell>
                </TableRow>
              ) : vendors.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="text-center py-8 text-muted-foreground">
                    {t("empty")}
                  </TableCell>
                </TableRow>
              ) : (
                vendors.map((vendor) => (
                  <VendorRow
                    key={vendor.id}
                    vendor={vendor}
                    cityName={vendor.cityId ? cityNameById.get(vendor.cityId) : undefined}
                    zoneNames={zoneNamesFor(vendor, zoneNameById, vendorZones)}
                    detailLabel={t("orderDetail")}
                    onRowClick={() => router.push(`/${locale}/admin/vendors/${vendor.id}`)}
                  />
                ))
              )}
            </TableBody>
          </Table>
        </div>
        <div className="flex items-center justify-between px-6 py-3 border-t border-border">
          <p className="text-xs text-muted-foreground">
            1-{vendors.length} of {data?.count ?? 0}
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

function VendorRow({
  vendor,
  cityName,
  zoneNames,
  detailLabel,
  onRowClick,
}: {
  vendor: ExtendedVendor;
  cityName?: string;
  /** Names of the zones this vendor's branches sit in — empty when it has none yet. */
  zoneNames: string[];
  detailLabel: string;
  onRowClick: () => void;
}) {
  const t = useTranslations("admin.vendors");
  const locale = useCurrentLocale();
  const initials = vendor.name
    .split(" ")
    .slice(0, 2)
    .map((n) => n[0])
    .join("")
    .toUpperCase();

  return (
    <TableRow className="hover:bg-muted/30 cursor-pointer" onClick={onRowClick}>
      <TableCell>
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-full bg-info/10 text-info font-semibold text-xs flex items-center justify-center shrink-0">
            {initials}
          </div>
          <div>
            <p className="text-sm font-medium">{vendor.name}</p>
            <p className="text-xs text-muted-foreground">{vendor.code}</p>
          </div>
        </div>
      </TableCell>
      <TableCell>
        <p className="text-xs">{cityName || "—"}</p>
      </TableCell>
      <TableCell>
        {zoneNames.length === 0 ? (
          <p className="text-xs text-muted-foreground">—</p>
        ) : (
          <div className="flex flex-wrap gap-1">
            {zoneNames.map((name) => (
              <Badge
                key={name}
                className="text-[10px] px-2 py-0.5 rounded-full border font-medium bg-info/10 text-info border-info/20"
              >
                {name}
              </Badge>
            ))}
          </div>
        )}
      </TableCell>
      <TableCell>
        <p className="text-xs ltr" dir="ltr">
          {vendor.phone || vendor.phoneNumber || "—"}
        </p>
      </TableCell>
      <TableCell>
        <p className="font-mono text-xs">{vendor.code}</p>
      </TableCell>
      <TableCell>
        <Badge
          className={cn(
            "text-[10px] px-2 py-0.5 rounded-full border font-medium",
            vendorStatusColor(vendor.status)
          )}
        >
          {t.has(`status.${vendor.status}`) ? t(`status.${vendor.status}`) : vendor.status}
        </Badge>
      </TableCell>
      {/* COD Pending Amount (3F) — INBOUND ONLY: cash riders are currently
          holding FOR this vendor, under the same registered rule as the riders
          column and the rider-detail tile. It is deliberately NOT netted
          against vendor-direct rows where the vendor owes the rider: that money
          points the other way, and blending the two directions into one figure
          would give the column two meanings and no way to tell them apart. */}
      <TableCell className="text-end">
        <p className="text-xs font-medium tabular-nums" dir="ltr">
          {vendor.pendingCod != null
            ? formatMoneyWithCurrency(vendor.pendingCod, locale, DEFAULT_CURRENCY)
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
