// The wallet-type contract the comments in validations/adminValidation.ts and
// i18n/messages/en/shared.ts have both CITED BY NAME for a while — and which
// did not exist. Written when `normal_wallet` was enabled in the vendor forms
// (2026-10-09), because that change touches every list this pins at once.
//
// WHY A TEST AND NOT JUST THE TYPES: `satisfies readonly WalletType[]` already
// stops a TYPO. It cannot stop any of the ways this set has actually drifted:
//   • the backend ENUM gaining or losing a member (different repo, no types)
//   • the admin OFFERING a value the backend's ajv body enum would reject
//   • ENABLING a value the form does not even list, so the gate reads as
//     "choosable" while the operator can never see the row
//   • a label/description missing in ur or ar, which renders the raw key path
//     to an operator while type-checking perfectly clean
//
// Three sets, three different jobs, deliberately NOT collapsed:
//   WALLET_TYPES            the wire contract, pinned to the backend enum
//   SELECTABLE_WALLET_TYPES what the form LISTS (some rows greyed out)
//   ENABLED_WALLET_TYPES    what an operator may actually CHOOSE today
// The nesting must hold: ENABLED ⊆ SELECTABLE ⊆ WALLET_TYPES.

import fs from "fs";
import path from "path";

import {
  WALLET_TYPES,
  SELECTABLE_WALLET_TYPES,
  ENABLED_WALLET_TYPES,
  isWalletTypeEnabled,
} from "@/validations/adminValidation";
import enShared from "@/i18n/messages/en/shared";
import urShared from "@/i18n/messages/ur/shared";
import arShared from "@/i18n/messages/ar/shared";

const WORKSPACE_ROOT = path.resolve(__dirname, "../../..");
const BACKEND_ROOT = path.join(WORKSPACE_ROOT, "delivery-backend-multi-tenant");
const VENDOR_MODEL = path.join(BACKEND_ROOT, "src/models/vendor.model.js");
const ADMIN_ROUTES = path.join(BACKEND_ROOT, "src/edge/http/routes/admin.routes.js");

