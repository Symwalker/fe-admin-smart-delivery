// ─── 3F: ONE pending-COD definition, and the admin does not own it ───────────
//
// Five divergent "pending COD" definitions coexisted across screens, four of
// them on wallet surfaces (bugs/wallet-issues.md #14). The decision (bug-3
// §3F) was to keep exactly ONE: the registered field-contract rule, derived
// server-side. This file is the guard that keeps the admin from growing a
// sixth.
//
// It checks three things:
//   1. the AMOUNT is never derived in the admin — a source sweep, because a
//      unit test on a helper cannot notice a screen that re-implements it
//      inline (which is exactly how the rider-detail tile drifted);
//   2. the display FILTER — which orders make up the number — matches the
//      server rule clause for clause;
//   3. the money columns and the decision-modal balance labels exist in all
//      three admin locales.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import { isPendingCodOrder } from "@/lib/orders/cod-pending";
import type { Order } from "@/hooks/use-foodgo";
import type { VendorPendingCodItem } from "@/hooks/use-vendor";
import enAdmin from "@/i18n/messages/en/admin";
import urAdmin from "@/i18n/messages/ur/admin";
import arAdmin from "@/i18n/messages/ar/admin";

const ROOT = join(__dirname, "..", "..");

// ─── 1. Source sweep: no client-side pending-COD predicate ───────────────────

const SWEPT_DIRS = ["app", "components"];

/**
 * `lib/orders/cod-pending.ts` is THE admin owner of the predicate, and
 * `hooks/` declares the API types — neither is swept. Everything under app/ and
 * components/ must go through the owner.
 */
function walk(dir: string, out: string[] = []): string[] {
  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch {
    return out;
  }
  for (const entry of entries) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      if (entry === "node_modules" || entry === ".next") continue;
      walk(full, out);
    } else if (/\.(ts|tsx)$/.test(full)) {
      out.push(full);
    }
  }
  return out;
}

/** Strip comments so prose ABOUT the old bug never trips the guard. */
function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
}

