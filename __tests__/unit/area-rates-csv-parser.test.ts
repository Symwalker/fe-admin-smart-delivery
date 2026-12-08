import { readFileSync } from "fs";
import { join } from "path";
import { normalizeAreaDisplay, normalizeAreaKey } from "@/lib/area-rates/area-rate-contract";
import {
  buildAreaRatesTemplateCsv,
  parseAreaRatesCsv,
  type KnownZone,
} from "@/lib/area-rates/parse-area-rates-csv";

// ─── Fixtures: the 4 REAL vendor rate-card CSVs (copied verbatim from zones/) ──
// These are the actual files vendors hand over. They are CRLF-terminated, have
// trailing spaces in the header and in many area names, contain quoted fields
// with embedded commas ("shadman 1,2,3") and one genuinely missing price
// ("FB Area block 21," in the Disco Bakery card). The parser must handle all of
// it without a single silent drop.
//
// All four are 2-COLUMN files. They are the back-compat path of the stage-2b
// 3-column format and every expectation about them below must keep passing
// unchanged — that is the point of keeping them here.

const FIXTURES = join(__dirname, "..", "fixtures", "zones");

const FILE_MOOR = "Gulistane Johor M00R vendor Radius  - Sheet1.csv";
const FILE_CHORANGI = "Gulistane johor chorangi vendors Radius  - Sheet1.csv";
const FILE_DISCO = "Gulshan disco bakery vendor radius - Sheet1.csv";
const FILE_UNIVERSITY = "Univversity Road Vendors Radius  - Sheet1.csv";

// 3-column fixtures (stage 2b): a repeated zone, an unknown zone, and the same
// area name under two different zones.
const FILE_REPEATED_ZONE = "zoned rate card - repeated zone.csv";
const FILE_UNKNOWN_ZONE = "zoned rate card - unknown zone.csv";
const FILE_SAME_AREA_TWO_ZONES = "zoned rate card - same area two zones.csv";

/** The zones that exist in the live DB (6 rows) — matched by normalized name. */
const ZONES: KnownZone[] = [
  { id: "11111111-1111-4111-8111-111111111111", name: "Gulshan-e-Iqbal" },
  { id: "22222222-2222-4222-8222-222222222222", name: "Clifton" },
  { id: "33333333-3333-4333-8333-333333333333", name: "DHA" },
  { id: "44444444-4444-4444-8444-444444444444", name: "Bahria Town" },
];

function readFixture(name: string): string {
  return readFileSync(join(FIXTURES, name), "utf8");
}

// ─── Normalization contract (shared rule — one owner per stack) ───────────────
// areaKey = area.trim().replace(/\s+/g, " ").toLowerCase()
// display  = trimmed original with inner whitespace collapsed

describe("area normalization contract", () => {
  it("collapses inner whitespace and trims for display", () => {
    expect(normalizeAreaDisplay("  Gulshan   block  5 ")).toBe("Gulshan block 5");
    expect(normalizeAreaDisplay("Gulistane johor block 1 ")).toBe("Gulistane johor block 1");
    expect(normalizeAreaDisplay("\tDHA  all   phase \t")).toBe("DHA all phase");
  });

  it("lowercases the collapsed form for the key", () => {
    expect(normalizeAreaKey(" Gulshan  Block 5 ")).toBe("gulshan block 5");
    expect(normalizeAreaKey("GULSHAN BLOCK 5")).toBe("gulshan block 5");
    // The same area typed two ways must collide on the key.
    expect(normalizeAreaKey("Gulshan block 10 ")).toBe(normalizeAreaKey("  gulshan  BLOCK 10"));
  });

  it("returns empty string for blank input", () => {
    expect(normalizeAreaDisplay("   ")).toBe("");
    expect(normalizeAreaKey("\t \t")).toBe("");
  });
});

// ─── The 4 real files parse cleanly ───────────────────────────────────────────

