// Three-locale parity for the vendor announcements page + its sidebar link.
// Each locale's vendor.ts exports its own type, so a key missing in ur/ar
// compiles and only fails at runtime on an Urdu/Arabic vendor's screen.

import enVendor from "@/i18n/messages/en/vendor";
import urVendor from "@/i18n/messages/ur/vendor";
import arVendor from "@/i18n/messages/ar/vendor";

type Messages = Record<string, unknown>;

const LOCALES: [string, Messages][] = [
  ["en", enVendor as unknown as Messages],
  ["ur", urVendor as unknown as Messages],
  ["ar", arVendor as unknown as Messages],
];

/** Every key the page and sidebar call. Adding a t() call means adding it here. */
const REQUIRED_KEYS = [
  "title",
  "description",
  "unreadCount",
  "empty",
  "error",
  "new",
  "markRead",
  "category.promo",
  "category.news",
  "category.system",
];

function lookup(obj: unknown, path: string): unknown {
  return path
    .split(".")
    .reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], obj);
}

describe.each(LOCALES)("vendor announcements i18n (%s)", (_locale, messages) => {
  it("has the sidebar label", () => {
    expect(typeof lookup(messages, "nav.announcements")).toBe("string");
  });

  it.each(REQUIRED_KEYS)("has announcements.%s", (key) => {
    const value = lookup(messages, `announcements.${key}`);
    expect(typeof value).toBe("string");
    expect((value as string).trim()).not.toBe("");
  });

  it("keeps the {count} placeholder in unreadCount", () => {
    expect(lookup(messages, "announcements.unreadCount")).toContain("{count}");
  });
});
