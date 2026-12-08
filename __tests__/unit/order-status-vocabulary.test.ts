// Order-status display vocabulary contract (foodgo-backend
// src/helpers/orderDisplay.js is the owner spec).
//
// Approved product decision: an order reads ONLY "Delivered" (goods handed
// over, money leg open) or "Completed" (fully closed, any payment type).
// "Settled" and "COD Completed" are RETIRED as ORDER labels — the backend's
// deriveDisplayStatus() now maps `cod_settled` → 'completed' unconditionally,
// and keeps 'settled' in the closed set only so cached snapshots still parse.
// This test pins the admin web to that contract:
//   1. the client fallback map mirrors the backend (`cod_settled` → completed);
//   2. a legacy 'settled' displayStatus still parses (backend is authority);
//   3. every locale labels the retired 'settled' value exactly as "Completed";
//   4. raw-status FILTER maps keep `cod_settled` distinguishable from
//      `delivered` (two separate selectable options must not collide);
//   5. the retired value keeps the same chip tone as 'completed'.
// The word "Settled" survives ONLY on settlement RECORDS
// (admin.settlements.statusBadge.verified etc.) — not asserted here.
//
// Second approved decision (arrival states): `arrived_at_vendor` and
// `arrived_at_customer` are TWO display values, not one "Arrived", because the
// dispatcher's escalation differs — a rider parked at the vendor means the FOOD
// is late, a rider parked at the customer means the CUSTOMER is not answering.
// The collapse is one line away and looks like a tidy-up, so it is pinned below:
// the two values must differ from each other, must both differ from
// 'on_the_way', and must carry a distinct non-empty label in EVERY locale.
// NOTE: nothing in this suite enumerates catalog keys generically, so these are
// the only guards against a missing arrival key shipping as Latin-script
// fallback text inside an Urdu/Arabic page.

import {
  CLOSED_DISPLAY_STATUSES,
  ORDER_DISPLAY_STATUSES,
  isClosedDisplayStatus,
  isKnownDisplayStatus,
  orderDisplayStatus,
  orderSettlementSource,
  orderStatusToneClass,
  showsSettlementSourceTag,
  FLEET_LEGEND_STAGES,
  ORDER_STAGE_MAP_COLORS,
} from "@/lib/orders/order-display";
import enShared from "@/i18n/messages/en/shared";
import urShared from "@/i18n/messages/ur/shared";
import arShared from "@/i18n/messages/ar/shared";
import enFoodgo from "@/i18n/messages/en/foodgo";
import urFoodgo from "@/i18n/messages/ur/foodgo";
import arFoodgo from "@/i18n/messages/ar/foodgo";
import enAdmin from "@/i18n/messages/en/admin";
import urAdmin from "@/i18n/messages/ur/admin";
import arAdmin from "@/i18n/messages/ar/admin";
import enTracking from "@/i18n/messages/en/tracking";
import urTracking from "@/i18n/messages/ur/tracking";
import arTracking from "@/i18n/messages/ar/tracking";

type StatusMap = Record<string, string>;
type SharedMessages = { order: { status: StatusMap } };
type FoodgoMessages = { status: StatusMap };
type AdminMessages = { orderDetail: { status: StatusMap } };
type TrackingMessages = { status: StatusMap };

const SHARED_LOCALES: [string, SharedMessages][] = [
  ["en", enShared as unknown as SharedMessages],
  ["ur", urShared as unknown as SharedMessages],
  ["ar", arShared as unknown as SharedMessages],
];

describe("order display-status fallback mirrors the backend contract", () => {
  it("maps raw `cod_settled` to 'completed' — never 'settled'", () => {
    expect(orderDisplayStatus({ status: "cod_settled" })).toBe("completed");
  });

  it("keeps `delivered` conservative (raw column carries no payment info)", () => {
    expect(orderDisplayStatus({ status: "delivered" })).toBe("delivered");
  });

  it("trusts the backend's displayStatus over the raw column", () => {
    expect(orderDisplayStatus({ status: "cod_settled", displayStatus: "completed" })).toBe(
      "completed"
    );
  });

  it("still parses a legacy 'settled' displayStatus from cached snapshots", () => {
    expect(orderDisplayStatus({ status: "cod_settled", displayStatus: "settled" })).toBe("settled");
    expect(isKnownDisplayStatus("settled")).toBe(true);
  });

  it("gives the retired 'settled' value the same chip tone as 'completed'", () => {
    expect(orderStatusToneClass("settled")).toBe(orderStatusToneClass("completed"));
  });
});