describe("parseAreaRatesCsv — real vendor files", () => {
  it("parses the Gulistane Johor M00R card: 84 rows, no errors, no duplicates", () => {
    const result = parseAreaRatesCsv(readFixture(FILE_MOOR));
    expect(result.errors).toEqual([]);
    expect(result.duplicates).toEqual([]);
    expect(result.rows).toHaveLength(84);
    // Trailing-space area name is normalized for display.
    expect(result.rows[0]).toMatchObject({
      area: "Gulistane johor block 1",
      areaKey: "gulistane johor block 1",
      price: 250,
    });
    // Last row of the file (no trailing newline in the fixture).
    expect(result.rows[result.rows.length - 1]).toMatchObject({
      area: "DHA all phase",
      price: 800,
    });
  });

  it("parses the Gulistane Johor Chorangi card: 84 rows including a quoted area with commas", () => {
    const result = parseAreaRatesCsv(readFixture(FILE_CHORANGI));
    expect(result.errors).toEqual([]);
    expect(result.duplicates).toEqual([]);
    expect(result.rows).toHaveLength(84);
    // `"malir chek post 5, 6 ",450` — quoted field, embedded comma, trailing space.
    const malir = result.rows.find((r) => r.areaKey.startsWith("malir chek post"));
    expect(malir).toMatchObject({ area: "malir chek post 5, 6", price: 450 });
  });

  it("parses the Gulshan Disco Bakery card: 109 rows + exactly one surfaced error (missing price)", () => {
    const result = parseAreaRatesCsv(readFixture(FILE_DISCO));
    // `FB Area block 21,` (line 63) has no price — a per-row error, NOT a silent drop.
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toMatchObject({ line: 63, reason: "missingPrice" });
    expect(result.errors[0].raw).toContain("FB Area block 21");
    expect(result.duplicates).toEqual([]);
    expect(result.rows).toHaveLength(109);
    // Quoted areas with embedded commas parse intact.
    const shadman = result.rows.find((r) => r.areaKey === "shadman 1,2,3");
    expect(shadman).toMatchObject({ area: "shadman 1,2,3", price: 380 });
    const nhs = result.rows.find((r) => r.areaKey === "nhs phase !,2,3");
    expect(nhs).toMatchObject({ price: 380 });
  });

  it("parses the University Road card: 110 rows, no errors", () => {
    const result = parseAreaRatesCsv(readFixture(FILE_UNIVERSITY));
    expect(result.errors).toEqual([]);
    expect(result.duplicates).toEqual([]);
    expect(result.rows).toHaveLength(110);
    // Same area, different vendor, different price (per-vendor rate cards).
    const b1 = result.rows.find((r) => r.areaKey === "gulshan block 1");
    expect(b1).toMatchObject({ price: 180 });
  });

  it("prices the SAME area differently across vendor files (per-vendor cards)", () => {
    const disco = parseAreaRatesCsv(readFixture(FILE_DISCO));
    const university = parseAreaRatesCsv(readFixture(FILE_UNIVERSITY));
    const discoB1 = disco.rows.find((r) => r.areaKey === "gulshan block 1");
    const uniB1 = university.rows.find((r) => r.areaKey === "gulshan block 1");
    expect(discoB1?.price).toBe(170);
    expect(uniB1?.price).toBe(180);
  });
});

// ─── Tolerances and per-row failure modes ─────────────────────────────────────

