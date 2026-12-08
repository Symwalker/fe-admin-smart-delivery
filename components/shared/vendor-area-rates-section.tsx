"use client";

import { useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { AlertCircle, Download, FileUp, MapPinned, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Separator } from "@/components/ui/separator";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  parseAreaRatesCsv,
  type AreaRateRowError,
  type KnownZone,
  type ParseAreaRatesResult,
} from "@/lib/area-rates/parse-area-rates-csv";
import {
  useAreaRateTemplateDownload,
  useImportVendorAreaRates,
  useVendorAreaRatesAdmin,
  useVendorBranchesAdmin,
  useZonesList,
} from "@/hooks/use-foodgo";

/**
 * "Delivery Areas & Rates" — the admin management surface for a vendor's
 * area-rate card (choose a target → upload CSV → preview → replace-import,
 * template download, current card table).
 *
 * TARGET. A card belongs either to ONE BRANCH or to the vendor as a whole. The
 * vendor-wide card is the FALLBACK tier: resolution is branch → vendor →
 * pricing package → flat, so a branch without its own row for an area still
 * prices from the vendor's. The target selector therefore governs three things
 * at once — which card the template is named for, which card the import writes,
 * and which card `replace` wipes. Replace is scoped to the target and can never
 * touch the fallback or a sibling branch's card.
 *
 * The CSV is parsed CLIENT-side (lib/area-rates/parse-area-rates-csv — proven
 * against the four real vendor sheets, plus the 3-column zoned shape). The user
 * sees every parsed row, per-row error and duplicate warning BEFORE anything is
 * sent; the import itself is `replace: true`, so re-uploading a corrected sheet
 * is idempotent.
 *
 * Rendered OUTSIDE the vendor edit <form> — it owns its own mutations and must
 * never trigger the profile submit.
 */

/** Radix Select items cannot carry an empty value — sentinel for the fallback tier. */
const TARGET_VENDOR = "__vendor__";

