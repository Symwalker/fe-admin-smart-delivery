// Settlement history ↔ GET /settlement data contract (VB#1 / VB#10).
//
// THE BUG THIS PINS: the history table read tripId / orderNumber / customerName /
// codCollection / deliveryFee FLAT off each list item — but the backend only
// ships those nested per covered order in `orders[]` (settlement.service.js
// `hydrateOrders`), and the route's response schema declares them nowhere else,
// so the flat reads were undefined on EVERY row. Four columns rendered "—"
// permanently and Trip-ID search matched nothing, with no error anywhere —
// a silent-success failure on the feature's headline columns.
//
// The fixtures below are shaped exactly like the backend list mapper's output
// (flat keys absent, orders[] populated). If the backend ever ships the flat
// keys too, they win — the last test pins that precedence.

// next-intl's ESM chain (via use-intl) doesn't survive the jest transform, so
// mock it exactly as __tests__/unit/trip-events-timeline.test.tsx does. The
// helpers under test are pure; the mock only exists to let the module load.
jest.mock("next-intl", () => ({
  __esModule: true,
  useTranslations: () => {
    const t = (key: string) => key;
    t.has = () => true;
    return t;
  },
}));

import {
  settlementRowFields,
  settlementSearchHaystack,
} from "@/components/settlement/settlement-history";
import type { SettlementListItem } from "@/hooks/use-foodgo";

/** A single-order Pick & Pay row, exactly as listSettlements returns it. */
const pickAndPayRow: SettlementListItem = {
  pinEventId: "pe-1",
  purpose: "pick_and_pay",
  settleTo: "vendor",
  settlementType: "pick_and_pay",
  settledAtPickup: true,
  status: "verified",
  expiresAt: "2026-08-01T10:00:00.000Z",
  total: "1250.00",
  orderCount: 1,
  riderName: "Ahmed Raza",
  vendorName: "Karachi Biryani House",
  settledAt: "2026-07-31T09:30:00.000Z",
  createdAt: "2026-07-31T09:00:00.000Z",
  orders: [
    {
      id: "o-1",
      orderNumber: "KHI-1042",
      tripId: "KHI-1042",
      date: "2026-07-31T09:25:00.000Z",
      customerName: "Sara Khan",
      codCollection: "1250.00",
      deliveryFee: "150.00",
      amount: "1100.00",
      status: "delivered",
    },
  ],
};

/** A batch settlement covering three orders — flat per-order keys stay null. */
const batchRow: SettlementListItem = {
  pinEventId: "pe-2",
  purpose: "settle_bulk",
  settleTo: "vendor",
  settlementType: "batch",
  status: "issued",
  expiresAt: "2026-08-02T10:00:00.000Z",
  total: "4300.00",
  orderCount: 3,
  riderName: "Bilal Shah",
  vendorName: "Lahore Tikka",
  createdAt: "2026-07-31T12:00:00.000Z",
  orders: [
    { id: "o-2", orderNumber: "LHE-2001", tripId: "LHE-2001", customerName: "Ali" },
    { id: "o-3", orderNumber: "LHE-2002", tripId: "LHE-2002", customerName: "Fatima" },
    { id: "o-4", orderNumber: "LHE-2003", tripId: "LHE-2003", customerName: "Usman" },
  ],
};

describe("settlement history row fields (GET /settlement nests per-order columns)", () => {
  it("REPRO: the flat per-order keys are absent on a backend-shaped list item", () => {
    // This is what the old code read — all undefined, so the old rendering was
    // "—" in four columns and search-by-Trip-ID never matched.
    expect(pickAndPayRow.tripId).toBeUndefined();
    expect(pickAndPayRow.orderNumber).toBeUndefined();
    expect(pickAndPayRow.customerName).toBeUndefined();
    expect(pickAndPayRow.codCollection).toBeUndefined();
    expect(pickAndPayRow.deliveryFee).toBeUndefined();
  });

  it("derives every column from the single covered order (incl. Pick & Pay rows)", () => {
    const fields = settlementRowFields(pickAndPayRow);
    expect(fields.tripId).toBe("KHI-1042");
    expect(fields.orderNumber).toBe("KHI-1042");
    expect(fields.customerName).toBe("Sara Khan");
    expect(fields.codCollection).toBe("1250.00");
    expect(fields.deliveryFee).toBe("150.00");
    expect(fields.singleOrder?.id).toBe("o-1");
  });

  it("keeps the aggregate rendering for batch rows (count, not the first order)", () => {
    const fields = settlementRowFields(batchRow);
    // A batch row must NOT borrow one arbitrary order's identity.
    expect(fields.tripId).toBeNull();
    expect(fields.orderNumber).toBeNull();
    expect(fields.customerName).toBeNull();
    expect(fields.singleOrder).toBeNull();
  });

  it("search matches the Trip ID and customer of any covered order", () => {
    expect(settlementSearchHaystack(pickAndPayRow)).toContain("khi-1042");
    expect(settlementSearchHaystack(pickAndPayRow)).toContain("sara khan");
    // Batch rows are findable by ANY order inside them.
    expect(settlementSearchHaystack(batchRow)).toContain("lhe-2002");
    expect(settlementSearchHaystack(batchRow)).toContain("fatima");
    // Rider / vendor names still match.
    expect(settlementSearchHaystack(batchRow)).toContain("bilal shah");
  });

  it("flat keys win when a future backend ships them (forward-compat)", () => {
    const withFlat: SettlementListItem = {
      ...pickAndPayRow,
      tripId: "KHI-9999",
      customerName: "Override Name",
    };
    const fields = settlementRowFields(withFlat);
    expect(fields.tripId).toBe("KHI-9999");
    expect(fields.customerName).toBe("Override Name");
    // Unset flat keys still fall through to the nested order.
    expect(fields.codCollection).toBe("1250.00");
  });
});
