// Three-locale parity for admin.apiKeys (Developer Settings + vendor webhooks).
//
// Modelled on auto-assign-i18n-parity.test.ts, and for the same reason: each
// locale's admin.ts exports its own type, so a key added to en and forgotten in
// ur compiles fine and throws at runtime on an Urdu screen. Until this change
// the ENTIRE apiKeys block — and the sidebar label — existed only in en.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import enAdmin from "@/i18n/messages/en/admin";
import urAdmin from "@/i18n/messages/ur/admin";
import arAdmin from "@/i18n/messages/ar/admin";
import {
  DELIVERY_STATUSES,
  WEBHOOK_EVENT_TYPES,
  WEBHOOK_STATES,
} from "@/validations/api-key-webhook";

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

const placeholders = (m: string) => [...m.matchAll(/\{(\w+)\}/g)].map((x) => x[1]).sort();
const apiKeysOf = (m: Messages) => flatten(m.apiKeys);

describe("admin.apiKeys exists in every locale", () => {
  it.each(LOCALES)("%s has the namespace and the sidebar label", (_locale, messages) => {
    expect(Object.keys(apiKeysOf(messages)).length).toBeGreaterThan(0);
    expect((messages.nav as Record<string, string>).apiKeys).toEqual(expect.any(String));
  });

  it("⭐ has identical key sets across en / ur / ar", () => {
    const expected = Object.keys(apiKeysOf(LOCALES[0][1])).sort();
    for (const [locale, messages] of LOCALES.slice(1)) {
      expect({ locale, keys: Object.keys(apiKeysOf(messages)).sort() }).toEqual({
        locale,
        keys: expected,
      });
    }
  });

  it("interpolates the same placeholders in every locale", () => {
    const enFlat = apiKeysOf(LOCALES[0][1]);
    for (const [locale, messages] of LOCALES.slice(1)) {
      const flat = apiKeysOf(messages);
      for (const [key, enMessage] of Object.entries(enFlat)) {
        expect({ locale, key, tokens: placeholders(flat[key] ?? "") }).toEqual({
          locale,
          key,
          tokens: placeholders(enMessage),
        });
      }
    }
  });
});

describe("the UI can label every contract value it renders", () => {
  it.each(LOCALES)("%s has a label for every webhook state and delivery status", (_l, messages) => {
    const flat = apiKeysOf(messages);
    for (const s of WEBHOOK_STATES) expect(flat[`webhook.state.${s}`]).toEqual(expect.any(String));
    for (const s of DELIVERY_STATUSES) {
      expect(flat[`webhook.log.status.${s}`]).toEqual(expect.any(String));
      expect(
        flat[`webhook.log.summary.${s === "pending" || s === "sending" ? s : `${s}24h`}`]
      ).toEqual(expect.any(String));
    }
  });

  it("⭐ never translates an event identifier — they are the wire contract", () => {
    for (const [, messages] of LOCALES) {
      const values = Object.values(apiKeysOf(messages));
      for (const type of WEBHOOK_EVENT_TYPES) {
        expect(values).not.toContain(type);
      }
    }
  });
});

describe("the page's former hard-coded strings are keys now", () => {
  it.each(LOCALES)("%s", (_l, messages) => {
    const flat = apiKeysOf(messages);
    for (const k of ["columns.action", "loading", "envLive", "envTest", "activate", "deactivate"]) {
      expect(flat[k]).toEqual(expect.any(String));
    }
  });
});

describe("every literal key the api-keys screens call resolves", () => {
  // The bug this catches: `tKeys("common.previous")` with
  // tKeys = useTranslations("admin.apiKeys") resolves to admin.apiKeys.common.previous,
  // which does not exist, and next-intl only says so at RUNTIME on the screen.
  // Template keys (t(`status.${s}`)) are covered by the enum loops above.
  const ROOT = join(__dirname, "..", "..");
  const FILES = [
    "app/[locale]/admin/api-keys/page.tsx",
    "app/[locale]/admin/api-keys/components/webhook-settings-sheet.tsx",
    "app/[locale]/admin/api-keys/components/webhook-deliveries-sheet.tsx",
    "app/[locale]/admin/api-keys/components/webhook-health-summary.tsx",
  ];
  const en = flatten(LOCALES[0][1]);

  it.each(FILES)("%s", (file) => {
    const src = readFileSync(join(ROOT, file), "utf8");
    const ns: Record<string, string> = {};
    for (const m of src.matchAll(/const (t\w*) = useTranslations\("admin\.([\w.]+)"\)/g)) {
      ns[m[1]] = m[2];
    }
    expect(Object.keys(ns).length).toBeGreaterThan(0);
    const missing: string[] = [];
    for (const m of src.matchAll(/\b(t\w*)\(\s*["']([\w.]+)["']/g)) {
      const base = ns[m[1]];
      if (base === undefined) continue;
      if (!en[`${base}.${m[2]}`]) missing.push(`${m[1]}("${m[2]}") → admin.${base}.${m[2]}`);
    }
    expect(missing).toEqual([]);
  });
});
