import { makeEditRiderSchema } from "@/validations/adminValidation";
import { toPkMobile } from "@/validations/field-contracts";

/**
 * Item 5, cause 2 — "Save does nothing on the rider edit form".
 *
 * Two independent defects combined into one invisible failure:
 *   1. the page prefilled `rider.phone` RAW against a schema requiring 03XXXXXXXXX;
 *   2. handleSubmit had no onInvalid, so the resulting failure produced no
 *      request, no toast and no field highlight.
 *
 * Fixing either alone leaves the bug alive, so this pins the half that is
 * testable without a DOM: a legacy value must survive the prefill.
 */
describe("rider edit — legacy phone prefill", () => {
  const base = {
    fullName: "Legacy Rider",
    password: "",
    cnic: "",
    vehicleType: "",
    licensePlate: "",
    address: "",
    // Zones are compulsory on edit (riderZoneIdsSchema).
    zoneIds: ["11111111-1111-4111-8111-111111111111"],
  };

  it("rejects a raw +92 value — this is what silently blocked Save", () => {
    const schema = makeEditRiderSchema(null);
    const result = schema.safeParse({ ...base, phone: "+923001234567" });
    expect(result.success).toBe(false);
  });

  it("accepts the same rider once the prefill normalises it", () => {
    const schema = makeEditRiderSchema(null);
    const result = schema.safeParse({ ...base, phone: toPkMobile("+923001234567") });
    expect(result.success).toBe(true);
  });

  it("normalises every legacy shape found in foodgo_db to 03XXXXXXXXX", () => {
    expect(toPkMobile("+923001234567")).toBe("03001234567");
    expect(toPkMobile("00923001234567")).toBe("03001234567");
    expect(toPkMobile("923001234567")).toBe("03001234567");
    expect(toPkMobile("0300-123 4567")).toBe("03001234567");
    expect(toPkMobile("03001234567")).toBe("03001234567");
  });

  it("still blocks a genuinely invalid number rather than passing it through", () => {
    const schema = makeEditRiderSchema(null);
    expect(schema.safeParse({ ...base, phone: toPkMobile("0211234567") }).success).toBe(false);
  });
});
