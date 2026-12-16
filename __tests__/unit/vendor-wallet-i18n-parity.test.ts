// Three-locale parity for the vendor branch-wallet, branch-switcher and team-RBAC
// namespaces (spec §A/§B/§C, wallet-issues #9).
//
// WHY THIS FILE EXISTS: `vendor.wallet.events` was an EMPTY object in en AND ur,
// so every ledger row fell back to the server's English `reason` — or to a raw
// 'fee.recovered.on_add' — in every language. Nothing failed; it just shipped.
// Each locale's vendor.ts exports its own type with no cross-locale constraint,
// so this test is the missing constraint.
//
// It also pins the eventKey vocabulary itself: lib/wallet/wallet-events.ts lists
// what the portal claims it can name, and every one of those must resolve in all
// three catalogues.

import enVendor from "@/i18n/messages/en/vendor";
import urVendor from "@/i18n/messages/ur/vendor";
import arVendor from "@/i18n/messages/ar/vendor";
import { VENDOR_WALLET_EVENT_MESSAGE_KEYS } from "@/lib/wallet/wallet-events";
import { VENDOR_SUB_USER_ROLES } from "@/validations/vendorTeam";

type Messages = Record<string, unknown>;

const LOCALES: [string, Messages][] = [
  ["en", enVendor as unknown as Messages],
  ["ur", urVendor as unknown as Messages],
  ["ar", arVendor as unknown as Messages],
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

// `topups` and `balanceLimit` landed with vendor top-up requests. Adding them
// here rather than writing a second parity suite is the point of this file: it
// already checks key-set equality AND placeholder equality across en/ur/ar, so
// a missing `{shortfall}` in Arabic — which renders as literal "{shortfall}" to
// a vendor being told why their orders are paused — fails here for free.
const NAMESPACES = [
  "wallet",
  "branchSwitcher",
  "withdrawals",
  "topups",
  "balanceLimit",
  "team",
  // COD settlement claim (vendor raises, admin pays from the rider's wallet).
  "codClaim",
] as const;

describe("the branch-wallet namespaces exist in every locale", () => {
  it.each(LOCALES)("%s carries all of them", (_locale, messages) => {
    for (const ns of NAMESPACES) {
      expect(messages[ns]).toBeDefined();
      expect(Object.keys(flatten(messages[ns])).length).toBeGreaterThan(0);
    }
  });

  it.each(NAMESPACES)("vendor.%s has identical key sets across en / ur / ar", (ns) => {
    const [, en] = LOCALES[0];
    const expected = Object.keys(flatten(en[ns])).sort();

    for (const [locale, messages] of LOCALES.slice(1)) {
      const actual = Object.keys(flatten(messages[ns])).sort();
      // Named so a failure says WHICH locale and WHICH key drifted.
      expect({ locale, ns, keys: actual }).toEqual({ locale, ns, keys: expected });
    }
  });

  it("interpolates the same placeholders in every locale", () => {
    const [, en] = LOCALES[0];
    for (const ns of NAMESPACES) {
      const enFlat = flatten(en[ns]);
      for (const [locale, messages] of LOCALES.slice(1)) {
        const flat = flatten(messages[ns]);
        for (const [key, enMessage] of Object.entries(enFlat)) {
          expect({ locale, key, tokens: placeholders(flat[key] ?? "") }).toEqual({
            locale,
            key,
            tokens: placeholders(enMessage),
          });
        }
      }
    }
  });
});

describe("vendor.wallet.events names every ledger eventKey the portal claims", () => {
  it.each(LOCALES)("%s translates the whole vocabulary", (_locale, messages) => {
    const events = flatten((messages.wallet as Messages | undefined)?.events);
    for (const key of VENDOR_WALLET_EVENT_MESSAGE_KEYS) {
      expect(events[key]).toBeDefined();
      expect(events[key]).not.toBe("");
    }
  });

  it("names the COD-claim clearance credit (cod.settled.rider_wallet)", () => {
    // Admin approving a vendor's COD claim credits the branch payable with
    // this event. Without a label the vendor's wallet would show the server's
    // English reason — or the raw key — on the one row that says they were paid.
    expect(VENDOR_WALLET_EVENT_MESSAGE_KEYS).toContain("cod_settled_rider_wallet");
    for (const [locale, messages] of LOCALES) {
      const events = flatten((messages.wallet as Messages | undefined)?.events);
      expect({ locale, label: !!events.cod_settled_rider_wallet }).toEqual({
        locale,
        label: true,
      });
      // It must read as distinct from the two other ways an order is settled.
      expect(events.cod_settled_rider_wallet).not.toBe(events.cod_settled_admin);
      expect(events.cod_settled_rider_wallet).not.toBe(events.cod_settled_vendor);
    }
  });

  it("never leaks a raw dotted eventKey as a label", () => {
    // A message that is just the machine key means someone pasted the eventKey
    // in instead of writing copy — the exact failure mode this fixes.
    for (const [, messages] of LOCALES) {
      const events = flatten((messages.wallet as Messages | undefined)?.events);
      for (const [key, value] of Object.entries(events)) {
        expect(value).not.toBe(key);
        expect(value).not.toMatch(/^[a-z]+(\.[a-z_]+)+$/);
      }
    }
  });

  it("keeps AVAILABLE and PENDING worded as different things", () => {
    // The whole point of the screen: one merged "balance" is wallet-issues #1.
    for (const [locale, messages] of LOCALES) {
      const tiles = flatten((messages.wallet as Messages | undefined)?.tiles);
      expect({ locale, hasHint: !!tiles.availableHint }).toEqual({ locale, hasHint: true });
      expect({ locale, hasHint: !!tiles.pendingHint }).toEqual({ locale, hasHint: true });
      expect({ locale, hasHint: !!tiles.reservedHint }).toEqual({ locale, hasHint: true });
      expect(tiles.available).not.toBe(tiles.pending);
      expect(tiles.availableHint).not.toBe(tiles.pendingHint);
    }
  });
});

describe("every team role has a label in every locale", () => {
  it.each(LOCALES)("%s names staff / manager / area_manager", (_locale, messages) => {
    const roles = flatten((messages.team as Messages | undefined)?.roles);
    for (const role of VENDOR_SUB_USER_ROLES) {
      expect(roles[role]).toBeDefined();
      expect(roles[role]).not.toBe("");
    }
    // Distinct roles must read distinctly even while they carry the same screens.
    expect(new Set(Object.values(roles)).size).toBe(VENDOR_SUB_USER_ROLES.length);
  });
});
