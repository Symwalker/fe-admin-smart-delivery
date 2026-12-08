import { normalizeAreaDisplay, normalizeAreaKey } from "./area-rate-contract";

/**
 * ─── Hand-rolled parser for vendor area-rate CSVs ─────────────────────────────
 *
 * TWO SHAPES, one parser.
 *
 *   3-column (canonical, stage 2b):  `Zone, Area, Delivery Charges`
 *     The zone REPEATS on every row belonging to it. One upload therefore both
 *     seeds the area catalogue under the named zone AND prices those areas for
 *     the selected target (a branch, or the vendor-wide fallback).
 *
 *   2-column (legacy, still accepted): `Area, Delivery Charges`
 *     The real-world sheet a vendor exports from Google Sheets. Every row is
 *     taken to belong to ONE zone — the upload target's own zone, supplied by
 *     the caller as `options.defaultZone`. With no default zone the rows carry
 *     no zone at all and resolve the pre-stage-2b way (areaKey only), which is
 *     what keeps already-imported cards working.
 *
 * The shape is decided by the HEADER, never by counting commas on a data row:
 * `"scheme 33 sumera Chowk to chek post 5 ,6,1,2",500` is a real 2-column row
 * with three commas in it. A file with no header at all is read as 2-column.
 *
 * Verified against the four real cards in `__tests__/fixtures/zones/`, which
 * exhibit every quirk we must tolerate:
 *   • CRLF line endings, no trailing newline
 *   • trailing spaces in the header ("Area ,Delivery Charges ") and area names
 *   • case-insensitive header row
 *   • quoted fields with embedded commas (`"shadman 1,2,3",380`)
 *   • a row with a missing price (`FB Area block 21,`)
 *
 * Failure policy: NOTHING is dropped silently. Every unusable row becomes a
 * per-row error with its 1-based file line number; duplicates keep the LAST
 * price and surface a warning. Callers show both before importing.
 *
 * Zones are matched by NORMALIZED NAME against the zones that already exist and
 * are NEVER created from a CSV — a zone carries a polygon, a city parent and
 * supervisors, so an admin creates it deliberately. A row naming an unknown
 * zone is a per-row error with the same shape as a bad price, so it lands in
 * the same preview list. Areas, by contrast, ARE created from the sheet.
 */

/** A zone that already exists server-side. Matched by normalized `name`. */
export type KnownZone = {
  id: string;
  name: string;
};

export type ParsedAreaRate = {
  /** 1-based line number in the file (first occurrence for duplicated rows). */
  line: number;
  /**
   * Zone the row belongs to, in DISPLAY form. When the zone matched a known
   * zone this is the SERVER's spelling, not the sheet's — the catalogue keeps
   * one canonical name per zone. Null only when the file is 2-column and the
   * caller supplied no `defaultZone`.
   */
  zone: string | null;
  /** Normalized zone key (same normalizer as areaKey). Null when `zone` is. */
  zoneKey: string | null;
  /** Matched zone id, when the row's zone resolved to a known zone. */
  zoneId: string | null;
  /** Display form — trimmed, inner whitespace collapsed. */
  area: string;
  /** Normalized matching key (see lib/area-rates/area-rate-contract.ts). */
  areaKey: string;
  price: number;
};

export type AreaRateRowErrorReason =
  "emptyZone" | "unknownZone" | "emptyArea" | "missingPrice" | "invalidPrice" | "nonPositivePrice";

export type AreaRateRowError = {
  /** 1-based line number in the file. */
  line: number;
  /** The raw line, for display in the preview so the user can find it. */
  raw: string;
  reason: AreaRateRowErrorReason;
  /** The offending zone name, on `unknownZone` — so the message can name it. */
  zone?: string;
};

export type AreaRateDuplicate = {
  /** Line of the LATER occurrence (the one whose price wins). */
  line: number;
  /** Line of the first occurrence. */
  firstLine: number;
  /** Zone of the duplicated pair (null on a zone-less 2-column file). */
  zone: string | null;
  /** Display form of the winning row. */
  area: string;
  areaKey: string;
};

