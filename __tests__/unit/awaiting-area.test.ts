// The "can this order be dispatched yet" predicate.
//
// Three surfaces ask it — the All Orders badge, the order-detail assign gate and
// the picker — and they must agree. The cost of disagreement is concrete: a
// board that shows an order as ready while the detail page refuses to assign it,
// or worse, an enabled Assign button that always 422s.

import { isAwaitingArea, isPartnerOrder, partnerQuotedFee } from "@/lib/orders/awaiting-area";
import type { Order } from "@/hooks/use-foodgo";

type MetaOnly = Pick<Order, "metadata">;

const parked: MetaOnly = {
  metadata: { indolj: { merchantId: "12", awaitingArea: true, quotedDeliveryFee: 150 } },
};
const priced: MetaOnly = {
  metadata: { indolj: { merchantId: "12", awaitingArea: false, areaRateId: "rate-1" } },
};
/** A portal or CSV order — no partner block at all. */
const ordinary: MetaOnly = { metadata: { proofPhotoUrl: "x.jpg" } };

describe("isAwaitingArea", () => {
  it("is true only while the partner order has no priced area", () => {
    expect(isAwaitingArea(parked)).toBe(true);
    expect(isAwaitingArea(priced)).toBe(false);
  });

  it("⭐ is false for an ordinary order — the flag only exists on partner orders", () => {
    expect(isAwaitingArea(ordinary)).toBe(false);
  });

  it("is false for missing / null metadata rather than throwing", () => {
    // Orders reach these components from a list endpoint that may omit metadata;
    // a throw here would blank the whole board.
    expect(isAwaitingArea({ metadata: null })).toBe(false);
    expect(isAwaitingArea({})).toBe(false);
    expect(isAwaitingArea(null)).toBe(false);
    expect(isAwaitingArea(undefined)).toBe(false);
  });

  it("⭐ requires a literal true — a truthy value is not enough", () => {
    // Guards against a backend that starts sending "true" or 1: the safe answer
    // when the shape is unexpected is "not blocked", matching the server, which
    // only refuses on === true.
    const odd = { metadata: { indolj: { awaitingArea: "true" } } } as unknown as MetaOnly;
    expect(isAwaitingArea(odd)).toBe(false);
  });
});

describe("isAwaitingArea — public vendor API orders", () => {
  const apiParked: MetaOnly = {
    metadata: { vendorApi: { awaitingArea: true, awaitingAreaReason: "no_coordinates" } },
  };
  const apiPriced: MetaOnly = {
    metadata: { vendorApi: { awaitingArea: false, areaRateId: "rate-1" } },
  };

  it("⭐ is true while a vendor-API order has no priced area", () => {
    expect(isAwaitingArea(apiParked)).toBe(true);
    expect(isAwaitingArea(apiPriced)).toBe(false);
  });

  it("does not label a vendor-API order as an Indolj partner order", () => {
    expect(isPartnerOrder(apiParked)).toBe(false);
  });
});

describe("isPartnerOrder", () => {
  it("separates provenance from dispatchability", () => {
    // A priced partner order is still a partner order — but it is NOT blocked.
    expect(isPartnerOrder(priced)).toBe(true);
    expect(isAwaitingArea(priced)).toBe(false);
    expect(isPartnerOrder(ordinary)).toBe(false);
  });
});

describe("partnerQuotedFee", () => {
  it("returns the partner's own quote for reconciliation", () => {
    expect(partnerQuotedFee(parked)).toBe(150);
  });

  it("returns null when absent — never 0, which would read as free delivery", () => {
    expect(partnerQuotedFee(priced)).toBeNull();
    expect(partnerQuotedFee(ordinary)).toBeNull();
    expect(partnerQuotedFee(null)).toBeNull();
  });

  it("rejects a non-finite value rather than rendering NaN", () => {
    const bad = { metadata: { indolj: { quotedDeliveryFee: NaN } } } as unknown as MetaOnly;
    expect(partnerQuotedFee(bad)).toBeNull();
  });
});