// ─── An ONLINE order can now stay Delivered ──────────────────────────────────
//
// Until the online delivery-fee SOP, "online ⇒ nothing left to collect" was
// true, and the temptation on every client was to shortcut `delivered + online`
// to Completed. It is now FALSE for a cash_wallet vendor: the customer paid the
// gateway, which settles to the VENDOR, so the vendor is holding the rider's
// delivery fee and the money leg is open. The backend owner
// (helpers/orderDisplay.deriveDisplayStatus) carries
// `isOnline && !riderFeeOwed(order)` for exactly this case.
//
// The admin's fallback map was already conservative, which is what saves it —
// this group pins that it STAYS conservative, since `riderFeeOwed` now sits on
// DisplayableOrder and makes the shortcut look newly available.
describe("an online order whose rider fee is unpaid reads Delivered", () => {
  const feeOwed = {
    status: "delivered",
    paymentType: "online",
    riderFeeOwed: true,
  } as const;

  it("honours the backend's displayStatus", () => {
    expect(orderDisplayStatus({ ...feeOwed, displayStatus: "delivered" })).toBe("delivered");
  });

  it("the raw-status fallback does NOT upgrade it to completed", () => {
    expect(orderDisplayStatus(feeOwed)).toBe("delivered");
  });

  it("an online order with NO fee outstanding is still only as good as the server says", () => {
    // The fallback cannot tell these apart — which is precisely why it must
    // never guess 'completed' from paymentType.
    expect(orderDisplayStatus({ status: "delivered", paymentType: "online" })).toBe("delivered");
    expect(
      orderDisplayStatus({
        status: "delivered",
        paymentType: "online",
        displayStatus: "completed",
      })
    ).toBe("completed");
  });

  it("riderFeeOwed never changes the mapping by itself (server-derived only)", () => {
    // The flag exists so an order-detail surface can EXPLAIN the status, not to
    // re-derive it. Two orders differing only in this flag must map the same.
    expect(orderDisplayStatus({ status: "delivered", riderFeeOwed: true })).toBe(
      orderDisplayStatus({ status: "delivered", riderFeeOwed: false })
    );
    expect(orderDisplayStatus({ status: "cod_settled", riderFeeOwed: true })).toBe("completed");
  });

  it("'delivered' and 'completed' keep DIFFERENT labels in every locale", () => {
    // If these ever collapse, an admin cannot tell an order with an open money
    // leg from a closed one — the question this whole vocabulary answers.
    for (const [locale, messages] of SHARED_LOCALES) {
      const { delivered, completed } = messages.order.status;
      expect({ locale, has: typeof delivered }).toEqual({ locale, has: "string" });
      expect({ locale, has: typeof completed }).toEqual({ locale, has: "string" });
      expect({ locale, same: delivered === completed }).toEqual({ locale, same: false });
    }
  });

  // NOT asserted: a distinct CHIP TONE for 'delivered'. Both end states are
  // success-green today, which predates this feature and is a deliberate
  // product choice (a delivered order is good news); the two LABELS above are
  // what carry the distinction. Pinning the tone here would turn a design
  // decision into a build failure.
});

