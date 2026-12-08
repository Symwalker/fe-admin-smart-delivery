"use client";

// components/shared/storage-usage-card.tsx
// Admin-only storage-usage indicator for the operator overview.
// Shows total used (prominent) + file count, a per-category breakdown
// (image / video / audio / file → count + human size, with a stacked bar),
// a driver badge ("Local disk" / "S3"), and a hint to move to S3 as it grows.
//   GET /api/v1/admin/storage/usage  (hooks/use-storage.ts)
// Numbers/sizes are pinned dir="ltr"; layout uses logical props (RTL-safe).

import { useTranslations } from "next-intl";
import { HardDrive, Cloud, Image, Video, Music, File, Database } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/tailwindUtils/utils";
import { useStorageUsage, STORAGE_CATEGORIES, type StorageCategory } from "@/hooks/use-storage";

// Pure presentation helper: the contract only gives a human total + per-category
// raw bytes, so we format category bytes here. Not business logic.
function humanBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const exp = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / 1024 ** exp;
  // ≥10 → no decimals, otherwise 1 dp; trim a trailing ".0".
  const text = value >= 10 ? Math.round(value).toString() : value.toFixed(1).replace(/\.0$/, "");
  return `${text} ${units[exp]}`;
}

const CATEGORY_ICON: Record<StorageCategory, typeof Image> = {
  image: Image,
  video: Video,
  audio: Music,
  file: File,
};

// Stacked-bar segment colours per category (theme tokens, RTL/dark-safe).
const CATEGORY_BAR: Record<StorageCategory, string> = {
  image: "bg-primary",
  video: "bg-info",
  audio: "bg-warning",
  file: "bg-muted-foreground",
};

export function StorageUsageCard() {
  const t = useTranslations("admin.storage");
  const { data, isLoading } = useStorageUsage();

  const driver = data?.driver ?? "local";
  const totalBytes = data?.totalBytes ?? 0;
  const totalHuman = data?.totalHuman ?? "0 B";
  const fileCount = data?.fileCount ?? 0;
  const isEmpty = !isLoading && totalBytes === 0;

  return (
    <Card className="gap-0 py-0">
      <CardHeader className="px-5 py-4 border-b border-border">
        <CardTitle className="flex items-center justify-between gap-2 text-sm font-semibold">
          <span className="flex items-center gap-2">
            <Database className="h-4 w-4 shrink-0" />
            {t("title")}
          </span>
          <Badge
            variant="outline"
            className={cn(
              "gap-1 text-[10px] font-medium",
              driver === "s3"
                ? "border-info/30 bg-info/10 text-info"
                : "border-border bg-muted/40 text-muted-foreground"
            )}
          >
            {driver === "s3" ? <Cloud className="h-3 w-3" /> : <HardDrive className="h-3 w-3" />}
            {driver === "s3" ? t("driver.s3") : t("driver.local")}
          </Badge>
        </CardTitle>
      </CardHeader>

      <CardContent className="p-5">
        {isLoading ? (
          <div className="space-y-4">
            <Skeleton className="h-9 w-32" />
            <Skeleton className="h-2 w-full rounded-full" />
            <div className="space-y-2">
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-2/3" />
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            {/* Total used + file count */}
            <div>
              <p className="text-3xl font-bold text-foreground tabular-nums" dir="ltr">
                {totalHuman}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {t("used")}
                <span className="mx-1.5">·</span>
                <span className="tabular-nums" dir="ltr">
                  {fileCount.toLocaleString()}
                </span>{" "}
                {t("files")}
              </p>
            </div>

            {isEmpty ? (
              <p className="rounded-[var(--radius)] border border-dashed border-border bg-muted/30 px-3 py-4 text-center text-xs text-muted-foreground">
                {t("empty")}
              </p>
            ) : (
              <>
                {/* Stacked bar — segments sized by share of total (dir=ltr so the
                    category order is stable regardless of locale). */}
                <div className="flex h-2 w-full overflow-hidden rounded-full bg-muted" dir="ltr">
                  {STORAGE_CATEGORIES.map((cat) => {
                    const bytes = data?.byCategory?.[cat]?.bytes ?? 0;
                    const pct = totalBytes > 0 ? (bytes / totalBytes) * 100 : 0;
                    if (pct <= 0) return null;
                    return (
                      <div
                        key={cat}
                        className={cn("h-full", CATEGORY_BAR[cat])}
                        style={{ width: `${pct}%` }}
                      />
                    );
                  })}
                </div>

                {/* Per-category breakdown list */}
                <ul className="space-y-2.5">
                  {STORAGE_CATEGORIES.map((cat) => {
                    const Icon = CATEGORY_ICON[cat];
                    const entry = data?.byCategory?.[cat];
                    const bytes = entry?.bytes ?? 0;
                    const count = entry?.count ?? 0;
                    return (
                      <li key={cat} className="flex items-center justify-between gap-3 text-xs">
                        <span className="flex min-w-0 items-center gap-2">
                          <span
                            className={cn("h-2 w-2 shrink-0 rounded-full", CATEGORY_BAR[cat])}
                            aria-hidden
                          />
                          <Icon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                          <span className="truncate text-foreground">{t(`category.${cat}`)}</span>
                        </span>
                        <span className="flex shrink-0 items-center gap-2 text-muted-foreground">
                          <span className="tabular-nums" dir="ltr">
                            {count.toLocaleString()}
                          </span>
                          <span className="font-medium text-foreground tabular-nums" dir="ltr">
                            {humanBytes(bytes)}
                          </span>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}

            {/* Move-to-S3 hint (only meaningful while still on local disk) */}
            {driver === "local" && (
              <p className="flex items-start gap-2 rounded-[var(--radius)] bg-muted/40 px-3 py-2 text-[11px] leading-relaxed text-muted-foreground">
                <Cloud className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{t("moveToS3Hint")}</span>
              </p>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
