// Order assignability contract (All Orders action button).
//
// The backend's assignRider() only accepts orders whose raw status is
// `pending_assignment` (foodgo-backend src/services/order.service.js), and a
// reassign returns the order to that pool with riderId = null. The All Orders
// list originally rendered "Assign Order" on EVERY row — including Delivered
// and Cancelled orders — so the label promised an action the backend would
// 409. This test pins isOrderAssignable() to the backend guard: only a
// pending order with no rider is assignable, everything else reads
// "View Order" — and the label exists in en, ur and ar.

import { isOrderAssignable } from "@/lib/orders/order-display";
import enAdmin from "@/i18n/messages/en/admin";
import urAdmin from "@/i18n/messages/ur/admin";
import arAdmin from "@/i18n/messages/ar/admin";

/** Raw lifecycle statuses at which assignRider() would reject the order. */
const NON_ASSIGNABLE_RAW_STATUSES = [
  "assigned",
  "on_route_to_pickup",
  "arrived_at_vendor",
  "payment_confirmed_at_pickup",
  "order_picked_up",
  "on_the_way",
  "arrived_at_customer",
  "delivered",
  "completed",
  "cod_settled",
  "cancelled",
  "returned",
  "failed_delivery",
  "conflicted",
  "resolved",
] as const;

type Messages = { orders: { assignOrder: string; viewOrder: string } };

describe("isOrderAssignable mirrors the backend assign guard", () => {
  it("allows a pending_assignment order with no rider", () => {
    expect(isOrderAssignable({ status: "pending_assignment", riderId: null })).toBe(true);
  });

  it("trusts the backend displayStatus when present", () => {
    expect(isOrderAssignable({ status: "pending_assignment", displayStatus: "pending" })).toBe(
      true
    );
    // The backend is the authority — a conflicted displayStatus wins over a
    // stale-looking raw column (conflicted orders reassign, they don't assign).
    expect(isOrderAssignable({ status: "pending_assignment", displayStatus: "conflicted" })).toBe(
      false
    );
  });

  it.each(NON_ASSIGNABLE_RAW_STATUSES)("rejects raw status '%s'", (status) => {
    expect(isOrderAssignable({ status, riderId: null })).toBe(false);
  });

  it("rejects any order that already has a rider working it", () => {
    expect(isOrderAssignable({ status: "pending_assignment", riderId: "rider-1" })).toBe(false);
  });

  it.each([
    ["en", enAdmin as unknown as Messages],
    ["ur", urAdmin as unknown as Messages],
    ["ar", arAdmin as unknown as Messages],
  ])("both action labels resolve in %s", (_locale, messages) => {
    for (const label of [messages.orders.assignOrder, messages.orders.viewOrder]) {
      expect(typeof label).toBe("string");
      expect(label.length).toBeGreaterThan(0);
    }
  });
});
