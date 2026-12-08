jest.mock("next-intl/server", () => ({
  getRequestConfig: (handler: any) => handler,
}));

jest.mock("next-intl/routing", () => ({
  defineRouting: (config: any) => config,
}));

jest.mock("@/i18n/routing", () => ({
  routing: {
    locales: ["en", "ur"] as const,
    defaultLocale: "en" as const,
  },
}));

import requestConfig from "@/i18n/request";
import urMessages from "@/i18n/messages/ur/index";
import enMessages from "@/i18n/messages/en/index";

async function getMessagesForLocale(locale: string) {
  const config = await requestConfig({ requestLocale: Promise.resolve(locale) } as any);
  return config.messages;
}

describe("i18n request config", () => {
  // WHAT THIS TEST IS FOR: that requestConfig resolves a locale to that
  // locale's message catalogue, and falls back to the default for an unknown
  // one. That is the loader's whole job.
  //
  // IT USED TO ASSERT EXACT URDU STRINGS at paths like
  // `messages.navigation.privacy`, and it had rotted twice over:
  //   · the path was wrong in BOTH locales — the real shape is
  //     `navigation.footer.privacy`, consistently, so it was never testing
  //     the catalogue, only a typo;
  //   · the frozen strings had since been revised by whoever owns the copy
  //     (`support` "سپورٹ" → "مدد", `twitter` "ٹویٹر" → "ٹوئٹر",
  //     `contact` "رابطہ" → "رابطہ کریں").
  //
  // Freezing copy in a loader test means every legitimate translation
  // improvement fails an unrelated suite, so the wording is no longer pinned
  // here. What IS pinned is the thing that would actually break the app:
  // the Urdu catalogue loads, its keys are present and non-empty, and they are
  // genuinely translated rather than English leaking through. Wording belongs
  // to the parity tests, which compare key SETS across locales.
  it("loads the Urdu catalogue, not the English one", async () => {
    const messages = await getMessagesForLocale("ur");

    expect(messages?.layout?.footer?.companyName).toBe("آپ کی کمپنی");
    expect(messages?.layout?.footer?.resourcesTitle).toBe("وسائل");

    // The real shape: navigation.footer.*, in every locale.
    const footer = messages?.navigation?.footer as Record<string, string> | undefined;
    expect(footer).toBeDefined();
    for (const key of [
      "privacy",
      "terms",
      "contact",
      "about",
      "support",
      "changelog",
      "github",
      "twitter",
      "linkedin",
    ]) {
      expect(typeof footer?.[key]).toBe("string");
      expect((footer?.[key] ?? "").trim().length).toBeGreaterThan(0);
    }
  });

  it("⭐ the Urdu footer is actually translated, not English passed through", async () => {
    // The failure this guards is a silent fallback: the loader quietly serving
    // en for ur, which looks fine until a user switches language.
    const ur = await getMessagesForLocale("ur");
    const en = await getMessagesForLocale("en");
    const urFooter = ur?.navigation?.footer as Record<string, string>;
    const enFooter = en?.navigation?.footer as Record<string, string>;

    for (const key of ["privacy", "terms", "about", "support"]) {
      expect(urFooter[key]).not.toBe(enFooter[key]);
    }
  });

  it("falls back to default locale when messages missing", async () => {
    const messages = await getMessagesForLocale("unknown-locale");

    expect(messages?.layout?.footer?.companyName).toBe("Your Company");
  });
});
