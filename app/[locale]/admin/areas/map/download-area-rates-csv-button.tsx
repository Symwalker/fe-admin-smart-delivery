"use client";

// "Download areas as CSV" — the bridge between the polygons drawn on this page
// and a vendor's rate card.
//
// The rate-card section already has a "Download template" button, but that emits
// INVENTED sample rows. It answers "what does the format look like?"; it does
// not answer "give me a sheet I can price and upload", because its area names
// match no polygon here and every row comes back as a skip.
//
// This exports the REAL catalogue, so the file round-trips: upload it for any
// vendor and each row resolves to an actual `areas` row — which is also what
// links the card to a polygon, so an order carrying lat/lng can price itself
// without anyone touching it.
//
// Self-contained on purpose: it reads the same two React Query keys the map
// already holds, so it costs no extra request and MapClientComponent needs one
// import and one line rather than new props threaded through it.

import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Download } from "lucide-react";

import { Button } from "@/components/ui/button/button";
import { buildAreaRatesCsvFromAreas } from "@/lib/area-rates/parse-area-rates-csv";
import { tenantTodayYmd } from "@/lib/dates/tenant-time";
import { usePolygonsList, useZonesList } from "@/hooks/use-foodgo";

export function DownloadAreaRatesCsvButton() {
  const t = useTranslations("admin.areasMap.downloadCsv");
  const { data: areas, isLoading: areasLoading } = usePolygonsList();
  const { data: zonesData, isLoading: zonesLoading } = useZonesList();

  const loading = areasLoading || zonesLoading;
  const areaCount = areas?.length ?? 0;

  function handleDownload() {
    const zoneNames = new Map((zonesData?.items ?? []).map((z) => [z.id, z.name]));
    const { csv, rows, missingPrice, skippedNoZone } = buildAreaRatesCsvFromAreas(
      areas ?? [],
      zoneNames
    );

    if (rows === 0) {
      toast.error(t("empty"));
      return;
    }

    // ﻿: without the BOM Excel reads the file as the system codepage and
    // mangles every non-ASCII area name — which is most of them here.
    const blob = new Blob([`﻿${csv}`], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    // tenantTodayYmd, not toISOString().slice(0,10): the latter is UTC, so a
    // file saved at 01:00 PKT would be stamped with the previous day and two
    // days of downloads would collide in ~/Downloads.
    a.download = `area-rates-${tenantTodayYmd()}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);

    // Say what is IN the file, not just that it downloaded. A sheet with blank
    // prices uploads as a full set of skips, and the operator would otherwise
    // find that out only after picking a vendor.
    if (missingPrice > 0) {
      toast.warning(t("downloadedWithBlanks", { rows, missing: missingPrice }));
    } else {
      toast.success(t("downloaded", { rows }));
    }
    if (skippedNoZone > 0) toast.warning(t("skippedNoZone", { count: skippedNoZone }));
  }

  return (
    <Button
      variant="outline"
      className="w-full font-semibold shadow-sm"
      onClick={handleDownload}
      disabled={loading || areaCount === 0}
      title={t("hint")}
    >
      <Download className="h-4 w-4 me-2" />
      {loading ? t("loading") : t("label")}
    </Button>
  );
}
