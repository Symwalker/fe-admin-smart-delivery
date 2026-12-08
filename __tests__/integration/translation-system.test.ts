import { describe, it, expect, beforeEach, jest } from "@jest/globals";

// Test the translation message loading and fallback behavior
describe("Translation System Integration", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe("Message Loading", () => {
    it("should load English messages successfully", async () => {
      try {
        const messages = await import("@/i18n/messages/en/index");
        expect(messages.default).toBeDefined();
        expect(messages.default.auth).toBeDefined();
        expect(messages.default.common).toBeDefined();
      } catch (error) {
        throw new Error(`Failed to load English messages: ${error}`);
      }
    });

    it("should load Urdu messages successfully", async () => {
      try {
        const messages = await import("@/i18n/messages/ur/index");
        expect(messages.default).toBeDefined();
        expect(messages.default.auth).toBeDefined();
        expect(messages.default.common).toBeDefined();
      } catch (error) {
        throw new Error(`Failed to load Urdu messages: ${error}`);
      }
    });

    it("should have language switcher translations in both languages", async () => {
      const enMessages = await import("@/i18n/messages/en/index");
      const urMessages = await import("@/i18n/messages/ur/index");

      expect(enMessages.default.common.languageSwitcher).toBeDefined();
      expect(urMessages.default.common.languageSwitcher).toBeDefined();

      // NOT frozen strings. This asserted "Change Language" / "زبان تبدیل کریں"
      // and broke when the copy was legitimately revised ("Select language") —
      // a translation improvement failing an integration suite teaches people
      // to delete the suite. What matters is that the tooltip EXISTS in both
      // and is genuinely translated rather than English leaking through.
      const enTip = enMessages.default.common.languageSwitcher.tooltip;
      const urTip = urMessages.default.common.languageSwitcher.tooltip;
      expect(typeof enTip).toBe("string");
      expect(enTip.trim().length).toBeGreaterThan(0);
      expect(typeof urTip).toBe("string");
      expect(urTip.trim().length).toBeGreaterThan(0);
      expect(urTip).not.toBe(enTip);
    });
  });

  describe("Translation Completeness", () => {
    it("should have matching auth sections in both languages", async () => {
      const enMessages = await import("@/i18n/messages/en/index");
      const urMessages = await import("@/i18n/messages/ur/index");

      const enAuthKeys = Object.keys(enMessages.default.auth);
      const urAuthKeys = Object.keys(urMessages.default.auth);

      expect(enAuthKeys.sort()).toEqual(urAuthKeys.sort());
    });

    it("should have matching login translations", async () => {
      const enMessages = await import("@/i18n/messages/en/index");
      const urMessages = await import("@/i18n/messages/ur/index");

      const enLoginKeys = Object.keys(enMessages.default.auth.login);
      const urLoginKeys = Object.keys(urMessages.default.auth.login);

      expect(enLoginKeys.sort()).toEqual(urLoginKeys.sort());

      // Check specific translations
      expect(enMessages.default.auth.login.title).toBe("Welcome back");
      expect(urMessages.default.auth.login.title).toBe("خوش آمدید");
    });

    it("should have matching common translations", async () => {
      const enMessages = await import("@/i18n/messages/en/index");
      const urMessages = await import("@/i18n/messages/ur/index");

      const enCommonKeys = Object.keys(enMessages.default.common);
      const urCommonKeys = Object.keys(urMessages.default.common);

      // THE REAL SHAPE. `common` was reorganised into namespaces — the flat
      // `loading` / `success` / `error` keys this used to demand now live
      // under `status`, so the test was asserting a structure that no longer
      // existed anywhere. Assert the namespaces, and that both locales carry
      // the same set.
      const requiredKeys = ["languageSwitcher", "actions", "status", "phrases"];

      requiredKeys.forEach((key) => {
        expect(enCommonKeys).toContain(key);
        expect(urCommonKeys).toContain(key);
      });

      // …and the two locales agree on the whole set, which is the drift this
      // test is actually for. A namespace added to en and not ur renders as a
      // raw key path for every Urdu user.
      expect([...urCommonKeys].sort()).toEqual([...enCommonKeys].sort());
    });
  });

  describe("RTL Support", () => {
    it("should identify Urdu as RTL language", () => {
      const locales = [
        { code: "en", dir: "ltr" },
        { code: "ur", dir: "rtl" },
      ];

      const urduLocale = locales.find((l) => l.code === "ur");
      expect(urduLocale?.dir).toBe("rtl");
    });

    it("should identify English as LTR language", () => {
      const locales = [
        { code: "en", dir: "ltr" },
        { code: "ur", dir: "rtl" },
      ];

      const englishLocale = locales.find((l) => l.code === "en");
      expect(englishLocale?.dir).toBe("ltr");
    });
  });

  describe("Locale Configuration", () => {
    it("should have correct routing configuration", async () => {
      const { routing } = await import("@/i18n/routing");

      // ar was added after this was written. Asserted as a SET so the order of
      // the tuple is not load-bearing.
      expect([...routing.locales].sort()).toEqual(["ar", "en", "ur"]);
      expect(routing.defaultLocale).toBe("en");
      expect(routing.pathnames).toBeDefined();
    });

    it("should have all required pathnames configured", async () => {
      const { routing } = await import("@/i18n/routing");

      const requiredPaths = [
        "/",
        "/dashboard",
        "/auth/login",
        "/auth/signup",
        "/auth/forgot",
        "/auth/otp",
        "/auth/reset",
      ];

      requiredPaths.forEach((path) => {
        expect(routing.pathnames).toHaveProperty(path);
      });
    });
  });

  describe("Request Configuration", () => {
    it("should export default request configuration", async () => {
      try {
        const requestConfig = await import("@/i18n/request");
        expect(requestConfig.default).toBeDefined();
        expect(typeof requestConfig.default).toBe("function");
      } catch (error) {
        throw new Error(`Failed to load request configuration: ${error}`);
      }
    });
  });

  describe("Navigation Configuration", () => {
    it("should export all required navigation functions", async () => {
      try {
        const navigation = await import("@/i18n/navigation");

        expect(navigation.Link).toBeDefined();
        expect(navigation.redirect).toBeDefined();
        expect(navigation.usePathname).toBeDefined();
        expect(navigation.useRouter).toBeDefined();
        expect(navigation.getPathname).toBeDefined();
        expect(navigation.routing).toBeDefined();
      } catch (error) {
        throw new Error(`Failed to load navigation configuration: ${error}`);
      }
    });
  });

  describe("Error Handling", () => {
    it("should handle missing translation gracefully", () => {
      const mockT = (key: string) => key; // Fallback behavior

      const result = mockT("nonexistent.translation.key");
      expect(result).toBe("nonexistent.translation.key");
    });

    it("should validate locale before using", () => {
      const validLocales = ["en", "ur", "ar"];
      const testLocale = "invalid";

      const isValid = validLocales.includes(testLocale);
      expect(isValid).toBe(false);

      const safeLocale = isValid ? testLocale : "en";
      expect(safeLocale).toBe("en");
    });
  });
});