export type ParseAreaRatesResult = {
  /** Deduplicated (last price wins), ordered by first occurrence. */
  rows: ParsedAreaRate[];
  errors: AreaRateRowError[];
  duplicates: AreaRateDuplicate[];
  /** True when the first non-blank line was recognized as the header row. */
  headerDetected: boolean;
  /** True when the header declared a Zone column (the 3-column shape). */
  hasZoneColumn: boolean;
};

export type ParseAreaRatesOptions = {
  /**
   * The zones that exist server-side. When given, every 3-column row's zone is
   * matched against this list and an unmatched name becomes an `unknownZone`
   * row error. When omitted (zones still loading, or a pure format test) zone
   * names pass through unvalidated with `zoneId: null` — the server validates
   * again at import either way.
   */
  zones?: readonly KnownZone[];
  /**
   * The zone a 2-column file's rows belong to: the upload target branch's own
   * zone. Ignored for 3-column files, which name their zone per row.
   */
  defaultZone?: KnownZone | null;
};

/** The canonical header the template writes and this parser reads back. */
export const AREA_RATE_CSV_HEADER = "Zone,Area,Delivery Charges";
/** The pre-stage-2b header. Still parsed; no longer emitted by the template. */
export const LEGACY_AREA_RATE_CSV_HEADER = "Area,Delivery Charges";

/**
 * Split one CSV line into its cells.
 *
 * A field may be double-quoted and then contain commas (`"shadman 1,2,3",380`);
 * doubled quotes inside a quoted field unescape to one quote. A quote only
 * OPENS a field when it is the field's first non-space character, so an inch
 * mark mid-value (`5" pizza`) stays literal.
 *
 * An unterminated quote falls back to a naive comma split rather than
 * swallowing the rest of the line, so the row still surfaces — as data or as a
 * per-row error — instead of vanishing. That is the pre-existing behaviour and
 * the reason this is hand-rolled rather than a CSV library.
 */
function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          cell += '"'; // escaped quote — stay inside the field
          i++;
          continue;
        }
        inQuotes = false;
        continue;
      }
      cell += ch;
      continue;
    }
    if (ch === '"' && cell.trim() === "") {
      inQuotes = true;
      cell = ""; // drop the leading whitespace we accumulated before the quote
      continue;
    }
    if (ch === ",") {
      cells.push(cell);
      cell = "";
      continue;
    }
    cell += ch;
  }

  if (inQuotes) return line.split(",");
  cells.push(cell);
  return cells;
}

/**
 * The cells AFTER the last structural column are re-joined with commas rather
 * than taken one-by-one. That reproduces the original "everything past the
 * separating comma is the price cell, verbatim" rule: an unquoted area with a
 * stray comma yields `invalidPrice` on the whole tail — loud — instead of a
 * plausible-looking wrong number silently sliced out of the middle.
 */
function tailCell(cells: string[], from: number): string | null {
  if (cells.length <= from) return null;
  return cells.slice(from).join(",");
}

/** True when a normalized header cell names the Area column. */
function isAreaHeaderCell(cell: string): boolean {
  const key = normalizeAreaKey(cell);
  return key === "area" || key === "areas";
}

/** True when a normalized header cell names the Zone column. */
function isZoneHeaderCell(cell: string): boolean {
  const key = normalizeAreaKey(cell);
  return key === "zone" || key === "zones";
}

