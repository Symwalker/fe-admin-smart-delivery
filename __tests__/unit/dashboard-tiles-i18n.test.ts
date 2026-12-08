// Dashboard tiles: every caption exists in en / ur / ar, and ur / ar are
// translated. The captions replaced hard-coded English placeholder "deltas".
const locales = {
  en: require("@/i18n/messages/en/admin").default,
  ur: require("@/i18n/messages/ur/admin").default,
  ar: require("@/i18n/messages/ar/admin").default,
};

const STAT_KEYS = ["totalRiders", "activeRiders", "codPendings", "pickedOrder"];
const PILL_KEYS = ["unassigned", "onTheWay", "arrived", "onDelivery"];

describe("dashboard tile captions", () => {
  it.each(Object.entries(locales))("%s has a caption for every tile", (_l, m) => {
    for (const k of STAT_KEYS) expect(typeof m.stats.captions[k]).toBe("string");
    for (const k of PILL_KEYS) expect(typeof m.pills.captions[k]).toBe("string");
  });

  it("ur and ar are translated, not English copies", () => {
    for (const l of ["ur", "ar"] as const) {
      for (const k of STAT_KEYS)
        expect(locales[l].stats.captions[k]).not.toBe(locales.en.stats.captions[k]);
      for (const k of PILL_KEYS)
        expect(locales[l].pills.captions[k]).not.toBe(locales.en.pills.captions[k]);
    }
  });
});

// A module, not a script: keeps `locales` file-scoped for tsc.
export {};