describe("parseAreaRatesCsv — tolerances", () => {
  it("accepts a case-insensitive header row with trailing spaces", () => {
    const result = parseAreaRatesCsv("AREA , DELIVERY CHARGES \nGulshan block 1,170\n");
    expect(result.headerDetected).toBe(true);
    expect(result.rows).toHaveLength(1);
    expect(result.errors).toEqual([]);
  });

  it("parses data even when the header row is absent", () => {
    const result = parseAreaRatesCsv("Gulshan block 1,170\nGulshan block 2,180");
    expect(result.headerDetected).toBe(false);
    expect(result.rows).toHaveLength(2);
  });

  it("skips blank lines (including CR-only and whitespace-only lines)", () => {
    const result = parseAreaRatesCsv(
      "Area,Delivery Charges\r\n\r\nGulshan block 1,170\r\n   \r\n\r\n"
    );
    expect(result.rows).toHaveLength(1);
    expect(result.errors).toEqual([]);
  });

  it("handles CRLF line endings and a missing trailing newline", () => {
    const result = parseAreaRatesCsv("Area,Charges\r\nA block,100\r\nB block,200");
    expect(result.rows).toHaveLength(2);
    expect(result.rows[1]).toMatchObject({ area: "B block", price: 200 });
  });

  it("keeps the LAST price for a duplicated area and surfaces a warning", () => {
    const result = parseAreaRatesCsv(
      "Area,Delivery Charges\nGulshan block 1 ,170\nOther,200\ngulshan  BLOCK 1,220\n"
    );
    expect(result.rows).toHaveLength(2);
    const winner = result.rows.find((r) => r.areaKey === "gulshan block 1");
    expect(winner?.price).toBe(220);
    expect(result.duplicates).toHaveLength(1);
    expect(result.duplicates[0]).toMatchObject({
      areaKey: "gulshan block 1",
      line: 4,
      firstLine: 2,
    });
  });

  it("reports a non-numeric price as a per-row error, never a silent drop", () => {
    const result = parseAreaRatesCsv("Area,Delivery Charges\nGulshan block 1,abc\nOk block,100\n");
    expect(result.rows).toHaveLength(1);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toMatchObject({ line: 2, reason: "invalidPrice" });
  });

  it("rejects zero and negative prices (price must be > 0)", () => {
    const result = parseAreaRatesCsv("Area,Charges\nA,0\nB,-50\nC,10\n");
    expect(result.rows).toHaveLength(1);
    expect(result.errors).toHaveLength(2);
    expect(result.errors.map((e) => e.reason)).toEqual(["nonPositivePrice", "nonPositivePrice"]);
  });

  it("reports a row without any comma as missing its price", () => {
    const result = parseAreaRatesCsv("Area,Charges\nGulshan block 1\n");
    expect(result.rows).toHaveLength(0);
    expect(result.errors[0]).toMatchObject({ line: 2, reason: "missingPrice" });
  });

  it("reports an empty area as a per-row error", () => {
    const result = parseAreaRatesCsv("Area,Charges\n ,150\n");
    expect(result.rows).toHaveLength(0);
    expect(result.errors[0]).toMatchObject({ line: 2, reason: "emptyArea" });
  });

  it("returns nothing but no crash for an empty file", () => {
    const result = parseAreaRatesCsv("");
    expect(result.rows).toEqual([]);
    expect(result.errors).toEqual([]);
    expect(result.duplicates).toEqual([]);
  });
});

// ─── Stage 2b: the 3-column `Zone, Area, Delivery Charges` shape ──────────────

