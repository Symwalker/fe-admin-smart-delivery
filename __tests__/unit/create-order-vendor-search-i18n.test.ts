// Create Order — the searchable vendor and branch pickers' copy exists in en / ur / ar
// (each locale's admin.ts has its own type, so a missing key only throws at
// runtime on that locale's screen).
const locales = {
  en: require("@/i18n/messages/en/admin").default,
  ur: require("@/i18n/messages/ur/admin").default,
  ar: require("@/i18n/messages/ar/admin").default,
};

describe("create order vendor search copy", () => {
  it.each(Object.entries(locales))("%s has the search placeholder and the empty state", (_l, m) => {
    expect(typeof m.createOrder.placeholders.vendorSearch).toBe("string");
    expect(typeof m.createOrder.vendorSearchEmpty).toBe("string");
    expect(typeof m.createOrder.placeholders.branchSearch).toBe("string");
    expect(typeof m.createOrder.branchSearchEmpty).toBe("string");
  });
  it("ur and ar are translated", () => {
    for (const l of ["ur", "ar"] as const) {
      expect(locales[l].createOrder.placeholders.vendorSearch).not.toBe(
        locales.en.createOrder.placeholders.vendorSearch
      );
      expect(locales[l].createOrder.vendorSearchEmpty).not.toBe(
        locales.en.createOrder.vendorSearchEmpty
      );
      expect(locales[l].createOrder.placeholders.branchSearch).not.toBe(
        locales.en.createOrder.placeholders.branchSearch
      );
      expect(locales[l].createOrder.branchSearchEmpty).not.toBe(
        locales.en.createOrder.branchSearchEmpty
      );
    }
  });
});

// A module, not a script: keeps `locales` file-scoped for tsc.
export {};