export function VendorAreaRatesSection({
  vendorId,
  initialBranchId,
}: {
  vendorId: string;
  /**
   * Pre-select a branch as the upload target instead of the vendor-wide
   * fallback. Optional and purely an opening position — the target Select is
   * still there and still switchable, so mounting this from a branch row and
   * mounting it from the vendor edit screen are the same component in the same
   * state, just opened on a different tier.
   *
   * Exists because operators go looking for a branch's CSV on the BRANCH, not
   * on the vendor screen with a dropdown to change afterwards.
   */
  initialBranchId?: string | null;
}) {
  const t = useTranslations("admin.areaRates");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<ParseAreaRatesResult | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [target, setTarget] = useState<string>(initialBranchId || TARGET_VENDOR);

  // Every tier, each row tagged — this is the management view, so it shows the
  // vendor fallback and every branch card side by side rather than one
  // branch's resolved card. See the TIERS note in hooks/use-foodgo.ts.
  const { data: rates, isLoading, isError } = useVendorAreaRatesAdmin(vendorId);
  const { data: branches } = useVendorBranchesAdmin(vendorId);
  const { data: zonesData } = useZonesList();
  const importRates = useImportVendorAreaRates();
  const template = useAreaRateTemplateDownload();

  const zones: KnownZone[] = useMemo(
    () => (zonesData?.items ?? []).map((z) => ({ id: z.id, name: z.name })),
    [zonesData]
  );
  const zoneById = useMemo(() => new Map(zones.map((z) => [z.id, z])), [zones]);

  const targetBranch =
    target === TARGET_VENDOR ? null : (branches ?? []).find((b) => b.id === target);
  /**
   * The zone a 2-COLUMN (legacy) sheet's rows belong to: the target branch's
   * own zone. The vendor-wide target has no branch and therefore no zone, so a
   * 2-column upload there stays zone-less and resolves the pre-stage-2b way
   * (areaKey only) — which is exactly what keeps existing fallback cards working.
   */
  const defaultZone = targetBranch ? (zoneById.get(targetBranch.zoneId) ?? null) : null;

  function parseFile(text: string) {
    setPreview(parseAreaRatesCsv(text, { zones, defaultZone }));
  }

  function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // Allow re-selecting the same file after a cancel.
    event.target.value = "";
    if (!file) return;
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === "string" ? reader.result : "";
      parseFile(text);
    };
    reader.onerror = () => {
      setFileName(null);
      toast.error(t("readError"));
    };
    reader.readAsText(file);
  }

  function clearPreview() {
    setPreview(null);
    setFileName(null);
  }

  /**
   * Changing the target re-parses nothing on its own — but a 2-column sheet's
   * rows inherit the TARGET's zone, so a preview built for the old target would
   * claim the wrong zone. Discard it rather than show a stale one.
   */
  function handleTargetChange(value: string) {
    setTarget(value);
    clearPreview();
  }

  function handleImport() {
    if (!preview || preview.rows.length === 0) return;
    importRates.mutate(
      {
        vendorId,
        rows: preview.rows.map((r) => ({
          area: r.area,
          price: r.price,
          // Omitted (not null) for a zone-less legacy sheet — see AreaRateImportRow.
          ...(r.zone ? { zone: r.zone } : {}),
        })),
        replace: true,
        branchId: targetBranch ? targetBranch.id : null,
      },
      {
        onSuccess: (result) => {
          toast.success(t("importSuccess", { count: result.imported }));
          if (result.skipped.length > 0) {
            // Server-side skips are surfaced too — never swallowed.
            toast.warning(t("importSkipped", { count: result.skipped.length }), {
              description: result.skipped
                .slice(0, 5)
                .map((s) => `${s.area}: ${s.reason}`)
                .join(" · "),
            });
          }
          clearPreview();
        },
        onError: (err: unknown) => {
          const msg = (err as { response?: { data?: { message?: string } } })?.response?.data
            ?.message;
          toast.error(t("importError"), msg ? { description: msg } : undefined);
        },
      }
    );
  }

  function handleTemplateDownload() {
    template.mutate(
      { branchName: targetBranch?.name ?? null, zoneNames: zones.map((z) => z.name) },
      { onError: () => toast.error(t("templateError")) }
    );
  }

  const reasonLabel = (error: AreaRateRowError): string => {
    switch (error.reason) {
      case "emptyZone":
        return t("rowErrors.emptyZone");
      case "unknownZone":
        return t("rowErrors.unknownZone", { zone: error.zone ?? "" });
      case "emptyArea":
        return t("rowErrors.emptyArea");
      case "missingPrice":
        return t("rowErrors.missingPrice");
      case "invalidPrice":
        return t("rowErrors.invalidPrice");
      case "nonPositivePrice":
        return t("rowErrors.nonPositivePrice");
      default:
        return error.reason;
    }
  };

  // A zone column is worth showing whenever the parsed rows actually carry one:
  // from the file (3-column) or stamped from the target branch's zone (2-column).
  const previewHasZone = !!preview?.rows.some((r) => r.zone);
  const branchNameById = useMemo(
    () => new Map((branches ?? []).map((b) => [b.id, b.name])),
    [branches]
  );

  return (
    <Card className="gap-0 py-0">
      <CardHeader className="px-5 py-4 border-b border-border">
        <div className="flex items-center justify-between gap-3">
          <CardTitle className="text-sm font-semibold flex items-center gap-2">
            <MapPinned className="h-4 w-4 text-muted-foreground" />
            {t("title")}
          </CardTitle>
          {rates && rates.length > 0 && (
            <Badge variant="secondary" className="text-xs">
              {t("count", { count: rates.length })}
            </Badge>
          )}
        </div>
      </CardHeader>
      <CardContent className="p-5 space-y-4">
        <p className="text-xs text-muted-foreground leading-relaxed">{t("hint")}</p>

        {/* Target — which card the upload writes and `replace` wipes */}
        <div className="space-y-1.5 max-w-sm">
          <label className="text-xs font-medium text-foreground">{t("target.label")}</label>
          <Select value={target} onValueChange={handleTargetChange}>
            <SelectTrigger className="h-9 text-sm bg-card">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={TARGET_VENDOR}>{t("target.vendorWide")}</SelectItem>
              {(branches ?? []).map((b) => (
                <SelectItem key={b.id} value={b.id}>
                  <span>{b.name}</span>
                  <span className="ms-2 text-muted-foreground text-xs truncate">{b.address}</span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-[11px] text-muted-foreground">
            {targetBranch ? t("target.branchHint") : t("target.vendorWideHint")}
          </p>
        </div>

        {/* Upload + template actions */}
        <div className="flex flex-wrap items-center gap-3">
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={handleFileChange}
            aria-label={t("uploadCsv")}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-9 gap-2"
            onClick={() => fileInputRef.current?.click()}
          >
            <FileUp className="h-4 w-4" />
            {t("uploadCsv")}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-9 gap-2 text-muted-foreground"
            onClick={handleTemplateDownload}
            disabled={template.isPending}
          >
            <Download className="h-4 w-4" />
            {template.isPending ? t("templateDownloading") : t("templateDownload")}
          </Button>
        </div>

        {/* Parse preview — shown BEFORE anything is imported */}
        {preview && (
          <div className="rounded-[var(--radius)] border border-border bg-muted/20 p-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs font-medium text-foreground truncate">
                {t("previewTitle", { file: fileName ?? "CSV" })}
              </p>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-7 w-7 shrink-0"
                onClick={clearPreview}
                aria-label={t("previewDiscard")}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>

            <p className="text-xs text-muted-foreground">
              {t("previewSummary", {
                rows: preview.rows.length,
                errors: preview.errors.length,
                duplicates: preview.duplicates.length,
              })}
            </p>

            {/* Which shape was detected — a 2-column sheet inherits the target's zone. */}
            <p className="text-[11px] text-muted-foreground">
              {preview.hasZoneColumn
                ? t("shape.zoned")
                : defaultZone
                  ? t("shape.legacyWithZone", { zone: defaultZone.name })
                  : t("shape.legacyNoZone")}
            </p>

            {/* Per-row errors — every unusable row, with its line number */}
            {preview.errors.length > 0 && (
              <div className="space-y-1">
                {preview.errors.map((e) => (
                  <div
                    key={`err-${e.line}`}
                    className="flex items-start gap-2 text-xs text-destructive"
                  >
                    <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                    <span>
                      {t("rowError", { line: e.line, reason: reasonLabel(e) })}{" "}
                      <span className="text-muted-foreground break-all">({e.raw.trim()})</span>
                    </span>
                  </div>
                ))}
              </div>
            )}

            {/* Duplicate warnings — last occurrence wins, per (zone, area) pair */}
            {preview.duplicates.length > 0 && (
              <div className="space-y-1">
                {preview.duplicates.map((d) => (
                  <div
                    key={`dup-${d.line}`}
                    className="flex items-start gap-2 text-xs text-amber-600 dark:text-amber-500"
                  >
                    <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                    <span>
                      {d.zone
                        ? t("duplicateWarningZoned", {
                            area: d.area,
                            zone: d.zone,
                            line: d.line,
                            firstLine: d.firstLine,
                          })
                        : t("duplicateWarning", {
                            area: d.area,
                            line: d.line,
                            firstLine: d.firstLine,
                          })}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {/* Parsed rows */}
            {preview.rows.length > 0 && (
              <div className="max-h-64 overflow-y-auto rounded-[var(--radius)] border border-border bg-card">
                <table className="w-full text-xs">
                  <thead className="sticky top-0 bg-muted/60 backdrop-blur">
                    <tr className="text-start text-muted-foreground">
                      {previewHasZone && (
                        <th className="px-3 py-2 text-start font-medium">{t("columns.zone")}</th>
                      )}
                      <th className="px-3 py-2 text-start font-medium">{t("columns.area")}</th>
                      <th className="px-3 py-2 text-end font-medium">{t("columns.price")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.rows.map((r) => (
                      <tr
                        key={`${r.zoneKey ?? ""}-${r.areaKey}`}
                        className="border-t border-border/60"
                      >
                        {previewHasZone && (
                          <td className="px-3 py-1.5 text-muted-foreground">{r.zone ?? "—"}</td>
                        )}
                        <td className="px-3 py-1.5">{r.area}</td>
                        <td className="px-3 py-1.5 text-end tabular-nums" dir="ltr">
                          {r.price}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8"
                onClick={clearPreview}
              >
                {t("previewDiscard")}
              </Button>
              <Button
                type="button"
                size="sm"
                className="h-8 gap-2 bg-primary text-primary-foreground hover:bg-primary/90"
                onClick={handleImport}
                disabled={importRates.isPending || preview.rows.length === 0}
              >
                <Upload className="h-4 w-4" />
                {importRates.isPending
                  ? t("importing")
                  : t("importReplace", { count: preview.rows.length })}
              </Button>
            </div>
            {/* Replace semantics are destructive — say WHICH card before the click. */}
            <p className="text-[11px] text-muted-foreground">
              {targetBranch
                ? t("replaceHintBranch", { branch: targetBranch.name })
                : t("replaceHintVendor")}
            </p>
          </div>
        )}

        <Separator />

        {/* Current card — every tier, tagged */}
        {isLoading ? (
          <Skeleton className="h-24 w-full" />
        ) : isError ? (
          <div className="flex items-center gap-2 text-xs text-destructive">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {t("loadError")}
          </div>
        ) : !rates || rates.length === 0 ? (
          <p className="text-xs text-muted-foreground">{t("empty")}</p>
        ) : (
          <div className="max-h-80 overflow-y-auto rounded-[var(--radius)] border border-border">
            <table className="w-full text-xs">
              <thead className="sticky top-0 bg-muted/60 backdrop-blur">
                <tr className="text-muted-foreground">
                  <th className="px-3 py-2 text-start font-medium">{t("columns.tier")}</th>
                  <th className="px-3 py-2 text-start font-medium">{t("columns.area")}</th>
                  <th className="px-3 py-2 text-end font-medium">{t("columns.price")}</th>
                </tr>
              </thead>
              <tbody>
                {rates.map((rate) => {
                  // `tier` is server-declared; derive it from branchId on a
                  // backend that has not shipped the field yet.
                  const tier = rate.tier ?? (rate.branchId ? "branch" : "vendor");
                  const branchName = rate.branchId ? branchNameById.get(rate.branchId) : null;
                  return (
                    <tr key={rate.id} className="border-t border-border/60">
                      <td className="px-3 py-1.5">
                        <Badge
                          variant={tier === "branch" ? "default" : "secondary"}
                          className="text-[10px] font-medium"
                        >
                          {tier === "branch" ? (branchName ?? t("tier.branch")) : t("tier.vendor")}
                        </Badge>
                      </td>
                      <td className="px-3 py-1.5">
                        {rate.area}
                        {rate.zoneName && (
                          <span className="ms-2 text-muted-foreground">{rate.zoneName}</span>
                        )}
                      </td>
                      <td className="px-3 py-1.5 text-end tabular-nums" dir="ltr">
                        {rate.price}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
