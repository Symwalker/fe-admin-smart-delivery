import { createAdminOrderSchema } from "@/validations/order";
import { createVendorOrderSchema } from "@/validations/vendor";

/**
 * The composed-wire regression the cross-stack verifier caught before ship:
 * an untouched Delivery Charge <input> submits "", and a bare z.coerce turned
 * that into 0 — which the backend honours as an EXPLICIT price override,
 * silently beating the vendor's area-rate card (and the pricing package) with
 * free delivery. Blank must parse to ABSENT, never 0.
 */
const BASE = {
  branchId: "b7b8c9d0-0000-4000-8000-000000000001",
  customerName: "Test Customer",
  customerPhone: "03001234567",
  customerAddress: "House 1, Street 2, Karachi",
  orderTotal: "1500",
};

describe.each([
  ["admin createAdminOrderSchema", createAdminOrderSchema],
  ["vendor createVendorOrderSchema", createVendorOrderSchema],
] as const)("%s — blank delivery charge", (_label, schema) => {
  it('parses "" to ABSENT, not 0', () => {
    const parsed = schema.parse({ ...BASE, deliveryCharge: "" });
    expect(parsed.deliveryCharge).toBeUndefined();
    expect("deliveryCharge" in parsed && parsed.deliveryCharge === 0).toBe(false);
  });

  it("still accepts a real explicit value, including an intentional 0", () => {
    expect(schema.parse({ ...BASE, deliveryCharge: "250" }).deliveryCharge).toBe(250);
    // Typing 0 deliberately remains a valid operator override.
    expect(schema.parse({ ...BASE, deliveryCharge: "0" }).deliveryCharge).toBe(0);
  });

  it("still rejects a negative value", () => {
    expect(() => schema.parse({ ...BASE, deliveryCharge: "-5" })).toThrow();
  });
});