describe("3F — the admin never derives pending COD", () => {
  const files = SWEPT_DIRS.flatMap((d) => walk(join(ROOT, d)));

  it("sweeps a non-trivial number of files", () => {
    expect(files.length).toBeGreaterThan(50);
  });

  it("has no `codSettledAt` predicate outside lib/orders/cod-pending.ts", () => {
    const offenders: string[] = [];

    for (const file of files) {
      const code = stripComments(readFileSync(file, "utf8"));
      // `codSettledAt:` is CONSTRUCTING an order shape (adapters, fixtures),
      // not deciding anything. Any other use is reading the field to make a
      // pending-COD judgement — which belongs to the one owner.
      for (const match of code.matchAll(/codSettledAt\s*(.?)/g)) {
        if (match[1] === ":") continue;
        offenders.push(`${relative(ROOT, file)}`);
        break;
      }
    }

    expect(offenders).toEqual([]);
  });

  it("never sums order money in a file that renders the 3F figure", () => {
    // The tile used to do `.filter(...).reduce((s, o) => s + Number(o.orderTotal), 0)`.
    // The amount per order depends on the vendor's wallet type and is resolved
    // server-side (`codAmountSql`), so an admin-side total is wrong by
    // construction, not merely duplicated.
    //
    // Scoped to the API FIELDS that carry the 3F figure — `.pendingCod` and
    // `cod_float` — deliberately, not to the word "pending COD". The vendor
    // settlement basket totals its own orders and is a DIFFERENT number (what
    // this rider hands this vendor at this counter); folding it in here would
    // make the guard mean two things and get it excluded on the first clash.
    const offenders: string[] = [];
    for (const file of files) {
      const code = stripComments(readFileSync(file, "utf8"));
      if (!/\.pendingCod\b|\bcod_float\b/.test(code)) continue;
      if (/\.reduce\(/.test(code) && /(orderTotal|payableToVendor)/.test(code)) {
        offenders.push(relative(ROOT, file));
      }
    }
    expect(offenders).toEqual([]);
  });
});

// ─── 2. The display filter mirrors the server rule ───────────────────────────

/** A delivered, cash-collected, unsettled COD order in sub-flow A. */
function pendingOrder(overrides: Partial<Order> = {}): Order {
  return {
    status: "delivered",
    paymentType: "cod",
    paymentSubflow: "A",
    codCollectedAt: "2026-08-13T10:00:00.000Z",
    codSettledAt: null,
    orderTotal: "1000.00",
    payableToVendor: "850.00",
    ...overrides,
  } as Order;
  // (cast: the predicate reads five fields; the rest of Order is irrelevant)
}

describe("isPendingCodOrder — the registered rule, clause by clause", () => {
  it("counts a delivered, collected, unsettled COD order in sub-flow A", () => {
    expect(isPendingCodOrder(pendingOrder())).toBe(true);
  });

  it("counts sub-flow C as well as A", () => {
    expect(isPendingCodOrder(pendingOrder({ paymentSubflow: "C" } as Partial<Order>))).toBe(true);
  });

  it("excludes sub-flow B — it settles at the vendor counter, not with the rider", () => {
    expect(isPendingCodOrder(pendingOrder({ paymentSubflow: "B" } as Partial<Order>))).toBe(false);
  });

  it("excludes ONLINE-paid orders — no cash exists to be pending", () => {
    // The old tile had no paymentType test, so prepaid orders inflated it.
    expect(isPendingCodOrder(pendingOrder({ paymentType: "online" } as Partial<Order>))).toBe(
      false
    );
  });

  it("excludes vendor-direct-pending rows (codCollectedAt NULL)", () => {
    // The customer paid the vendor directly; the rider never held this cash.
    expect(isPendingCodOrder(pendingOrder({ codCollectedAt: null }))).toBe(false);
  });

  it("excludes already-settled orders", () => {
    expect(isPendingCodOrder(pendingOrder({ codSettledAt: "2026-08-13T12:00:00.000Z" }))).toBe(
      false
    );
  });

  it("excludes orders that are not delivered", () => {
    expect(isPendingCodOrder(pendingOrder({ status: "on_the_way" }))).toBe(false);
  });

  it("excludes a NULL subflow — the rule names A and C explicitly", () => {
    expect(isPendingCodOrder(pendingOrder({ paymentSubflow: null }))).toBe(false);
  });
});

// ─── The THIRD population: money owed the OTHER way ──────────────────────────
//
// GET /vendor/cods/pending now returns three kinds of row (hooks/use-vendor.ts
// documents them): cash the rider holds, a COD order the customer paid the
// vendor directly, and — new — an ONLINE order whose delivery fee the VENDOR
// owes the RIDER. The last one runs in the OPPOSITE direction to pending COD
// and must never enter a cash predicate or a cash total.
//
// Two of its properties break assumptions this file already relies on:
//   • it is NOT delivered. The fee is owed from PICKUP onward, so `status` can
//     be 'order_picked_up' / 'on_the_way' and `deliveredAt` can be NULL.
//   • it is ONLINE. `paymentType` is the clause that excludes it, and the old
//     tile had no paymentType test at all.
describe("an online rider-fee row never counts as pending COD", () => {
  /** The row the vendor queue sends for an unpaid online delivery fee. */
  function onlineFeeRow(overrides: Partial<Order> = {}): Order {
    return {
      status: "delivered",
      paymentType: "online",
      // Online orders carry no COD sub-flow at all; the server sends A on the
      // pickup transition regardless, so both shapes are worth covering.
      paymentSubflow: "A",
      // Nobody collected cash — there was none to collect.
      codCollectedAt: null,
      codSettledAt: null,
      orderTotal: "1999.00",
      payableToVendor: "1849.00",
      ...overrides,
    } as Order;
  }

  it("is excluded on paymentType, whatever else it carries", () => {
    expect(isPendingCodOrder(onlineFeeRow())).toBe(false);
  });

  it("is excluded even when the rider HAS collected cash on the same trip", () => {
    // Defensive: a hybrid-ish payload with a stamped codCollectedAt must still
    // not make an online row look like held cash.
    expect(isPendingCodOrder(onlineFeeRow({ codCollectedAt: "2026-10-06T10:00:00.000Z" }))).toBe(
      false
    );
  });

  it("is excluded at the PRE-DELIVERY statuses the fee window includes", () => {
    // FEE_OWED_STATUSES (foodgo-backend helpers/codLedger.js) opens at
    // order_picked_up, so these rows legitimately arrive undelivered.
    for (const status of ["order_picked_up", "on_the_way", "arrived_at_customer"]) {
      expect(isPendingCodOrder(onlineFeeRow({ status }))).toBe(false);
    }
  });

  it("is excluded with a NULL deliveredAt (the rider is still at the counter)", () => {
    expect(
      isPendingCodOrder(
        onlineFeeRow({ status: "order_picked_up", deliveredAt: null } as Partial<Order>)
      )
    ).toBe(false);
  });

  it("a COD order at the same vendor is still counted (no over-exclusion)", () => {
    // The guard above must not swallow the population this predicate is FOR.
    expect(isPendingCodOrder(pendingOrder())).toBe(true);
  });
});

// ─── The row CONTRACT the Pay-Riders tab reads ───────────────────────────────
//
// VendorPendingCodItem is a declared wire contract, and the fields below are
// load-bearing for COPY, not decoration: `feeReason`/`paymentType` decide
// whether the vendor is told "{name} paid you by bank" (a statement about a
// bank transfer that does not exist on an online order), and `deliveredAt`
// decides whether they are told the rider has left.
describe("VendorPendingCodItem carries what the copy branches on", () => {
  it("declares the online-fee fields on the type", () => {
    // A compile-time assertion with a runtime witness: if any of these fields
    // is dropped from the type, `npx tsc --noEmit` fails on this literal.
    const row: Pick<
      VendorPendingCodItem,
      | "paymentType"
      | "feeReason"
      | "riderFeeOwed"
      | "riderFeeAmount"
      | "riderFeeSettledAt"
      | "deliveredAt"
      | "settlementMode"
      | "codAmount"
      | "amountDue"
    > = {
      paymentType: "online",
      feeReason: "online_prepaid",
      riderFeeOwed: true,
      riderFeeAmount: 190,
      riderFeeSettledAt: null,
      // NULL on a row that is owed from pickup — the hook's doc block warns
      // callers not to assume a delivered row.
      deliveredAt: null,
      settlementMode: "vendor_direct",
      // Zero cash: nothing may absorb this row into a cash total.
      codAmount: 0,
      amountDue: 190,
    };
    expect(row.codAmount).toBe(0);
    expect(row.amountDue).toBe(190);
    expect(row.riderFeeOwed).toBe(true);
  });

  it("accepts the three paymentType values the API can send", () => {
    const types: VendorPendingCodItem["paymentType"][] = ["cod", "online", "hybrid"];
    expect(types).toHaveLength(3);
  });

  it("accepts both feeReason values and null", () => {
    const reasons: VendorPendingCodItem["feeReason"][] = [
      "online_prepaid",
      "customer_paid_vendor",
      null,
    ];
    expect(reasons).toHaveLength(3);
  });
});

// ─── 3. Three-locale parity for the new money keys ───────────────────────────

type Messages = Record<string, unknown>;

const LOCALES: [string, Messages][] = [
  ["en", enAdmin as unknown as Messages],
  ["ur", urAdmin as unknown as Messages],
  ["ar", arAdmin as unknown as Messages],
];

function at(messages: Messages, path: string): unknown {
  return path.split(".").reduce<unknown>((acc, key) => {
    if (acc && typeof acc === "object") return (acc as Record<string, unknown>)[key];
    return undefined;
  }, messages);
}

/** Every key this change added or now reads. */
const REQUIRED_KEYS = [
  // the two new COD Pending Amount columns
  "riders.columns.pendingCod",
  "vendors.columns.pendingCod",
  // the E-Wallet card's real states
  "riderDetail.wallet.loadError",
  // balance context on both decision modals
  "topup.labelCurrentBalance",
  "topup.labelBalanceAfter",
  "topup.balanceUnavailable",
  "topup.filteredByRider",
  "topup.clearRiderFilter",
  "withdrawal.labelCurrentBalance",
  "withdrawal.balanceUnavailable",
  "withdrawal.insufficientBalanceWarning",
];

describe("admin money surfaces — en/ur/ar parity", () => {
  it.each(LOCALES)("%s defines every required key as a non-empty string", (_loc, messages) => {
    const missing = REQUIRED_KEYS.filter((k) => {
      const v = at(messages, k);
      return typeof v !== "string" || v.trim() === "";
    });
    expect(missing).toEqual([]);
  });

  it("never hardcodes a currency code in the money message templates", () => {
    // wallet-issues #23. The approve/mark-done descriptions carried a literal
    // "PKR" in en/ur — and the ARABIC copy said "ريال", telling an operator
    // they were moving riyals through a PKR ledger. The code is data now: it
    // arrives on the wallet response and is applied by the money formatter.
    const CURRENCY_LITERALS = [/\bPKR\b/, /ريال/, /روپے/];
    for (const [loc, messages] of LOCALES) {
      for (const path of ["topup.approveDescription", "withdrawal.markDoneDescription"]) {
        const value = at(messages, path);
        expect(typeof value).toBe("string");
        for (const re of CURRENCY_LITERALS) {
          expect(`${loc}:${path}:${String(value)}`).not.toMatch(re);
        }
      }
    }
  });
});

// ─── COD settlement claim: the candidates strip renders, never sums ──────────
//
// GET /conflict/cod-settlement/candidates serves `pendingAmount` per rider,
// computed by the SAME server rule as the 3F figure (pendingCodSumSql). The
// strip and the raise dialog render it; a client-side reduce over the vendor's
// orders would be a sixth definition AND would show the vendor a figure the
// server does not snapshot on raise.
describe("the COD-claim surfaces never derive the claim amount", () => {
  const files = SWEPT_DIRS.flatMap((d) => walk(join(ROOT, d)));

  it("no file that reads `pendingAmount` / `claimAmount` reduces order money", () => {
    const offenders: string[] = [];
    for (const file of files) {
      const code = stripComments(readFileSync(file, "utf8"));
      if (!/\.pendingAmount\b|\.claimAmount\b/.test(code)) continue;
      if (/\.reduce\(/.test(code)) offenders.push(relative(ROOT, file));
    }
    expect(offenders).toEqual([]);
  });

  it("declares the `codClaim` overlay on the pending row", () => {
    // Compile-time witness: dropping the field fails `npx tsc --noEmit` here.
    const row: Pick<VendorPendingCodItem, "codClaim"> = {
      codClaim: { conflictId: "c-1", status: "open" },
    };
    const none: Pick<VendorPendingCodItem, "codClaim"> = { codClaim: null };
    expect(row.codClaim?.conflictId).toBe("c-1");
    expect(none.codClaim).toBeNull();
  });
});