/** Pull the quoted string members out of an `enum: [ ... ]` / `ENUM( ... )` body. */
const extractMembers = (snippet: string): string[] =>
  Array.from(snippet.matchAll(/['"]([a-z_]+)['"]/g)).map((m) => m[1]);

type Shared = {
  vendorWallet: {
    notAvailable: string;
    types: Record<string, { label: string; description: string }>;
  };
};
const LOCALES: [string, Shared][] = [
  ["en", enShared as unknown as Shared],
  ["ur", urShared as unknown as Shared],
  ["ar", arShared as unknown as Shared],
];

describe("the three wallet-type sets nest correctly", () => {
  it("ENABLED ⊆ SELECTABLE — never enable a row the form does not list", () => {
    for (const t of ENABLED_WALLET_TYPES) {
      expect(SELECTABLE_WALLET_TYPES as readonly string[]).toContain(t);
    }
  });

  it("SELECTABLE ⊆ WALLET_TYPES — never offer a value the wire rejects", () => {
    for (const t of SELECTABLE_WALLET_TYPES) {
      expect(WALLET_TYPES as readonly string[]).toContain(t);
    }
  });

  it("isWalletTypeEnabled agrees with the list, and refuses junk", () => {
    for (const t of WALLET_TYPES) {
      expect(isWalletTypeEnabled(t)).toBe((ENABLED_WALLET_TYPES as readonly string[]).includes(t));
    }
    expect(isWalletTypeEnabled("")).toBe(false);
    expect(isWalletTypeEnabled("normal")).toBe(false);
    // Not a prefix/substring match: 'normal_wallet' being enabled must not
    // enable 'normal_wallet_cash', which is a different money rule.
    expect(isWalletTypeEnabled("normal_wallet_cash")).toBe(false);
  });

  it("cash_wallet — the backend default — is always choosable", () => {
    // Every vendor created without an explicit choice lands here, so a list
    // that excluded it would make the form unable to express the default.
    expect(isWalletTypeEnabled("cash_wallet")).toBe(true);
  });

  it("normal_wallet is enabled, and wallet_billing is still not", () => {
    // Pins the 2026-10-09 decision so a later edit has to be deliberate.
    // normal_wallet's two blockers closed (the online path in
    // order.service.settleOnlineFeeFromVendorBalance + the rider hand-over
    // total in the app's codCashHandedOf). wallet_billing's did not: an online
    // order at such a vendor still invoices nobody for the rider's fare.
    expect(isWalletTypeEnabled("normal_wallet")).toBe(true);
    expect(isWalletTypeEnabled("wallet_billing")).toBe(false);
  });
});

describe("WALLET_TYPES mirrors the backend (drift guard)", () => {
  it("the sibling backend repo is where the contract says it is", () => {
    // Fails loudly rather than skipping: a guard that silently passes when the
    // path is wrong is how two of this repo's drift guards spent weeks
    // checking nothing at all.
    expect(fs.existsSync(VENDOR_MODEL)).toBe(true);
    expect(fs.existsSync(ADMIN_ROUTES)).toBe(true);
  });

  it("matches the Vendor Sequelize ENUM in vendor.model.js", () => {
    const src = fs.readFileSync(VENDOR_MODEL, "utf8");
    const match = src.match(/walletType:\s*\{[^}]*DataTypes\.ENUM\(([^)]*)\)/);
    expect(match).not.toBeNull();
    expect(extractMembers(match![1]).sort()).toEqual([...WALLET_TYPES].sort());
  });

  it("matches EVERY walletType ajv body enum in admin.routes.js", () => {
    // There is more than one (create and update bodies). Checking only the
    // first would let the other drift, and the update body is the one an
    // operator hits when changing a live vendor.
    const src = fs.readFileSync(ADMIN_ROUTES, "utf8");
    const matches = [...src.matchAll(/walletType:\s*\{[^}]*?enum:\s*\[([^\]]*)\]/g)];
    expect(matches.length).toBeGreaterThanOrEqual(2);
    for (const m of matches) {
      expect(extractMembers(m[1]).sort()).toEqual([...WALLET_TYPES].sort());
    }
  });

  it("the backend accepts all four even though the form offers fewer", () => {
    // Support is not being revoked, only the choice — the thing the comment in
    // adminValidation.ts promises. If these ever became equal, hiding an
    // option would have quietly turned into removing it.
    expect(WALLET_TYPES.length).toBe(4);
    expect(SELECTABLE_WALLET_TYPES.length).toBeLessThan(WALLET_TYPES.length);
  });
});

describe("the wallet type is actually SHOWN where it is needed", () => {
  // Source guards, not render harnesses: both of these pages need react-query,
  // next-intl, the router and the branch context to mount, and the suite has
  // no harness for either. What actually regressed here is cheaper to catch by
  // reading the source — VendorWalletTypeBadge existed, fully built and
  // translated into three languages, and was rendered by NOTHING for however
  // long. A comment in en/shared.ts even claimed it was on the vendor detail
  // header. Dead UI does not fail any test, which is exactly why it stayed.
  const read = (p: string) => fs.readFileSync(path.join(__dirname, "../..", p), "utf8");

  const MOUNTS = [
    ["app/[locale]/admin/vendors/[id]/page.tsx", "vendor.walletType"],
    ["app/[locale]/vendor/wallet/page.tsx", "data?.walletType"],
  ] as const;

  for (const [file, source] of MOUNTS) {
    it(`${file} renders the badge`, () => {
      const src = read(file);
      expect(src).toContain("VendorWalletTypeBadge");
      expect(src).toMatch(
        /import \{[^}]*VendorWalletTypeBadge[^}]*\} from "@\/components\/shared\/order-badges"/
      );
      expect(src).toContain("<VendorWalletTypeBadge");
    });

    it(`${file} passes a cash_wallet fallback, never a bare optional`, () => {
      // useWalletTypeLabels().label returns its ARGUMENT when no translation
      // matches, so a possibly-undefined value renders the literal string
      // "undefined" on a money screen. The fallback is the backend column
      // default, so it is also the truthful answer for a legacy row.
      const src = read(file);
      expect(src).toContain(`walletType={${source} ?? "cash_wallet"}`);
    });
  }

  it("the badge is exported from the one owner, not re-implemented", () => {
    const badges = read("components/shared/order-badges.tsx");
    expect(badges).toContain("export function VendorWalletTypeBadge");
    // Nobody else mints a wallet-type chip of their own.
    for (const [file] of MOUNTS) {
      expect(read(file)).not.toMatch(/function\s+\w*WalletType\w*Badge/);
    }
  });
});

