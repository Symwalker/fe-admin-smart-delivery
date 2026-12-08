import { buildAreaOptions, findAreaOption } from "@/lib/area-rates/area-options";

/**
 * The delivery-area dropdown feeds off TWO sources — the branch zone's area
 * catalogue (real entities) and the branch's resolved rate card (the prices).
 * The merge rule is the whole point: a card row with no catalogue match must
 * survive, or an order that priced correctly yesterday falls through to the
 * flat fare today.
 */

const CATALOGUE = [
  { id: "a1", name: "Gulshan block 1", areaKey: "gulshan block 1" },
  { id: "a2", name: "Gulshan block 2", areaKey: "gulshan block 2" },
  { id: "a3", name: "Gulshan block 3", areaKey: "gulshan block 3" },
];

describe("buildAreaOptions", () => {
  it("prices catalogue areas from the card", () => {
    const options = buildAreaOptions(CATALOGUE, [
      { area: "Gulshan block 1", price: 170 },
      { area: "Gulshan block 2", price: 180 },
    ]);
    expect(options.map((o) => [o.area, o.price])).toEqual([
      ["Gulshan block 1", 170],
      ["Gulshan block 2", 180],
      ["Gulshan block 3", null],
    ]);
    expect(options.every((o) => o.inCatalogue)).toBe(true);
  });

  it("matches card rows to catalogue areas through the normalizer, not by string", () => {
    // The exact typo class this whole change exists to kill.
    const options = buildAreaOptions(CATALOGUE, [{ area: "  gulshan   BLOCK 1 ", price: 170 }]);
    expect(options[0]).toMatchObject({ area: "Gulshan block 1", price: 170, areaId: "a1" });
  });

  it("keeps a legacy card row that has no catalogue match, at the end", () => {
    const options = buildAreaOptions(CATALOGUE, [
      { area: "Gulshan block 1", price: 170 },
      { area: "Malir chek post 5", price: 450 },
    ]);
    const legacy = options.find((o) => o.area === "Malir chek post 5");
    expect(legacy).toMatchObject({ price: 450, areaId: null, inCatalogue: false });
    expect(options[options.length - 1]).toBe(legacy);
  });

  it("degrades to exactly the card when the catalogue is empty (endpoint not deployed)", () => {
    const options = buildAreaOptions(
      [],
      [
        { area: "Gulshan block 1", price: 170 },
        { area: "Gulshan block 2", price: 180 },
      ]
    );
    expect(options.map((o) => o.area)).toEqual(["Gulshan block 1", "Gulshan block 2"]);
    expect(options.every((o) => !o.inCatalogue)).toBe(true);
  });

  it("offers a catalogue area with no card row, unpriced", () => {
    const options = buildAreaOptions(CATALOGUE, []);
    expect(options).toHaveLength(3);
    expect(options.every((o) => o.price === null)).toBe(true);
  });

  it("skips deactivated catalogue areas", () => {
    const options = buildAreaOptions(
      [...CATALOGUE, { id: "a4", name: "Retired area", isActive: false }],
      []
    );
    expect(options.map((o) => o.area)).not.toContain("Retired area");
  });

  it("never emits the same area twice", () => {
    const options = buildAreaOptions(
      [
        { id: "a1", name: "Gulshan block 1" },
        { id: "a1-dup", name: "gulshan  BLOCK 1" },
      ],
      [{ area: "GULSHAN BLOCK 1", price: 170 }]
    );
    expect(options).toHaveLength(1);
    expect(options[0].price).toBe(170);
  });

  it("survives both sources being undefined", () => {
    expect(buildAreaOptions(undefined, undefined)).toEqual([]);
  });
});

describe("findAreaOption", () => {
  const options = buildAreaOptions(CATALOGUE, [{ area: "Gulshan block 1", price: 170 }]);

  it("resolves a stored customerArea through the normalizer", () => {
    expect(findAreaOption(options, "  gulshan  block   1 ")?.price).toBe(170);
  });

  it("returns undefined for an area that is not offered", () => {
    expect(findAreaOption(options, "Nowhere")).toBeUndefined();
  });

  it("returns undefined for blank / absent input", () => {
    expect(findAreaOption(options, "")).toBeUndefined();
    expect(findAreaOption(options, "   ")).toBeUndefined();
    expect(findAreaOption(options, undefined)).toBeUndefined();
  });
});