describe("arrival states stay DISTINCT from each other and from on_the_way", () => {
  it("maps each raw arrival to its own display value", () => {
    expect(orderDisplayStatus({ status: "arrived_at_vendor" })).toBe("arrived_at_vendor");
    expect(orderDisplayStatus({ status: "arrived_at_customer" })).toBe("arrived_at_customer");
  });

  it("never collapses the two arrivals onto one value", () => {
    expect(orderDisplayStatus({ status: "arrived_at_vendor" })).not.toBe(
      orderDisplayStatus({ status: "arrived_at_customer" })
    );
  });

  it("no longer hides an arrival inside 'assigned' / 'on_the_way'", () => {
    expect(orderDisplayStatus({ status: "arrived_at_vendor" })).not.toBe("assigned");
    expect(orderDisplayStatus({ status: "arrived_at_customer" })).not.toBe("on_the_way");
  });

  it("keeps the rider-at-the-vendor-counter status with the vendor arrival", () => {
    // payment_confirmed_at_pickup: money changed hands, the rider has not moved.
    expect(orderDisplayStatus({ status: "payment_confirmed_at_pickup" })).toBe("arrived_at_vendor");
  });

  it("treats both as known display values", () => {
    expect(isKnownDisplayStatus("arrived_at_vendor")).toBe(true);
    expect(isKnownDisplayStatus("arrived_at_customer")).toBe(true);
  });

  it("gives both a chip tone that differs from 'on_the_way'", () => {
    const onTheWay = orderStatusToneClass("on_the_way");
    expect(orderStatusToneClass("arrived_at_vendor")).not.toBe(onTheWay);
    expect(orderStatusToneClass("arrived_at_customer")).not.toBe(onTheWay);
  });

  it.each(SHARED_LOCALES)(
    "shared.order.status labels both arrivals distinctly in %s",
    (_locale, messages) => {
      const { arrived_at_vendor, arrived_at_customer, on_the_way } = messages.order.status;
      for (const label of [arrived_at_vendor, arrived_at_customer]) {
        expect(typeof label).toBe("string");
        expect(label.length).toBeGreaterThan(0);
        expect(label).not.toBe(on_the_way);
      }
      expect(arrived_at_vendor).not.toBe(arrived_at_customer);
    }
  );

  it("reuses the shipped English trip-event wording", () => {
    const { arrived_at_vendor, arrived_at_customer } = (enShared as unknown as SharedMessages).order
      .status;
    expect(arrived_at_vendor).toBe("Arrived at Vendor");
    expect(arrived_at_customer).toBe("Arrived at Customer");
  });
});

describe("status BADGES label the retired 'settled' value as Completed", () => {
  it.each(SHARED_LOCALES)(
    "shared.order.status.settled === .completed in %s",
    (_locale, messages) => {
      const { settled, completed } = messages.order.status;
      expect(typeof settled).toBe("string");
      expect(settled.length).toBeGreaterThan(0);
      expect(settled).toBe(completed);
    }
  );

  it("reads exactly 'Completed' in English", () => {
    expect((enShared as unknown as SharedMessages).order.status.settled).toBe("Completed");
  });
});

describe("raw-status FILTER maps keep cod_settled distinguishable", () => {
  it.each([
    ["en", enFoodgo as unknown as FoodgoMessages],
    ["ur", urFoodgo as unknown as FoodgoMessages],
    ["ar", arFoodgo as unknown as FoodgoMessages],
  ])("foodgo.status: cod_settled ≠ delivered in %s", (_locale, messages) => {
    const { cod_settled, delivered } = messages.status;
    expect(typeof cod_settled).toBe("string");
    expect(cod_settled.length).toBeGreaterThan(0);
    expect(cod_settled).not.toBe(delivered);
  });

  it.each([
    ["en", enAdmin as unknown as AdminMessages],
    ["ur", urAdmin as unknown as AdminMessages],
    ["ar", arAdmin as unknown as AdminMessages],
  ])("admin.orderDetail.status: cod_settled ≠ delivered in %s", (_locale, messages) => {
    const { cod_settled, delivered } = messages.orderDetail.status;
    expect(typeof cod_settled).toBe("string");
    expect(cod_settled.length).toBeGreaterThan(0);
    expect(cod_settled).not.toBe(delivered);
  });

  it("keeps the settled qualifier on the English filter labels", () => {
    expect((enFoodgo as unknown as FoodgoMessages).status.cod_settled).toBe("Completed (settled)");
    expect((enAdmin as unknown as AdminMessages).orderDetail.status.cod_settled).toBe(
      "Completed (settled)"
    );
  });
});

describe("customer tracking timeline speaks the unified vocabulary", () => {
  it.each([
    ["en", enTracking as unknown as TrackingMessages],
    ["ur", urTracking as unknown as TrackingMessages],
    ["ar", arTracking as unknown as TrackingMessages],
  ])("tracking.status.cod_settled resolves and ≠ delivered in %s", (_locale, messages) => {
    const { cod_settled, delivered } = messages.status;
    expect(typeof cod_settled).toBe("string");
    expect(cod_settled.length).toBeGreaterThan(0);
    expect(cod_settled).not.toBe(delivered);
  });

  it("reads exactly 'Completed' in English", () => {
    expect((enTracking as unknown as TrackingMessages).status.cod_settled).toBe("Completed");
  });
});