describe("parseAreaRatesCsv — 3-column files", () => {
  it("reads the repeated-zone card: every quirk still tolerated, zone per row", () => {
    const result = parseAreaRatesCsv(readFixture(FILE_REPEATED_ZONE), { zones: ZONES });
    expect(result.headerDetected).toBe(true);
    expect(result.hasZoneColumn).toBe(true);

    // The zone REPEATS: 4 Gulshan rows (one of which has no price), 2 Clifton, 1 DHA.
    expect(result.rows).toHaveLength(6);
    expect(result.rows.map((r) => r.zone)).toEqual([
      "Gulshan-e-Iqbal",
      "Gulshan-e-Iqbal",
      "Gulshan-e-Iqbal",
      "Clifton",
      "Clifton",
      "DHA",
    ]);

    // A matched zone resolves to the SERVER's spelling and id, whatever casing
    // the sheet used ("gulshan-e-iqbal" on line 4, "Clifton " on line 7).
    expect(result.rows[2]).toMatchObject({
      zone: "Gulshan-e-Iqbal",
      zoneId: ZONES[0].id,
      area: "shadman 1,2,3", // quoted field with embedded commas, in column TWO
      price: 380,
    });
    expect(result.rows[4]).toMatchObject({ zone: "Clifton", zoneId: ZONES[1].id });

    // Trailing spaces in the header ("Zone ,Area ,Delivery Charges ") and in an
    // area name are still absorbed.
    expect(result.rows[1]).toMatchObject({ area: "Gulshan block 2", price: 180 });

    // The missing price is still a per-row error, not a silent drop.
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toMatchObject({ line: 5, reason: "missingPrice" });
    expect(result.errors[0].raw).toContain("FB Area block 21");
    expect(result.duplicates).toEqual([]);
  });

  it("makes an unknown zone a per-row error — zones are never auto-created", () => {
    const result = parseAreaRatesCsv(readFixture(FILE_UNKNOWN_ZONE), { zones: ZONES });
    expect(result.hasZoneColumn).toBe(true);
    // The two rows naming real zones survive; the bad rows do not vanish.
    expect(result.rows).toHaveLength(2);
    expect(result.rows.map((r) => r.zone)).toEqual(["Gulshan-e-Iqbal", "Clifton"]);

    expect(result.errors).toHaveLength(2);
    expect(result.errors[0]).toMatchObject({ line: 3, reason: "unknownZone", zone: "Malir Cantt" });
    expect(result.errors[0].raw).toContain("Malir chek post 5");
    // A blank zone cell is its own reason — the operator deleted the repeat.
    expect(result.errors[1]).toMatchObject({ line: 5, reason: "emptyZone" });
  });

  it("keeps the same area name under two zones as two rows, and dedupes within a zone", () => {
    const result = parseAreaRatesCsv(readFixture(FILE_SAME_AREA_TWO_ZONES), { zones: ZONES });
    // "Block 1" exists in three zones at three prices — all legitimate.
    expect(result.rows).toHaveLength(3);
    expect(result.rows.map((r) => [r.zone, r.price])).toEqual([
      ["Gulshan-e-Iqbal", 195], // last price within the zone wins (line 5)
      ["Clifton", 250],
      ["Bahria Town", 900],
    ]);
    // Only the repeat WITHIN Gulshan-e-Iqbal is a duplicate.
    expect(result.duplicates).toHaveLength(1);
    expect(result.duplicates[0]).toMatchObject({
      zone: "Gulshan-e-Iqbal",
      areaKey: "block 1",
      line: 5,
      firstLine: 2,
    });
    expect(result.errors).toEqual([]);
  });

  it("passes zone names through unvalidated when no zone list is supplied", () => {
    // The upload surface loads zones asynchronously; a parse that runs before
    // they arrive must not invent `unknownZone` errors for real zones.
    const result = parseAreaRatesCsv(readFixture(FILE_UNKNOWN_ZONE));
    expect(result.rows).toHaveLength(3);
    expect(result.rows[1]).toMatchObject({ zone: "Malir Cantt", zoneId: null });
    // The structurally-empty zone cell is still an error.
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toMatchObject({ line: 5, reason: "emptyZone" });
  });

  it("still reports bad prices per row in 3-column mode", () => {
    const csv = "Zone,Area,Delivery Charges\nClifton,A,abc\nClifton,B,0\nClifton,C,120\n";
    const result = parseAreaRatesCsv(csv, { zones: ZONES });
    expect(result.rows).toHaveLength(1);
    expect(result.errors.map((e) => [e.line, e.reason])).toEqual([
      [2, "invalidPrice"],
      [3, "nonPositivePrice"],
    ]);
  });

  it("reports an empty area in 3-column mode without blaming the zone", () => {
    const result = parseAreaRatesCsv("Zone,Area,Charges\nClifton, ,150\n", { zones: ZONES });
    expect(result.rows).toHaveLength(0);
    expect(result.errors[0]).toMatchObject({ line: 2, reason: "emptyArea" });
  });

  it("treats an unquoted comma in the area as a bad price, never a plausible wrong one", () => {
    // `Clifton,shadman 1,2,3,380` — the tail is re-joined, so it fails loudly
    // instead of silently importing "shadman 1" at Rs 2.
    const result = parseAreaRatesCsv("Zone,Area,Charges\nClifton,shadman 1,2,3,380\n", {
      zones: ZONES,
    });
    expect(result.rows).toHaveLength(0);
    expect(result.errors[0]).toMatchObject({ line: 2, reason: "invalidPrice" });
  });
});

// ─── Back-compat: 2-column files ride the target's own zone ───────────────────