export function parseAreaRatesCsv(
  text: string,
  options: ParseAreaRatesOptions = {}
): ParseAreaRatesResult {
  const rows: ParsedAreaRate[] = [];
  const errors: AreaRateRowError[] = [];
  const duplicates: AreaRateDuplicate[] = [];
  /** Keyed by zone+area — the SAME area name under two zones is legitimate. */
  const byKey = new Map<string, ParsedAreaRate>();
  let headerDetected = false;
  let hasZoneColumn = false;
  let sawContentLine = false;

  // Zone lookup by normalized name. Empty when the caller passed no zones, in
  // which case names are accepted as typed (see ParseAreaRatesOptions.zones).
  const zoneByKey = new Map<string, KnownZone>();
  for (const zone of options.zones ?? []) {
    const key = normalizeAreaKey(zone.name);
    if (key) zoneByKey.set(key, zone);
  }
  const zonesKnown = zoneByKey.size > 0;

  const fallbackZone = options.defaultZone ?? null;

  const lines = text.split(/\r\n|\r|\n/);

  lines.forEach((rawLine, index) => {
    const line = index + 1;
    if (rawLine.trim() === "") return; // blank lines are fine anywhere

    const cells = splitCsvLine(rawLine);

    // Header: only the FIRST non-blank line qualifies, case-insensitively and
    // tolerant of trailing spaces ("Zone ,Area ,Delivery Charges "). It is also
    // what decides the column shape — never a comma count on a data row.
    if (!sawContentLine) {
      if (isZoneHeaderCell(cells[0] ?? "") && isAreaHeaderCell(cells[1] ?? "")) {
        sawContentLine = true;
        headerDetected = true;
        hasZoneColumn = true;
        return;
      }
      if (isAreaHeaderCell(cells[0] ?? "")) {
        sawContentLine = true;
        headerDetected = true;
        return;
      }
    }
    sawContentLine = true;

    const areaCell = hasZoneColumn ? (cells[1] ?? "") : (cells[0] ?? "");
    const priceCell = tailCell(cells, hasZoneColumn ? 2 : 1);

    // ── Zone ────────────────────────────────────────────────────────────────
    let zone: string | null = null;
    let zoneKey: string | null = null;
    let zoneId: string | null = null;

    if (hasZoneColumn) {
      const zoneDisplay = normalizeAreaDisplay(cells[0] ?? "");
      if (!zoneDisplay) {
        errors.push({ line, raw: rawLine, reason: "emptyZone" });
        return;
      }
      const match = zoneByKey.get(normalizeAreaKey(zoneDisplay));
      if (!match && zonesKnown) {
        // Zones are never auto-created — surface it like any other bad row.
        errors.push({ line, raw: rawLine, reason: "unknownZone", zone: zoneDisplay });
        return;
      }
      zone = match ? normalizeAreaDisplay(match.name) : zoneDisplay;
      zoneKey = normalizeAreaKey(zone);
      zoneId = match ? match.id : null;
    } else if (fallbackZone) {
      zone = normalizeAreaDisplay(fallbackZone.name);
      zoneKey = normalizeAreaKey(zone);
      zoneId = fallbackZone.id;
    }

    // ── Area ────────────────────────────────────────────────────────────────
    const area = normalizeAreaDisplay(areaCell);
    if (!area) {
      errors.push({ line, raw: rawLine, reason: "emptyArea" });
      return;
    }

    // ── Price: tolerate stray surrounding quotes and whitespace ─────────────
    const priceRaw = priceCell === null ? "" : priceCell.trim().replace(/^"|"$/g, "").trim();
    if (priceRaw === "") {
      errors.push({ line, raw: rawLine, reason: "missingPrice" });
      return;
    }
    const price = Number(priceRaw);
    if (!Number.isFinite(price)) {
      errors.push({ line, raw: rawLine, reason: "invalidPrice" });
      return;
    }
    if (price <= 0) {
      errors.push({ line, raw: rawLine, reason: "nonPositivePrice" });
      return;
    }

    const areaKey = normalizeAreaKey(area);
    // Uniqueness is per (zone, area): "Block 1" under Gulshan and "Block 1"
    // under Clifton are two different places at two different prices.
    const dedupeKey = `${zoneKey ?? ""}${areaKey}`;
    const existing = byKey.get(dedupeKey);
    if (existing) {
      // Last occurrence wins — update in place (keeps first-seen order) and
      // surface the collision so the user sees it BEFORE importing.
      duplicates.push({ line, firstLine: existing.line, zone, area, areaKey });
      existing.area = area;
      existing.price = price;
      return;
    }

    const row: ParsedAreaRate = { line, zone, zoneKey, zoneId, area, areaKey, price };
    byKey.set(dedupeKey, row);
    rows.push(row);
  });

  return { rows, errors, duplicates, headerDetected, hasZoneColumn };
}

