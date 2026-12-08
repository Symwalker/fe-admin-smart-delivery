// Three-locale parity for the delivery-area namespace.
//
// WHY THIS FILE EXISTS: each locale's admin.ts exports its OWN `AdminMessages`
// type with no cross-locale constraint, so a key added to en and forgotten in ur
// compiles cleanly and surfaces at RUNTIME as a next-intl error on an Urdu
// dispatcher's screen. Modelled on auto-assign-i18n-parity.test.ts.
//
// This namespace is worth pinning specifically: it is the ONLY route by which a
// partner order that arrived with no map pin can be priced and dispatched. A
// missing key here is not a cosmetic gap — it is a dispatcher who cannot get the
// order moving at all.

import enAdmin from "@/i18n/messages/en/admin";
import urAdmin from "@/i18n/messages/ur/admin";
import arAdmin from "@/i18n/messages/ar/admin";

type Messages = Record<string, unknown>;

const LOCALES: [string, Messages][] = [
  ["en", enAdmin as unknown as Messages],
  ["ur", urAdmin as unknown as Messages],
  ["ar", arAdmin as unknown as Messages],
];

function flatten(obj: unknown, prefix = ""): Record<string, string> {
  const out: Record<string, string> = {};
  if (obj == null || typeof obj !== "object") return out;
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    const path = prefix ? `${prefix}.${k}` : k;
    if (typeof v === "string") out[path] = v;
    else if (typeof v === "object" && v !== null) Object.assign(out, flatten(v, path));
  }
  return out;
}

/** The {placeholders} a message interpolates — order-independent. */
function placeholders(message: string): string[] {
  return [...message.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
}

function deliveryAreaOf(messages: Messages): Record<string, string> {
  const orderDetail = (messages.orderDetail ?? {}) as Record<string, unknown>;
  return flatten(orderDetail.deliveryArea ?? {});
}

/** Every key the components actually call. Adding a t() call means adding it here. */
const REQUIRED_KEYS = [
  "title",
  "description",
  "customerAddress",
  "selectLabel",
  "placeholder",
  "tierVendor",
  "apply",
  "applying",
  "applied",
  "error",
  "noRates",
  "quotedDiffers",
  "blocksAssign",
] as const;

describe("admin.orderDetail.deliveryArea — three-locale parity", () => {
  it.each(LOCALES)("%s declares every key the picker renders", (_locale, messages) => {
    const keys = Object.keys(deliveryAreaOf(messages));
    expect(keys).toEqual(expect.arrayContaining([...REQUIRED_KEYS]));
  });

  it("all three locales carry the SAME key set — no locale drifts", () => {
    const [en, ur, ar] = LOCALES.map(([, m]) => Object.keys(deliveryAreaOf(m)).sort());
    expect(ur).toEqual(en);
    expect(ar).toEqual(en);
  });

  it("⭐ interpolated messages use the same placeholders in every locale", () => {
    // A translator dropping {amount} does not fail to render — it renders a
    // price-less confirmation, which reads as if nothing was charged.
    const en = deliveryAreaOf(LOCALES[0][1]);
    for (const [locale, messages] of LOCALES.slice(1)) {
      const other = deliveryAreaOf(messages);
      for (const key of Object.keys(en)) {
        expect({ locale, key, placeholders: placeholders(other[key] ?? "") }).toEqual({
          locale,
          key,
          placeholders: placeholders(en[key]),
        });
      }
    }
  });

  it("no message is left as the English string in ur/ar", () => {
    // A copy-paste that never got translated is invisible until a user complains.
    const en = deliveryAreaOf(LOCALES[0][1]);
    for (const [locale, messages] of LOCALES.slice(1)) {
      const other = deliveryAreaOf(messages);
      // `tierVendor` and short labels can legitimately coincide; the long-form
      // prose cannot.
      for (const key of ["title", "description", "apply", "error", "noRates", "blocksAssign"]) {
        expect(`${locale}.${key}:${other[key]}`).not.toBe(`${locale}.${key}:${en[key]}`);
      }
    }
  });
});

describe("admin.orders.badge.areaRequired — the board's blocker chip", () => {
  it.each(LOCALES)("%s declares it", (_locale, messages) => {
    const orders = (messages.orders ?? {}) as Record<string, unknown>;
    const badge = (orders.badge ?? {}) as Record<string, unknown>;
    expect(typeof badge.areaRequired).toBe("string");
    expect((badge.areaRequired as string).length).toBeGreaterThan(0);
  });
});

// The sibling namespace: the "fee was a fallback" note on the order detail
// page. Same reasoning — a missing key is a dispatcher who cannot read WHY a
// row is red.
describe("admin.orderDetail.priceSource — three-locale parity", () => {
  const PRICE_SOURCE_KEYS = [
    "title",
    "vendorCard",
    "areaBasePrice",
    "areaUnknown",
    "hint",
  ] as const;
  const priceSourceOf = (messages: Messages) =>
    flatten(((messages.orderDetail ?? {}) as Record<string, unknown>).priceSource ?? {});

  it.each(LOCALES)("%s declares every key the note renders", (_locale, messages) => {
    expect(Object.keys(priceSourceOf(messages))).toEqual(
      expect.arrayContaining([...PRICE_SOURCE_KEYS])
    );
  });

  it("all three locales carry the SAME key set", () => {
    const [en, ur, ar] = LOCALES.map(([, m]) => Object.keys(priceSourceOf(m)).sort());
    expect(ur).toEqual(en);
    expect(ar).toEqual(en);
  });

  it("⭐ {area} is interpolated in every locale", () => {
    for (const [, messages] of LOCALES) {
      const m = priceSourceOf(messages);
      expect(placeholders(m.vendorCard)).toEqual(["area"]);
      expect(placeholders(m.areaBasePrice)).toEqual(["area"]);
    }
  });
});