describe("parseAreaRatesCsv — 2-column back-compat", () => {
  it("reports hasZoneColumn=false for every real vendor card", () => {
    for (const file of [FILE_MOOR, FILE_CHORANGI, FILE_DISCO, FILE_UNIVERSITY]) {
      const result = parseAreaRatesCsv(readFixture(file), { zones: ZONES });
      expect(result.hasZoneColumn).toBe(false);
      expect(result.rows[0].zone).toBeNull();
    }
  });

  it("stamps the target branch's own zone on every row when one is given", () => {
    const result = parseAreaRatesCsv(readFixture(FILE_UNIVERSITY), {
      zones: ZONES,
      defaultZone: ZONES[0],
    });
    expect(result.rows).toHaveLength(110);
    expect(result.rows.every((r) => r.zone === "Gulshan-e-Iqbal")).toBe(true);
    expect(result.rows.every((r) => r.zoneId === ZONES[0].id)).toBe(true);
  });

  it("leaves rows zone-less when the target has no zone (vendor-wide fallback card)", () => {
    const result = parseAreaRatesCsv(readFixture(FILE_MOOR), { zones: ZONES });
    expect(result.rows.every((r) => r.zone === null && r.zoneId === null)).toBe(true);
  });

  it("never guesses the shape from a data row's comma count", () => {
    // A real M00R row: `"scheme 33 sumera Chowk  to chek post 5 ,6,1,2",500`.
    // Three commas, still a 2-column file — only the header decides.
    const result = parseAreaRatesCsv(readFixture(FILE_MOOR), { zones: ZONES });
    expect(result.hasZoneColumn).toBe(false);
    const scheme = result.rows.find((r) => r.areaKey.includes("chek post 5 ,6,1,2"));
    expect(scheme).toMatchObject({
      area: "scheme 33 sumera Chowk to chek post 5 ,6,1,2",
      price: 500,
    });
  });

  it("reads a headerless file as 2-column (the pre-stage-2b default)", () => {
    const result = parseAreaRatesCsv("Gulshan block 1,170\nGulshan block 2,180", { zones: ZONES });
    expect(result.headerDetected).toBe(false);
    expect(result.hasZoneColumn).toBe(false);
    expect(result.rows).toHaveLength(2);
  });

  it("dedupes on area alone when there is no zone column", () => {
    const result = parseAreaRatesCsv("Area,Charges\nBlock 1,170\nblock  1 ,220\n", {
      zones: ZONES,
      defaultZone: ZONES[0],
    });
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]).toMatchObject({ price: 220, zone: "Gulshan-e-Iqbal" });
    expect(result.duplicates).toHaveLength(1);
  });
});

// ─── The downloadable template is read back by this same parser ───────────────

describe("buildAreaRatesTemplateCsv", () => {
  it("round-trips through the parser with zero errors", () => {
    const csv = buildAreaRatesTemplateCsv(ZONES.map((z) => z.name));
    const result = parseAreaRatesCsv(csv, { zones: ZONES });
    expect(result.headerDetected).toBe(true);
    expect(result.hasZoneColumn).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.rows).toHaveLength(3);
  });

  it("repeats the first zone across two rows so the format teaches itself", () => {
    const csv = buildAreaRatesTemplateCsv(ZONES.map((z) => z.name));
    const result = parseAreaRatesCsv(csv, { zones: ZONES });
    expect(result.rows[0].zone).toBe("Gulshan-e-Iqbal");
    expect(result.rows[1].zone).toBe("Gulshan-e-Iqbal");
    expect(result.rows[2].zone).toBe("Clifton");
  });

  it("quotes a zone name containing a comma so it survives the round-trip", () => {
    const zones: KnownZone[] = [{ id: "z1", name: "Karachi, South" }];
    const csv = buildAreaRatesTemplateCsv(zones.map((z) => z.name));
    const result = parseAreaRatesCsv(csv, { zones });
    expect(result.errors).toEqual([]);
    expect(result.rows[0]).toMatchObject({ zone: "Karachi, South", zoneId: "z1" });
  });

  it("falls back to a readable placeholder when no zones are loaded", () => {
    const csv = buildAreaRatesTemplateCsv();
    expect(csv.startsWith("Zone,Area,Delivery Charges")).toBe(true);
    const result = parseAreaRatesCsv(csv);
    expect(result.errors).toEqual([]);
    expect(result.rows).toHaveLength(2); // same placeholder zone → "Block 1" dedupes
  });
});
