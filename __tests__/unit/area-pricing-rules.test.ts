import { createAdminOrderSchema } from "@/validations/order";
import { createVendorOrderSchema } from "@/validations/vendor";
import {
  AREA_REQUIRED_MESSAGE,
  CHARGE_ADMIN_ONLY_MESSAGE,
  stripDisallowedCharge,
  withAreaPricingRules,
  type AreaPricingContext,
} from "@/validations/area-pricing-rules";

/**
 * The two rules that had to be BUILT (they were not shipped): the delivery area
 * is soft-mandatory where a rate card applies, and a hand-typed deliveryCharge
 * is admin-only once it does. Both are enforced server-side; these lock the
 * client mirror so the UI cannot reach a state the server will reject — and,
 * just as importantly, so a vendor with NO card keeps today's flow untouched.
 */

const BASE = {
  branchId: "3f8a2b1c-5d6e-4f70-8a91-b2c3d4e5f607",
  customerName: "Test Customer",
  customerPhone: "03001234567",
  customerAddress: "House 12, Street 4",
  orderTotal: 500,
};

const NO_CARD: AreaPricingContext = { cardApplies: false, canOverrideCharge: false };
const CARD_VENDOR: AreaPricingContext = { cardApplies: true, canOverrideCharge: false };
const CARD_ADMIN: AreaPricingContext = { cardApplies: true, canOverrideCharge: true };

describe.each([
  ["admin", createAdminOrderSchema],
  ["vendor", createVendorOrderSchema],
] as const)("%s order — soft-mandatory delivery area", (_label, schema) => {
  it("leaves the schema alone when no card applies — today's flow, untouched", () => {
    const guarded = withAreaPricingRules(schema, NO_CARD);
    const parsed = guarded.parse(BASE);
    expect(parsed).toMatchObject({ branchId: BASE.branchId });
  });

  it("requires the area once a card applies to the branch", () => {
    const guarded = withAreaPricingRules(schema, CARD_ADMIN);
    const result = guarded.safeParse(BASE);
    expect(result.success).toBe(false);
    const issue = result.success
      ? undefined
      : result.error.issues.find((i) => i.path.join(".") === "customerArea");
    expect(issue?.message).toBe(AREA_REQUIRED_MESSAGE);
  });

  it("accepts the order once an area is chosen", () => {
    const guarded = withAreaPricingRules(schema, CARD_ADMIN);
    const parsed = guarded.parse({ ...BASE, customerArea: "Gulshan block 1" });
    expect(parsed).toMatchObject({ customerArea: "Gulshan block 1" });
  });

  it("treats a whitespace-only area as no area at all", () => {
    const guarded = withAreaPricingRules(schema, CARD_ADMIN);
    expect(guarded.safeParse({ ...BASE, customerArea: "   " }).success).toBe(false);
  });
});

describe.each([
  ["admin", createAdminOrderSchema],
  ["vendor", createVendorOrderSchema],
] as const)("%s order — admin-only delivery-charge override", (_label, schema) => {
  it("refuses a vendor-typed charge once a card applies", () => {
    const guarded = withAreaPricingRules(schema, CARD_VENDOR);
    const result = guarded.safeParse({
      ...BASE,
      customerArea: "Gulshan block 1",
      deliveryCharge: "250",
    });
    expect(result.success).toBe(false);
    const issue = result.success
      ? undefined
      : result.error.issues.find((i) => i.path.join(".") === "deliveryCharge");
    expect(issue?.message).toBe(CHARGE_ADMIN_ONLY_MESSAGE);
  });

  it("refuses a vendor-typed ZERO too — free delivery is the same override", () => {
    const guarded = withAreaPricingRules(schema, CARD_VENDOR);
    expect(
      guarded.safeParse({ ...BASE, customerArea: "Gulshan block 1", deliveryCharge: "0" }).success
    ).toBe(false);
  });

  it("lets a BLANK charge through for a vendor — blank means 'use the card'", () => {
    const guarded = withAreaPricingRules(schema, CARD_VENDOR);
    const parsed = guarded.parse({
      ...BASE,
      customerArea: "Gulshan block 1",
      deliveryCharge: "",
    });
    expect(parsed.deliveryCharge).toBeUndefined();
  });

  it("keeps the override available to an operator", () => {
    const guarded = withAreaPricingRules(schema, CARD_ADMIN);
    const parsed = guarded.parse({
      ...BASE,
      customerArea: "Gulshan block 1",
      deliveryCharge: "250",
    });
    expect(parsed.deliveryCharge).toBe(250);
  });

  it("keeps the override available to a vendor with NO card (nothing to override)", () => {
    const guarded = withAreaPricingRules(schema, NO_CARD);
    expect(guarded.parse({ ...BASE, deliveryCharge: "250" }).deliveryCharge).toBe(250);
  });
});

describe("stripDisallowedCharge", () => {
  it("drops a charge a vendor is not allowed to send", () => {
    const out = stripDisallowedCharge({ customerArea: "A", deliveryCharge: 250 }, CARD_VENDOR);
    expect("deliveryCharge" in out).toBe(false);
  });

  it("drops a stale 0 as well — it is the free-delivery override, not 'absent'", () => {
    const out = stripDisallowedCharge({ customerArea: "A", deliveryCharge: 0 }, CARD_VENDOR);
    expect("deliveryCharge" in out).toBe(false);
  });

  it("leaves an operator's charge alone", () => {
    const out = stripDisallowedCharge({ customerArea: "A", deliveryCharge: 250 }, CARD_ADMIN);
    expect(out.deliveryCharge).toBe(250);
  });

  it("leaves a charge alone when no card applies", () => {
    const out = stripDisallowedCharge({ deliveryCharge: 250 }, NO_CARD);
    expect(out.deliveryCharge).toBe(250);
  });

  it("does not mutate the values it was given", () => {
    const values = { customerArea: "A", deliveryCharge: 250 };
    stripDisallowedCharge(values, CARD_VENDOR);
    expect(values.deliveryCharge).toBe(250);
  });
});
