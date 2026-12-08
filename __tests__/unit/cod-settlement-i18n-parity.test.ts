// Three-locale parity for the COD settlement claim + rider wallet lock copy.
//
// WHY: each locale's admin.ts / vendor.ts exports its OWN type with no
// cross-locale constraint, so a key added to `en` and forgotten in `ur` or `ar`
// compiles cleanly and surfaces at RUNTIME as a next-intl error on an Urdu or
// Arabic screen — here, on the panel an approver uses to move money.
//
// It caught real pre-existing drift when written: `vendor.conflicts` existed
// ONLY in en, so the vendor Disputes list and detail threw on every ur/ar
// screen. Both locales now carry the namespace and this suite keeps it so.
//
// Beyond key/placeholder parity it pins that every refusal code the contract
// can return has a localized message, so a 409 never falls back to raw English.

import enAdmin from "@/i18n/messages/en/admin";
import urAdmin from "@/i18n/messages/ur/admin";
import arAdmin from "@/i18n/messages/ar/admin";
import enVendor from "@/i18n/messages/en/vendor";
import urVendor from "@/i18n/messages/ur/vendor";
import arVendor from "@/i18n/messages/ar/vendor";

type Messages = Record<string, unknown>;

const ADMIN: [string, Messages][] = [
  ["en", enAdmin as unknown as Messages],
  ["ur", urAdmin as unknown as Messages],
  ["ar", arAdmin as unknown as Messages],
];
const VENDOR: [string, Messages][] = [
  ["en", enVendor as unknown as Messages],
  ["ur", urVendor as unknown as Messages],
  ["ar", arVendor as unknown as Messages],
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

function at(messages: Messages, path: string): unknown {
  return path.split(".").reduce<unknown>((o, k) => (o as Messages | undefined)?.[k], messages);
}

function expectParity(locales: [string, Messages][], path: string) {
  const enFlat = flatten(at(locales[0][1], path));
  expect(Object.keys(enFlat).length).toBeGreaterThan(0);
  for (const [locale, messages] of locales.slice(1)) {
    const flat = flatten(at(messages, path));
    expect({ locale, path, keys: Object.keys(flat).sort() }).toEqual({
      locale,
      path,
      keys: Object.keys(enFlat).sort(),
    });
    for (const [key, enMessage] of Object.entries(enFlat)) {
      expect({ locale, key, tokens: placeholders(flat[key] ?? "") }).toEqual({
        locale,
        key,
        tokens: placeholders(enMessage),
      });
    }
  }
}

describe.each(["conflicts", "riders", "riderDetail.badges", "orderDetail"])(
  "admin.%s parity across en / ur / ar",
  (path) => {
    it("has identical keys and placeholders", () => expectParity(ADMIN, path));
  }
);

describe.each(["codClaim", "conflicts", "wallet.events"])(
  "vendor.%s parity across en / ur / ar",
  (path) => {
    it("has identical keys and placeholders", () => expectParity(VENDOR, path));
  }
);

describe("every surface of the feature has its copy in every locale", () => {
  it.each(ADMIN)("admin %s", (_locale, m) => {
    for (const key of [
      "conflicts.category.cod_settlement",
      "conflicts.cod.approve",
      "conflicts.cod.confirmTitle",
      "conflicts.cod.confirmBody",
      "conflicts.cod.reject",
      "conflicts.cod.riderWallet",
      "conflicts.cod.willLock",
      "conflicts.cod.inProgress",
      "conflicts.cod.outcome.pending",
      "conflicts.cod.outcome.cleared",
      "conflicts.cod.outcome.rejected",
      "riders.walletLocked",
      "riderDetail.badges.walletLocked",
      "orderDetail.walletLockedHidden",
      "orderDetail.riderWalletNegative",
    ]) {
      const v = at(m, key);
      expect({ key, ok: typeof v === "string" && v.length > 0 }).toEqual({ key, ok: true });
    }
  });

  it.each(VENDOR)("vendor %s", (_locale, m) => {
    for (const key of [
      "conflicts.category.cod_settlement",
      "codClaim.cta",
      "codClaim.summary",
      "codClaim.badge",
      "codClaim.outcome.pending",
      "codClaim.outcome.cleared",
      "codClaim.outcome.rejected",
      "wallet.events.cod_settled_rider_wallet",
    ]) {
      const v = at(m, key);
      expect({ key, ok: typeof v === "string" && v.length > 0 }).toEqual({ key, ok: true });
    }
  });
});

describe("every refusal code in the contract has a localized message", () => {
  // POST /:id/approve-cod-settlement and PATCH /:id/status (claim rules).
  const ADMIN_CODES = [
    "cod_settlement_amount_changed",
    "cod_settlement_already_cleared",
    "cod_settlement_nothing_pending",
    "settlement_in_flight",
    "cod_settlement_ledger_conflict",
    "not_cod_settlement",
    "conflict_closed",
    "forbidden_role",
  ];
  // POST /cod-settlement (raise).
  const VENDOR_CODES = ["cod_settlement_nothing_pending", "no_rider", "forbidden_role"];

  it.each(ADMIN)("admin %s", (_locale, m) => {
    const errors = flatten(at(m, "conflicts.cod.errors"));
    for (const code of ADMIN_CODES)
      expect({ code, has: !!errors[code] }).toEqual({ code, has: true });
  });

  it.each(VENDOR)("vendor %s", (_locale, m) => {
    const errors = flatten(at(m, "codClaim.errors"));
    for (const code of VENDOR_CODES)
      expect({ code, has: !!errors[code] }).toEqual({ code, has: true });
  });
});