/**
 * The canonical 3-column template, built from the SAME header constant the
 * parser reads back — so the file an admin downloads can never disagree with
 * the file the admin can upload.
 *
 * The sample rows deliberately REPEAT the first zone across two areas: that is
 * the one rule about this format an operator has to internalise, and showing it
 * beats documenting it. Zone names are seeded from the real zone list when the
 * caller has it, because a placeholder zone name would come back as an
 * `unknownZone` error the moment the filled-in sheet is uploaded.
 */
export function buildAreaRatesTemplateCsv(zoneNames: readonly string[] = []): string {
  const first = normalizeAreaDisplay(zoneNames[0] ?? "") || "Gulshan-e-Iqbal";
  const second = normalizeAreaDisplay(zoneNames[1] ?? "") || first;
  const quote = (value: string) => (value.includes(",") ? `"${value.replace(/"/g, '""')}"` : value);
  return [
    AREA_RATE_CSV_HEADER,
    `${quote(first)},Block 1,170`,
    `${quote(first)},Block 2,180`,
    `${quote(second)},Block 1,250`,
    "",
  ].join("\r\n");
}

/** One catalogue area as the map page holds it. */
export type ExportableArea = {
  name: string;
  zoneId: string;
  basePrice?: number | null;
  isActive?: boolean;
};

export type AreaRatesExport = {
  csv: string;
  /** Rows written (excludes everything skipped below). */
  rows: number;
  /** Rows whose Delivery Charges cell is blank because the area has no basePrice. */
  missingPrice: number;
  /** Areas dropped because their zone could not be named — see below. */
  skippedNoZone: number;
};

/**
 * Export the REAL area catalogue as an uploadable rate card.
 *
 * Distinct from buildAreaRatesTemplateCsv, which emits invented sample rows.
 * That sample is right for "show me the format"; it is wrong for "give me a
 * sheet I can price and upload", because its area names match no polygon and
 * every row comes back as a skip. This one round-trips: the names it writes are
 * the names the importer resolves to real `areas` rows, which is also what links
 * the resulting card to a polygon so lat/lng orders can price themselves.
 *
 * INACTIVE AREAS ARE OMITTED — pricing a deactivated area produces a card row
 * that can never match an order.
 *
 * AN AREA WHOSE ZONE IS NOT IN `zoneNames` IS OMITTED rather than written with a
 * blank zone. Zones are matched by NAME on import and are never auto-created, so
 * a blank one returns `unknown_zone` for that row — a silent skip at upload time
 * instead of a visible count at download time. The count is surfaced so the
 * operator can see it happened.
 *
 * @param areas     the catalogue (admin/areas/map's polygon list)
 * @param zoneNames zoneId → zone name
 */
export function buildAreaRatesCsvFromAreas(
  areas: readonly ExportableArea[],
  zoneNames: ReadonlyMap<string, string>
): AreaRatesExport {
  const quote = (value: string) =>
    /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;

  let missingPrice = 0;
  let skippedNoZone = 0;

  const lines = areas
    .filter((a) => a.isActive !== false)
    .map((a) => {
      const zone = normalizeAreaDisplay(zoneNames.get(a.zoneId) ?? "");
      const area = normalizeAreaDisplay(a.name ?? "");
      if (!zone || !area) {
        skippedNoZone += 1;
        return null;
      }
      const hasPrice = typeof a.basePrice === "number" && Number.isFinite(a.basePrice);
      if (!hasPrice) missingPrice += 1;
      return { zone, area, price: hasPrice ? String(a.basePrice) : "" };
    })
    .filter((r): r is { zone: string; area: string; price: string } => r !== null)
    // Grouped by zone, then alphabetical — the order an operator reads a rate
    // sheet in, and it keeps a zone's areas together as the format expects.
    .sort((a, b) => a.zone.localeCompare(b.zone) || a.area.localeCompare(b.area))
    .map((r) => `${quote(r.zone)},${quote(r.area)},${r.price}`);

  return {
    // Trailing "" gives the terminating CRLF, matching buildAreaRatesTemplateCsv.
    csv: [AREA_RATE_CSV_HEADER, ...lines, ""].join("\r\n"),
    rows: lines.length,
    missingPrice,
    skippedNoZone,
  };
}
