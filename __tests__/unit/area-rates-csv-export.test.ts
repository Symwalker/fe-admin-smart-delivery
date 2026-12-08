// Exporting the real area catalogue as an uploadable rate card.
//
// The point of this export is that it ROUND-TRIPS: what it writes, the importer
// must be able to read back. So every test here ends by parsing the output with
// the very parser the upload path uses — a builder that agrees only with itself
// is how a "working" download produces a sheet of skips at upload time.

import {
  buildAreaRatesCsvFromAreas,
  parseAreaRatesCsv,
  AREA_RATE_CSV_HEADER,
} from "@/lib/area-rates/parse-area-rates-csv";

const ZONES = new Map([
  ["z1", "Gulshan-e-Iqbal"],
  ["z2", "Clifton"],
]);

const areas = [
  { name: "Block 2", zoneId: "z1", basePrice: 180, isActive: true },
  { name: "Block 1", zoneId: "z1", basePrice: 170, isActive: true },
  { name: "Sea View", zoneId: "z2", basePrice: 250, isActive: true },
];

describe("buildAreaRatesCsvFromAreas", () => {
  it("writes the canonical header the parser reads back", () => {
    const { csv } = buildAreaRatesCsvFromAreas(areas, ZONES);
    expect(csv.split("\r\n")[0]).toBe(AREA_RATE_CSV_HEADER);
  });

  it("⭐ round-trips through the importer's own parser", () => {
    const { csv, rows } = buildAreaRatesCsvFromAreas(areas, ZONES);
    const parsed = parseAreaRatesCsv(csv);
    expect(parsed.hasZoneColumn).toBe(true);
    expect(parsed.rows).toHaveLength(rows);
    expect(parsed.rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ zone: "Gulshan-e-Iqbal", area: "Block 1", price: 170 }),
        expect.objectContaining({ zone: "Clifton", area: "Sea View", price: 250 }),
      ])
    );
  });

  it("groups by zone, then sorts by area", () => {
    const { csv } = buildAreaRatesCsvFromAreas(areas, ZONES);
    const body = csv.split("\r\n").slice(1).filter(Boolean);
    expect(body).toEqual([
      "Clifton,Sea View,250",
      "Gulshan-e-Iqbal,Block 1,170",
      "Gulshan-e-Iqbal,Block 2,180",
    ]);
  });

  it("⭐ leaves the price blank and COUNTS it, rather than inventing one", () => {
    const { csv, missingPrice, rows } = buildAreaRatesCsvFromAreas(
      [{ name: "Block 3", zoneId: "z1", basePrice: null, isActive: true }],
      ZONES
    );
    expect(missingPrice).toBe(1);
    expect(rows).toBe(1);
    expect(csv).toContain("Gulshan-e-Iqbal,Block 3,");
    // A made-up price would be billed to a real vendor.
    expect(csv).not.toMatch(/Block 3,\d/);
  });

  it("omits inactive areas — pricing one produces a row no order can match", () => {
    const { rows } = buildAreaRatesCsvFromAreas(
      [
        { name: "Live", zoneId: "z1", basePrice: 100, isActive: true },
        { name: "Retired", zoneId: "z1", basePrice: 100, isActive: false },
      ],
      ZONES
    );
    expect(rows).toBe(1);
  });

  it("⭐ omits an area whose zone cannot be named, and counts it", () => {
    // Zones are matched BY NAME on import and never auto-created, so a blank
    // zone would come back as an unknown_zone skip. Better a visible count at
    // download time than a silent skip at upload time.
    const { csv, rows, skippedNoZone } = buildAreaRatesCsvFromAreas(
      [{ name: "Orphan", zoneId: "z-missing", basePrice: 100, isActive: true }],
      ZONES
    );
    expect(rows).toBe(0);
    expect(skippedNoZone).toBe(1);
    expect(csv).not.toContain("Orphan");
  });

  it("quotes a name containing a comma so the column count survives", () => {
    const { csv } = buildAreaRatesCsvFromAreas(
      [{ name: "Block 1, North", zoneId: "z1", basePrice: 90, isActive: true }],
      ZONES
    );
    expect(csv).toContain('"Block 1, North"');
    expect(parseAreaRatesCsv(csv).rows[0]).toEqual(
      expect.objectContaining({ area: "Block 1, North", price: 90 })
    );
  });

  it("an empty catalogue yields a header-only file, not a crash", () => {
    const { csv, rows } = buildAreaRatesCsvFromAreas([], ZONES);
    expect(rows).toBe(0);
    expect(csv.trim()).toBe(AREA_RATE_CSV_HEADER);
  });
});