describe("every listed wallet type has copy in every locale", () => {
  for (const [locale, shared] of LOCALES) {
    describe(locale, () => {
      it("types covers exactly WALLET_TYPES — no missing, no stragglers", () => {
        expect(Object.keys(shared.vendorWallet.types).sort()).toEqual([...WALLET_TYPES].sort());
      });

      it("every SELECTABLE row has a non-empty label and description", () => {
        // A greyed row is still read by an operator deciding whether to wait
        // for it, so the disabled ones need real copy too.
        for (const t of SELECTABLE_WALLET_TYPES) {
          const entry = shared.vendorWallet.types[t];
          expect(entry?.label?.trim()).toBeTruthy();
          expect(entry?.description?.trim()).toBeTruthy();
        }
      });

      it("has the 'not available yet' marker the disabled rows render", () => {
        // SELECTABLE still contains a disabled row, so this string is on
        // screen today. It may only be dropped when nothing is greyed out.
        const stillDisabled = SELECTABLE_WALLET_TYPES.some((t) => !isWalletTypeEnabled(t));
        if (stillDisabled) expect(shared.vendorWallet.notAvailable?.trim()).toBeTruthy();
      });

      it("no description leaks a raw key path", () => {
        for (const t of WALLET_TYPES) {
          expect(shared.vendorWallet.types[t].description).not.toMatch(/vendorWallet\./);
        }
      });

      it("the admin-only types say so, and cash_wallet does not", () => {
        // The one operator-facing fact that decides whether a rider can settle
        // at the counter. Worded differently per locale, so this asserts the
        // SHAPE: the two admin-only descriptions must be distinguishable from
        // the two that allow a vendor settle, not identical boilerplate.
        const d = (t: string) => shared.vendorWallet.types[t].description;
        expect(d("normal_wallet")).not.toEqual(d("cash_wallet"));
        expect(d("wallet_billing")).not.toEqual(d("cash_wallet"));
        expect(d("normal_wallet")).not.toEqual(d("normal_wallet_cash"));
      });
    });
  }

  it("normal_wallet's copy names the ONLINE consequence in every locale", () => {
    // Enabling it introduced behaviour that fires with no further operator
    // action: the rider's fare leaves the vendor's balance automatically, and
    // placement stops at the floor. An operator choosing this row has to be
    // told both.
    //
    // THIS TEST WAS VACUOUS FIRST TIME ROUND. It compared the description's
    // LENGTH against cash_wallet's, and the old COD-only sentence was already
    // the longer of the two — so deleting the online sentence changed nothing
    // and the guard passed. Proven by deleting it and watching 25/25 stay
    // green. Only a positive assertion on the CONTENT catches that, so each
    // locale names the words its own sentence has to carry.
    const MARKERS: Record<string, string[]> = {
      en: ["online", "limit"],
      ur: ["آن لائن", "حد"],
      ar: ["إلكترون", "حد"],
    };
    for (const [locale, shared] of LOCALES) {
      const normal = shared.vendorWallet.types.normal_wallet.description;
      for (const marker of MARKERS[locale]) {
        expect([locale, marker, normal.includes(marker)]).toEqual([locale, marker, true]);
      }
      // …and it is still its own copy, not pasted from the sibling type whose
      // online behaviour is completely different. Tupled with the locale so a
      // failure says WHICH catalogue is wrong; jest's expect takes one
      // argument, unlike vitest's.
      expect([locale, normal]).not.toEqual([
        locale,
        shared.vendorWallet.types.normal_wallet_cash.description,
      ]);
    }
  });
});
