// Three-locale parity for the auto-assign namespace.
//
// WHY THIS FILE EXISTS: nothing else catches a partial i18n change on `admin`.
// __tests__/integration/translation-system.test.ts only compares the AUTH
// sections, and each locale's admin.ts exports its OWN `AdminMessages` type
// (`export type AdminMessages = typeof admin` in en, ur AND ar) with no
// cross-locale constraint — index.ts just spreads them. So a key added to en and
// forgotten in ur surfaces at RUNTIME, as a next-intl error on an Urdu
// dispatcher's screen, and never in CI. This test is that missing constraint,
// modelled on order-status-vocabulary.test.ts which does assert across locales.
//
// It also pins the REMOVAL half of the same PR: the per-order auto-assign button
// is gone, so its four toast strings and the action label must be gone from all
// three locales — a stale key in one locale is how dead copy quietly survives.

import enAdmin from "@/i18n/messages/en/admin";
import urAdmin from "@/i18n/messages/ur/admin";
import arAdmin from "@/i18n/messages/ar/admin";

type Messages = Record<string, unknown>;

const LOCALES: [string, Messages][] = [
  ["en", enAdmin as unknown as Messages],
  ["ur", urAdmin as unknown as Messages],
  ["ar", arAdmin as unknown as Messages],
];

/** Flattened "a.b.c" → string map, so nested namespaces are compared too. */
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

function autoAssignOf(messages: Messages): Record<string, string> {
  return flatten(messages.autoAssign);
}

describe("admin.autoAssign exists in every locale", () => {
  it.each(LOCALES)("%s has the namespace", (_locale, messages) => {
    expect(messages.autoAssign).toBeDefined();
    expect(Object.keys(autoAssignOf(messages)).length).toBeGreaterThan(0);
  });

  it("has identical key sets across en / ur / ar", () => {
    const [, en] = LOCALES[0];
    const expected = Object.keys(autoAssignOf(en)).sort();

    for (const [locale, messages] of LOCALES.slice(1)) {
      const actual = Object.keys(autoAssignOf(messages)).sort();
      // Named so a failure says WHICH locale and WHICH key drifted.
      expect({ locale, keys: actual }).toEqual({ locale, keys: expected });
    }
  });

  it("interpolates the same placeholders in every locale", () => {
    const [, en] = LOCALES[0];
    const enFlat = autoAssignOf(en);

    for (const [locale, messages] of LOCALES.slice(1)) {
      const flat = autoAssignOf(messages);
      for (const [key, enMessage] of Object.entries(enFlat)) {
        expect({ locale, key, tokens: placeholders(flat[key] ?? "") }).toEqual({
          locale,
          key,
          tokens: placeholders(enMessage),
        });
      }
    }
  });

  it("never hardcodes the wait window — the numbers come from the server", () => {
    for (const [locale, messages] of LOCALES) {
      const flat = autoAssignOf(messages);
      for (const key of ["waitHelp", "statusNoRider", "switchOnConfirmBatch", "reassignWarning"]) {
        expect({ locale, key, tokens: placeholders(flat[key]) }).not.toEqual({
          locale,
          key,
          tokens: [],
        });
      }
    }
  });
});

describe("the per-order auto-assign copy is gone everywhere", () => {
  const REMOVED = [
    "orderDetail.autoAssigning",
    "orderDetail.autoAssignSuccess",
    "orderDetail.autoAssignSuccessNamed",
    "orderDetail.autoAssignError",
    "orderDetail.actions.autoAssign",
  ];

  it.each(LOCALES)("%s carries no stale keys", (_locale, messages) => {
    const flat = flatten(messages);
    for (const key of REMOVED) {
      expect(flat[key]).toBeUndefined();
    }
  });
});

describe("strict-zone dispatch copy (2026-10-26)", () => {
  // The zone-mode Select is gone: dispatch is same-zone only and not a setting.
  const REMOVED = ["zoneModeLabel", "zoneModeSoft", "zoneModeHard", "zoneModeSaved"];
  // The fixed rules line and the "left for you" blocker line replace it.
  const ADDED: [string, string[]][] = [
    ["rules", ["cap"]],
    ["leftForYou", []],
    ["leftNeedsArea", ["count"]],
    ["leftNeedsPrice", ["count"]],
    ["leftNoZone", ["count"]],
  ];

  it.each(LOCALES)("%s has every new key, non-empty, with its placeholders", (locale, messages) => {
    const flat = autoAssignOf(messages);
    for (const [key, tokens] of ADDED) {
      expect({
        locale,
        key,
        present: typeof flat[key] === "string" && flat[key].trim().length > 0,
      }).toEqual({ locale, key, present: true });
      expect({ locale, key, tokens: placeholders(flat[key] ?? "") }).toEqual({
        locale,
        key,
        tokens,
      });
    }
  });

  it.each(LOCALES)("%s carries none of the retired zone-mode keys", (locale, messages) => {
    const flat = autoAssignOf(messages);
    for (const key of REMOVED) {
      expect({ locale, key, value: flat[key] }).toEqual({ locale, key, value: undefined });
    }
  });

  it.each(LOCALES)(
    "%s no longer promises the 'nearest' rider in the dispatch copy",
    (locale, messages) => {
      // en "nearest", ur "قریب ترین", ar "أقرب" — the engine picks by zone + load now.
      const flat = autoAssignOf(messages);
      for (const key of ["runNowBody", "waitHelp", "statusNoRider", "rules"]) {
        expect({ locale, key, stale: /nearest|قریب ترین|أقرب/i.test(flat[key] ?? "") }).toEqual({
          locale,
          key,
          stale: false,
        });
      }
    }
  );
});
