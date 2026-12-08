"use client";

// components/shared/zone-multi-select.tsx
//
// The rider-zone checkbox grid — ONE copy for Add Rider, the onboarding Approve
// dialog and the rider Edit page (it used to be pasted per form, and Edit had
// none at all, so a zone-less rider could never be fixed from the portal).
//
// Zones are COMPULSORY for riders (backend riderService.normalizeZoneIds): a
// zone-less rider never shows under a zone on the live map and is skipped by
// zone dispatch. Callers validate `min(1)` with `riderZoneIdsSchema`.
//
// Only ACTIVE zones are offered — the backend refuses inactive ones. A zone the
// rider already has that has since been deactivated is still listed (checked)
// so the operator can see it and untick it.

import { Checkbox } from "@/components/ui/checkbox";
import { useZonesList } from "@/hooks/use-foodgo";
import { cn } from "@/lib/tailwindUtils/utils";

export function ZoneMultiSelect({
  value,
  onChange,
  emptyText,
  invalid = false,
}: {
  value: string[] | undefined;
  onChange: (next: string[]) => void;
  /** Shown when the tenant has no zones yet. */
  emptyText: string;
  /** Red border when the form says "pick at least one". */
  invalid?: boolean;
}) {
  const { data } = useZonesList();
  const selected = value ?? [];
  const zones = (data?.items ?? []).filter((z) => z.isActive !== false || selected.includes(z.id));

  if (zones.length === 0) {
    return <p className="text-xs text-muted-foreground">{emptyText}</p>;
  }

  return (
    <div
      role="group"
      aria-invalid={invalid || undefined}
      className={cn(
        "grid grid-cols-2 gap-2 max-h-40 overflow-y-auto rounded-[var(--radius)] border p-2 sm:grid-cols-3",
        invalid ? "border-destructive" : "border-border"
      )}
    >
      {zones.map((zone) => {
        const checked = selected.includes(zone.id);
        return (
          <label key={zone.id} className="flex items-center gap-2 text-xs cursor-pointer">
            <Checkbox
              checked={checked}
              onCheckedChange={(v) =>
                onChange(
                  v === true ? [...selected, zone.id] : selected.filter((id) => id !== zone.id)
                )
              }
            />
            <span className="truncate">{zone.name}</span>
          </label>
        );
      })}
    </div>
  );
}
