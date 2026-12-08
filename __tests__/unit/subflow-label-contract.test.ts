import enShared from "@/i18n/messages/en/shared";
import urShared from "@/i18n/messages/ur/shared";
import arShared from "@/i18n/messages/ar/shared";
import { PAYMENT_SUBFLOWS } from "@/lib/orders/order-display";
import { vendorDetailsSchema } from "@/validations/adminValidation";

/**
 * COD sub-flow label contract (Axis B).
 *
 * The wire value is the bare letter (`vendors.default_subflow` /
 * `orders.payment_subflow` store `A | B | C`), but the letter is jargon no
 * operator can act on, so every user-facing surface translates it through
 * useSubflowLabels() / <PaymentSubflowBadge> (components/shared/order-badges.tsx),
 * which reads the `shared.subflow` i18n namespace. That helper falls back to the
 * raw letter whenever a catalog entry is missing — silently re-introducing the
 * exact jargon this vocabulary exists to kill — so this test pins:
 *
 *   1. the wire tuple itself (A/B/C, mirrored by the Zod enum in
 *      validations/adminValidation.ts and the backend letter columns);
 *   2. every locale (en / ur / ar) carries a non-empty label AND description
 *      for every letter — no letter can fall through to the raw-value fallback
 *      in any language;
 *   3. each label keeps the Latin wire letter visible, so ops can still
 *      cross-reference the human label against backend data;
 *   4. no locale invents a letter the wire contract doesn't have.
 *
 * Meanings are authoritative from understanding.md §4.3 / §6.2 Axis B (PRD §9.2):
 * A = Pay After Delivery, B = Pick & Pay (rider pays vendor upfront at pickup),
 * C = Day-End Settlement (collect all day, settle each vendor once at shift end).
 */

type SubflowCatalog = Record<string, { label?: unknown; description?: unknown }>;

const LOCALES: [string, SubflowCatalog][] = [
  ["en", enShared.subflow as SubflowCatalog],
  ["ur", urShared.subflow as SubflowCatalog],
  ["ar", arShared.subflow as SubflowCatalog],
];

// A vendorDetailsSchema-valid payload; only `defaultSubflow` is varied per-case.
// Phone is the canonical LOCAL form (03XXXXXXXXX) pkMobile() accepts.
const validVendorBase = {
  name: "Acme Foods",
  ownerName: "Jane Doe",
  phone: "03001234567",
  email: "vendor@example.com",
  address: "123 Market Street",
};

describe("COD sub-flow label contract (shared.subflow ↔ PAYMENT_SUBFLOWS ↔ Zod enum)", () => {
  it("the wire tuple is exactly A / B / C", () => {
    expect([...PAYMENT_SUBFLOWS]).toEqual(["A", "B", "C"]);
  });

  describe.each(LOCALES)("%s catalog", (_locale, catalog) => {
    it.each([...PAYMENT_SUBFLOWS])(
      "carries a non-empty label and description for sub-flow %s",
      (letter) => {
        const entry = catalog[letter];
        expect(entry).toBeDefined();
        expect(typeof entry.label).toBe("string");
        expect((entry.label as string).trim().length).toBeGreaterThan(0);
        expect(typeof entry.description).toBe("string");
        expect((entry.description as string).trim().length).toBeGreaterThan(0);
      }
    );

    it.each([...PAYMENT_SUBFLOWS])(
      "keeps the Latin wire letter %s visible in the label (ops cross-reference)",
      (letter) => {
        expect(catalog[letter].label as string).toContain(letter);
      }
    );

    it("defines no letters outside the wire contract", () => {
      for (const key of Object.keys(catalog)) {
        expect(PAYMENT_SUBFLOWS).toContain(key);
      }
    });
  });

  it("the Zod enum accepts every canonical sub-flow (vendor form ⊆ wire contract)", () => {
    for (const letter of PAYMENT_SUBFLOWS) {
      const result = vendorDetailsSchema.safeParse({
        ...validVendorBase,
        defaultSubflow: letter,
      });
      expect(result.success).toBe(true);
    }
  });

  it("the Zod enum rejects an off-list letter", () => {
    const result = vendorDetailsSchema.safeParse({ ...validVendorBase, defaultSubflow: "D" });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((issue) => issue.path[0] === "defaultSubflow")).toBe(true);
    }
  });
});