// ─── COD settlement claim: an order cleared from the rider's wallet ──────────
//
// Admin approving a vendor's COD claim moves each covered order to raw
// `cod_settled` with `codSettledTo='admin'` (metadata.codClearance marks the
// rider-wallet path). NO new display or completion value was added for it, on
// purpose: such an order reads exactly like any settle-with-admin order —
// "Completed", tagged "Settle with Admin". This pins that reuse, so nobody
// invents a "Cleared" status the other two clients would not know.
describe("an order cleared through a COD settlement claim", () => {
  const cleared = {
    status: "cod_settled",
    paymentType: "cod",
    settlementSource: "admin" as const,
  };

  it("reads Completed (from the raw fallback and from the server's displayStatus)", () => {
    expect(orderDisplayStatus(cleared)).toBe("completed");
    expect(orderDisplayStatus({ ...cleared, displayStatus: "completed" })).toBe("completed");
  });

  it("carries the Settle-with-Admin tag", () => {
    expect(orderSettlementSource(cleared)).toBe("admin");
    expect(showsSettlementSourceTag(cleared)).toBe(true);
  });

  it.each(SHARED_LOCALES)("labels it in %s with the existing vocabulary", (_locale, messages) => {
    const m = messages as unknown as {
      order: { status: StatusMap; settlementSource: Record<string, string> };
    };
    expect(m.order.status.completed?.length ?? 0).toBeGreaterThan(0);
    expect(m.order.settlementSource.admin?.length ?? 0).toBeGreaterThan(0);
  });
});

// Order stage clock (2026-10-24). A CLOSED display stage shows when it closed
// ("at 14:32"); an OPEN one ticks. `delivered` and `conflicted` are deliberately
// OPEN — goods are handed over but money (or the dispute) is outstanding, and
// how long is exactly what the operator wants. Folding them into the closed set
// looks like a tidy-up and would freeze the board on precisely the rows that
// need chasing.
describe("stage-clock closed set", () => {
  it("is exactly completed / settled / cancelled / returned / failed / resolved", () => {
    expect([...CLOSED_DISPLAY_STATUSES].sort()).toEqual([
      "cancelled",
      "completed",
      "failed",
      "resolved",
      "returned",
      "settled",
    ]);
  });

  it.each(["delivered", "conflicted"])("⭐ %s is OPEN (keeps ticking)", (s) => {
    expect(isClosedDisplayStatus(s)).toBe(false);
  });

  it.each(["pending", "assigned", "arrived_at_vendor", "on_the_way", "arrived_at_customer"])(
    "in-flight %s is OPEN",
    (s) => {
      expect(isClosedDisplayStatus(s)).toBe(false);
    }
  );

  it("every closed value is a known display status (no typo can silently tick forever)", () => {
    for (const s of CLOSED_DISPLAY_STATUSES) expect(isKnownDisplayStatus(s)).toBe(true);
  });

  it("every known display status is classified, and an unknown value is open", () => {
    const open = ORDER_DISPLAY_STATUSES.filter((s) => !isClosedDisplayStatus(s));
    expect(open.length + CLOSED_DISPLAY_STATUSES.length).toBe(ORDER_DISPLAY_STATUSES.length);
    expect(isClosedDisplayStatus("some_future_status")).toBe(false);
  });

  it("a raw cod_settled row resolves into the closed set via the display fallback", () => {
    expect(isClosedDisplayStatus(String(orderDisplayStatus({ status: "cod_settled" })))).toBe(true);
  });
});

// Live map part 2: the stage ring colours by DISPLAY status and the rider card /
// legend label each stage through shared.order.status — the same words as the
// order board's badge. Every stage the map can colour must therefore have a
// label in every locale, and the palette must speak the display vocabulary.
describe("live-map stage ring speaks the display vocabulary", () => {
  it("every colour key is a known display status (no raw `order_picked_up` etc.)", () => {
    for (const key of Object.keys(ORDER_STAGE_MAP_COLORS)) {
      expect({ key, known: isKnownDisplayStatus(key) }).toEqual({ key, known: true });
    }
    expect(ORDER_STAGE_MAP_COLORS).not.toHaveProperty("order_picked_up");
    expect(ORDER_STAGE_MAP_COLORS).not.toHaveProperty("on_route_to_pickup");
  });

  it.each(SHARED_LOCALES)(
    "shared.order.status labels every legend stage and every coloured stage in %s",
    (locale, messages) => {
      for (const s of [...FLEET_LEGEND_STAGES, ...Object.keys(ORDER_STAGE_MAP_COLORS)]) {
        const label = messages.order.status[s];
        expect({ locale, s, ok: typeof label === "string" && label.trim().length > 0 }).toEqual({
          locale,
          s,
          ok: true,
        });
      }
    }
  );
});
