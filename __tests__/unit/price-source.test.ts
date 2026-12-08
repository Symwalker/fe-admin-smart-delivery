// "Was this fee a fallback?" — the predicate behind the red row, its badge and
// the detail note. Three surfaces, one answer; and it must match the backend's
// isFallbackPriced (src/helpers/areaRatePricing.js), which writes the trace.

import { fallbackPriceSource, isFallbackPriced, pricedAreaOf } from "@/lib/orders/price-source";
import type { Order } from "@/hooks/use-foodgo";

type MetaOnly = Pick<Order, "metadata">;

const branchPriced: MetaOnly = {
  metadata: { pricing: { mode: "area_rate", areaTier: "branch", customerArea: "Gulshan Block 1" } },
};
const vendorPriced: MetaOnly = {
  metadata: { pricing: { mode: "area_rate", areaTier: "vendor", customerArea: "Gulshan Block 1" } },
};
const basePriced: MetaOnly = {
  metadata: { pricing: { mode: "area_rate", areaTier: "basePrice", customerArea: "Clifton" } },
};
const packagePriced: MetaOnly = { metadata: { pricing: { mode: "flat" } } };
/** An order priced before the trace carried areaTier. */
const legacy: MetaOnly = { metadata: { pricing: { mode: "area_rate" } } };

describe("fallbackPriceSource", () => {
  it("⭐ names the fallback rule that priced the order", () => {
    expect(fallbackPriceSource(vendorPriced)).toBe("vendor_card");
    expect(fallbackPriceSource(basePriced)).toBe("area_base_price");
  });

  it("⭐ is null when the branch's own row priced it — the normal case", () => {
    expect(fallbackPriceSource(branchPriced)).toBeNull();
    expect(isFallbackPriced(branchPriced)).toBe(false);
  });

  it("is null when no rate card was involved at all (package / flat)", () => {
    expect(fallbackPriceSource(packagePriced)).toBeNull();
  });

  it("is null for legacy traces and for missing metadata rather than throwing", () => {
    // Orders reach the board from a list endpoint; a throw here blanks it.
    expect(fallbackPriceSource(legacy)).toBeNull();
    expect(fallbackPriceSource({ metadata: null })).toBeNull();
    expect(fallbackPriceSource({})).toBeNull();
    expect(fallbackPriceSource(null)).toBeNull();
    expect(fallbackPriceSource(undefined)).toBeNull();
  });
});

describe("pricedAreaOf", () => {
  it("returns the area the trace priced, null when absent or blank", () => {
    expect(pricedAreaOf(basePriced)).toBe("Clifton");
    expect(pricedAreaOf(legacy)).toBeNull();
    expect(
      pricedAreaOf({ metadata: { pricing: { mode: "area_rate", customerArea: "  " } } })
    ).toBeNull();
  });
});
