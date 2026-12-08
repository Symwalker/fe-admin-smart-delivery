// Three-locale parity for admin.orderChats (+ the admin.nav.orderChats label).
//
// Same reason as auto-assign-i18n-parity.test.ts: each locale's admin.ts exports
// its own type with no cross-locale constraint, so a key missing from ur/ar
// compiles fine and only blows up as a next-intl error on an Urdu/Arabic
// dispatcher's Order Chats screen.

import enAdmin from "@/i18n/messages/en/admin";
import urAdmin from "@/i18n/messages/ur/admin";
import arAdmin from "@/i18n/messages/ar/admin";
import enVendor from "@/i18n/messages/en/vendor";
import urVendor from "@/i18n/messages/ur/vendor";
import arVendor from "@/i18n/messages/ar/vendor";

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

function placeholders(message: string): string[] {
  return [...message.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
}

const orderChatsOf = (messages: Messages) => flatten(messages.orderChats);

// The vendor portal renders the same inbox; its nav label lives in vendor.nav.
describe("vendor Order Chats labels exist in every locale", () => {
  it.each([
    ["en", enVendor],
    ["ur", urVendor],
    ["ar", arVendor],
  ] as [string, unknown][])(
    "%s has the nav label and the Orders-list Chat button",
    (_locale, messages) => {
      const m = messages as { nav: Record<string, unknown>; orders: Record<string, unknown> };
      expect(m.nav.orderChats).toEqual(expect.any(String));
      // The Orders-list "Chat" button — the vendor's way to start an order chat.
      expect(m.orders.chat).toEqual(expect.any(String));
    }
  );
});

describe("admin.orderChats exists in every locale", () => {
  it.each(LOCALES)("%s has the namespace and the nav label", (_locale, messages) => {
    expect(Object.keys(orderChatsOf(messages)).length).toBeGreaterThan(0);
    expect((messages.nav as Record<string, string>).orderChats).toEqual(expect.any(String));
  });

  it("has identical key sets across en / ur / ar", () => {
    const expected = Object.keys(orderChatsOf(LOCALES[0][1])).sort();
    for (const [locale, messages] of LOCALES.slice(1)) {
      const actual = Object.keys(orderChatsOf(messages)).sort();
      expect({ locale, keys: actual }).toEqual({ locale, keys: expected });
    }
  });

  it("interpolates the same placeholders in every locale", () => {
    const enFlat = orderChatsOf(LOCALES[0][1]);
    for (const [locale, messages] of LOCALES.slice(1)) {
      const flat = orderChatsOf(messages);
      for (const [key, enMessage] of Object.entries(enFlat)) {
        expect({ locale, key, tokens: placeholders(flat[key] ?? "") }).toEqual({
          locale,
          key,
          tokens: placeholders(enMessage),
        });
      }
    }
  });

  it("has a tab label and an empty state for every queue", () => {
    for (const [locale, messages] of LOCALES) {
      const flat = orderChatsOf(messages);
      for (const q of ["open", "closed"]) {
        expect({ locale, q, tab: typeof flat[`tabs.${q}`] }).toEqual({ locale, q, tab: "string" });
        expect({ locale, q, empty: typeof flat[`empty.${q}`] }).toEqual({
          locale,
          q,
          empty: "string",
        });
      }
    }
  });
});
