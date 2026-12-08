// The vendor portal's "Pay Riders" tab — COPY that must match the FACTS.
//
// The tab lists every row the server tags `settlementMode: 'vendor_direct'`,
// and there are now TWO populations behind that one tag:
//
//   customer_paid_vendor — a COD order the customer paid this vendor directly
//                          by bank. "{name} paid you by bank" is true.
//   online_prepaid       — an ONLINE order. The customer paid the GATEWAY,
//                          which settles to this vendor, so the vendor is
//                          holding the rider's delivery fee and owes it in
//                          cash. "{name} paid you by bank" asserts a transfer
//                          that DOES NOT EXIST — that sentence is how a
//                          reconciliation dispute starts, and the vendor's own
//                          bank statement will not back it up.
//
// The second difference is the WAITING state. An online fee is owed from PICKUP
// onward, so such a row can arrive with `status: 'order_picked_up'` and a NULL
// `deliveredAt` — the rider is standing at the counter. "Waiting — rider hasn't
// started collection" reads as "they left without collecting", the opposite of
// the truth, so the copy splits on `deliveredAt`.
//
// These are rendered assertions, not string lookups: the point is that the
// wrong sentence never reaches the screen.

import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";

import enVendor from "@/i18n/messages/en/vendor";
import urVendor from "@/i18n/messages/ur/vendor";
import arVendor from "@/i18n/messages/ar/vendor";
import type { VendorPendingCodItem } from "@/hooks/use-vendor";

// ── next-intl: resolve against the REAL en catalogue, so a renamed or deleted
//    key fails here instead of rendering a raw path. ─────────────────────────
jest.mock("next-intl", () => {
  const messages = {
    vendor: require("@/i18n/messages/en/vendor").default,
    admin: require("@/i18n/messages/en/admin").default,
  };
  const get = (obj: unknown, path: string): unknown =>
    path
      .split(".")
      .reduce<unknown>((o, k) => (o == null ? undefined : (o as Record<string, unknown>)[k]), obj);
  const useTranslations = (ns?: string) => {
    const base = ns ? get(messages, ns) : messages;
    const t = (key: string, values?: Record<string, unknown>) => {
      const v = get(base, key);
      if (typeof v !== "string") return key;
      return values
        ? v.replace(/\{(\w+)\}/g, (m, name) => (name in values ? String(values[name]) : m))
        : v;
    };
    t.has = (key: string) => typeof get(base, key) === "string";
    return t;
  };
  return { __esModule: true, useTranslations };
});

jest.mock("next/navigation", () => ({
  __esModule: true,
  usePathname: () => "/en/vendor/settlements",
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }),
}));

jest.mock("@/contexts/branch-context", () => ({
  __esModule: true,
  useVendorBranchScope: () => ({ branchId: null }),
}));

// The three sibling tabs are other people's screens; stub them so this test
// fails only for the copy it is about.
jest.mock("@/components/settlement/pending-cods-table", () => ({
  __esModule: true,
  PendingCodsTable: () => <div data-testid="individual-tab" />,
}));
jest.mock("@/components/settlement/settlement-history", () => ({
  __esModule: true,
  SettlementHistory: () => <div data-testid="history-tab" />,
}));
jest.mock("@/hooks/use-foodgo", () => ({
  __esModule: true,
  useSettlements: () => ({ data: { items: [] }, isLoading: false, isError: false }),
}));

const mockPendingCods = jest.fn();
// The vendor can now START a fee settlement from this tab, so the page pulls in
// a real React Query mutation hook. This suite is about COPY, not the mutation,
// so the hook is mocked rather than wrapping the tree in a QueryClientProvider
// — mocking keeps the test a pure copy test and records the call for the
// "vendor is offered a way to start it" assertion below.
export const mockInitiateFee = jest.fn();
jest.mock("@/hooks/use-vendor-fee-settlement", () => ({
  useInitiateVendorFeeSettlement: () => ({
    mutate: mockInitiateFee,
    isPending: false,
  }),
}));

// The error path is COPY too, and it is the half that decides what a vendor
// standing at a counter does next. `fee_settlement_in_flight` must say "use the
// one on screen" — a retry prompt there is how the live code gets killed.
const mockToastError = jest.fn();
const mockToastInfo = jest.fn();
jest.mock("sonner", () => ({
  __esModule: true,
  toast: {
    error: (...a: unknown[]) => mockToastError(...a),
    info: (...a: unknown[]) => mockToastInfo(...a),
    success: jest.fn(),
    warning: jest.fn(),
  },
  Toaster: () => null,
}));

jest.mock("@/hooks/use-vendor", () => ({
  __esModule: true,
  useVendorOrders: () => ({ data: { items: [] }, isLoading: false, isError: false }),
  useVendorPendingPickAndPay: () => ({ data: [], isLoading: false, isError: false }),
  useVendorPendingCods: (...args: unknown[]) => mockPendingCods(...args),
}));

// COD settlement claim (owner-only strip). The page reads the actor from Redux;
// this suite renders the page without a store, so the actor is stubbed. The
// strip itself is covered by cod-settlement-contract and is replaced by a
// marker here so these tests stay about the tabs they were written for.
const mockActor = {
  role: "vendor" as string | null,
  vendorId: "v1" as string | null,
  isSubUser: false,
};
jest.mock("@/hooks/use-current-actor", () => ({
  __esModule: true,
  useCurrentActor: () => mockActor,
}));
jest.mock("@/app/[locale]/vendor/settlements/components/cod-claim-candidates-strip", () => ({
  __esModule: true,
  CodClaimCandidatesStrip: () => <div data-testid="cod-claim-strip" />,
}));

import VendorSettlementsPage from "@/app/[locale]/vendor/settlements/page";

/**
 * A vendor-direct row. Defaults to the COD population (the customer really did
 * pay this vendor by bank); pass `online` for the online-prepaid one.
 */
function payRow(overrides: Partial<VendorPendingCodItem> = {}): VendorPendingCodItem {
  return {
    id: "o1",
    orderNumber: "KHI-700",
    vendorOrderNo: null,
    batchId: null,
    riderId: "r1",
    status: "delivered",
    deliveredAt: "2026-10-06T09:30:00.000Z",
    settlementMode: "vendor_direct",
    paymentType: "cod",
    feeReason: "customer_paid_vendor",
    riderFeeOwed: false,
    riderFeeAmount: 0,
    riderFeeSettledAt: null,
    direction: "vendor_to_rider",
    codCollectedAt: null,
    // A vendor-direct row reports ZERO cash (nothing may absorb it into a cash
    // total); the obligation itself is amountDue.
    codAmount: 0,
    amountDue: 190,
    payableToVendor: 1849,
    deliveryCharge: 150,
    orderTotal: 1999,
    customerName: "Ayesha Khan",
    customerPhone: "03001234567",
    customerAddress: "Gulshan-e-Iqbal",
    riderName: "Bilal Ahmed",
    riderPhone: "03007654321",
    settlementRequested: false,
    settlementPin: null,
    pinEventId: null,
    settlementType: null,
    ...overrides,
  } as VendorPendingCodItem;
}

/** The online-prepaid flavour: the gateway paid the vendor, the rider is owed. */
function onlineFeeRow(overrides: Partial<VendorPendingCodItem> = {}): VendorPendingCodItem {
  return payRow({
    id: "o9",
    orderNumber: "KHI-900",
    paymentType: "online",
    feeReason: "online_prepaid",
    riderFeeOwed: true,
    riderFeeAmount: 190,
    ...overrides,
  });
}

/** Renders the page and switches to the Pay Riders tab. */
function renderPayRiders(rows: VendorPendingCodItem[]) {
  mockPendingCods.mockReturnValue({ data: rows, isLoading: false, isError: false });
  // React 19 `use()` reads a fulfilled thenable synchronously — no Suspense
  // boundary needed, and no act() warning from a promise resolving mid-render.
  const params = Object.assign(Promise.resolve({ locale: "en" }), {
    status: "fulfilled",
    value: { locale: "en" },
  });
  render(<VendorSettlementsPage params={params as Promise<{ locale: string }>} />);
  // Radix activates a tab on mouseDown (and on focus), not on click — a bare
  // fireEvent.click leaves the first tab selected and every assertion below
  // would pass against an empty panel.
  const trigger = screen.getByRole("tab", {
    name: new RegExp(enVendor.settlements.payRiders.tab, "i"),
  });
  fireEvent.mouseDown(trigger);
  fireEvent.click(trigger);
  expect(trigger).toHaveAttribute("data-state", "active");
}

// The page asks for these with `useTranslations("vendor.settlements")` and
// `t("payRiders.<key>")`, so the catalogue path IS vendor.settlements.payRiders.
// Read through `?? undefined` rather than a non-null assertion: a key that is
// missing must fail an ASSERTION with a readable message, not crash the helper.
const copy = ((enVendor as unknown as Record<string, Record<string, Record<string, string>>>)
  .settlements?.payRiders ?? {}) as Record<string, string | undefined>;

/** The message with its {placeholders} filled, as the screen renders it. */
const filled = (key: string, values: Record<string, string>) =>
  (copy[key] ?? `«missing vendor.settlements.payRiders.${key}»`).replace(
    /\{(\w+)\}/g,
    (m, name) => values[name] ?? m
  );

/** Every bit of text the Pay-Riders tab is currently rendering. */
const renderedText = () => document.body.textContent ?? "";

/**
 * The PIN digits, read off the code CELLS only.
 *
 * A bare `getAllByText("3")` also matches the tab's own count badge, so it
 * would answer 2 for a three-order batch showing one code — the assertion has
 * to look at the cells the code is actually rendered into.
 */
const pinDigits = () =>
  [...document.querySelectorAll("div[dir='ltr'] > span.h-11.w-9")].map(
    (el) => el.textContent ?? ""
  );

/// Reveal every live code on screen.
///
/// The collecting card keeps its code HIDDEN until the vendor taps for it —
/// the digits used to sit on a counter tablet for the full two minutes in
/// front of anyone walking past. Tests that assert on the digits therefore
/// have to take the same deliberate step the vendor does.
const revealAll = () => {
  for (const b of screen.queryAllByRole("button", { name: /show code/i })) {
    fireEvent.click(b);
  }
};

describe("Pay Riders — the branched copy lives where the page asks for it", () => {
  // next-intl resolves `t("payRiders.x")` inside the "vendor.settlements"
  // namespace. A key filed one object higher/lower is NOT a parity failure —
  // all three locales can be consistently wrong — and it is not a type error
  // either, because each locale exports its own inferred type. The only thing
  // that notices is a lookup, which is this.
  it.each(["paidOnline", "collectingOnline", "waitingOnline", "waitingAfterDelivery"])(
    "vendor.settlements.payRiders.%s exists",
    (key) => {
      expect(typeof copy[key]).toBe("string");
    }
  );

  it("renders no raw key path anywhere on the tab", () => {
    // What the vendor actually sees when a lookup misses: the machine key, in
    // place of a cash instruction.
    renderPayRiders([onlineFeeRow({ status: "order_picked_up", deliveredAt: null })]);
    expect(renderedText()).not.toMatch(/payRiders\.[a-zA-Z]/);
  });
});

describe("Pay Riders — an ONLINE row never claims a bank transfer", () => {
  it("renders paidOnline, and paidByBank appears nowhere on the tab", () => {
    renderPayRiders([onlineFeeRow()]);

    // The sentence that must NOT be there — this half of the branch works.
    expect(screen.queryByText(/paid you by bank/i)).not.toBeInTheDocument();
    // …and the sentence that must be there INSTEAD.
    expect(screen.getByText(filled("paidOnline", { name: "Ayesha Khan" }))).toBeInTheDocument();
    // Belt and braces: the distinctive phrase must not be on the screen at all,
    // however it was interpolated.
    expect(screen.queryByText(/paid you by bank/i)).not.toBeInTheDocument();
  });

  it("keeps paidByBank for the COD population it was written for", () => {
    renderPayRiders([payRow()]);
    expect(screen.getByText(filled("paidByBank", { name: "Ayesha Khan" }))).toBeInTheDocument();
    expect(screen.queryByText(/paid online/i)).not.toBeInTheDocument();
  });

  it("classifies on paymentType alone when feeReason is absent (older backend)", () => {
    renderPayRiders([onlineFeeRow({ feeReason: null })]);
    expect(screen.queryByText(/paid you by bank/i)).not.toBeInTheDocument();
    expect(renderedText()).not.toMatch(/payRiders\.[a-zA-Z]/);
  });

  it("classifies on feeReason alone, whatever paymentType says", () => {
    renderPayRiders([payRow({ feeReason: "online_prepaid" })]);
    expect(screen.queryByText(/paid you by bank/i)).not.toBeInTheDocument();
    expect(renderedText()).not.toMatch(/payRiders\.[a-zA-Z]/);
  });

  it("shows the rider FEE as the amount owed, never the order total", () => {
    renderPayRiders([onlineFeeRow()]);
    // 190 = deliveryCharge + surge, as the server quotes it in amountDue. 1999
    // is what the customer paid the gateway.
    expect(screen.getAllByText(/190/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/1,?999/)).not.toBeInTheDocument();
  });

  it("mixes both populations on one tab without crossing their copy", () => {
    renderPayRiders([payRow(), onlineFeeRow()]);
    // Exactly one of each — the COD row keeps its true sentence and the online
    // row gets its own.
    expect(screen.getByText(/paid you by bank/i)).toBeInTheDocument();
    expect(screen.getByText(filled("paidOnline", { name: "Ayesha Khan" }))).toBeInTheDocument();
  });
});

describe("Pay Riders — the WAITING copy splits on deliveredAt", () => {
  it("a rider still at the counter is not described as having left", () => {
    // Owed from pickup: status order_picked_up, deliveredAt NULL.
    renderPayRiders([onlineFeeRow({ status: "order_picked_up", deliveredAt: null })]);

    expect(screen.getByText(filled("waitingOnline", {}))).toBeInTheDocument();
    expect(screen.queryByText(filled("waitingAfterDelivery", {}))).not.toBeInTheDocument();
    expect(screen.queryByText(filled("waiting", {}))).not.toBeInTheDocument();
  });

  it("a rider who has delivered and left gets the other sentence", () => {
    renderPayRiders([onlineFeeRow({ status: "delivered" })]);

    expect(screen.getByText(filled("waitingAfterDelivery", {}))).toBeInTheDocument();
    expect(screen.queryByText(filled("waitingOnline", {}))).not.toBeInTheDocument();
  });

  it("a COD vendor-direct row keeps the original waiting sentence", () => {
    renderPayRiders([payRow()]);
    expect(screen.getByText(filled("waiting", {}))).toBeInTheDocument();
    expect(screen.queryByText(filled("waitingOnline", {}))).not.toBeInTheDocument();
    expect(screen.queryByText(filled("waitingAfterDelivery", {}))).not.toBeInTheDocument();
  });

  it("the COLLECTING state gets the online prompt and quotes the amount", () => {
    renderPayRiders([onlineFeeRow({ settlementRequested: true, pinEventId: "pin-9" })]);

    expect(screen.queryByText(filled("waitingOnline", {}))).not.toBeInTheDocument();
    // The ONLINE variant, and it must carry the money.
    expect(
      screen.getByText(filled("collectingOnline", { amount: "PKR 190.00" }))
    ).toBeInTheDocument();
    expect(renderedText()).not.toMatch(/payRiders\.[a-zA-Z]/);
  });

  // RE-POINTED, NOT DELETED. This guard used to assert "only the rider can mint
  // the OTP". The owner has reversed that doctrine for the ONLINE population:
  // the vendor picks which fees they are paying and mints the code themselves.
  //
  // Nothing about the money changed — a fee PIN was ALREADY issued
  // vendor→rider, so the vendor always read the code and the rider always typed
  // it. Only who taps first changed.
  //
  // The replacement is STRICTLY STRONGER: it pins BOTH halves of the reversal,
  // where the old one asserted only one and (as written, matching /settle/i)
  // would have passed vacuously against the new buttons anyway.
  it("⭐ the vendor CAN start it for an online fee — with that order's id", () => {
    mockInitiateFee.mockClear();
    renderPayRiders([onlineFeeRow()]);

    const payAll = screen.getByRole("button", { name: /pay all/i });
    expect(payAll).toBeInTheDocument();
    fireEvent.click(payAll);

    // The ids the server is asked to cover must be exactly this row's.
    expect(mockInitiateFee).toHaveBeenCalledTimes(1);
    expect(mockInitiateFee.mock.calls[0][0]).toEqual(["o9"]);
  });

  it("⭐ the vendor still CANNOT start it for a COD attestation row", () => {
    mockInitiateFee.mockClear();
    // payRow() is the "customer paid me by bank" population. Its code is a
    // PER-CUSTOMER attestation, and a vendor self-attesting a transfer with no
    // rider present has no counterparty — the server answers
    // 422 fee_population_not_vendor_initiable, so the UI must not offer it.
    renderPayRiders([payRow()]);

    expect(screen.queryByRole("button", { name: /pay all/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /settle/i })).not.toBeInTheDocument();
    expect(mockInitiateFee).not.toHaveBeenCalled();
  });
});

describe("Pay Riders — three-locale parity for the branched copy", () => {
  type Messages = Record<string, unknown>;
  const LOCALES: [string, Messages][] = [
    ["en", enVendor as unknown as Messages],
    ["ur", urVendor as unknown as Messages],
    ["ar", arVendor as unknown as Messages],
  ];

  const at = (messages: Messages, path: string): unknown =>
    path.split(".").reduce<unknown>((acc, key) => {
      if (acc && typeof acc === "object") return (acc as Record<string, unknown>)[key];
      return undefined;
    }, messages);

  // The path the PAGE reads. Parity alone cannot catch a key filed in the
  // wrong namespace (all three locales were consistently wrong), which is why
  // the lookup test at the top of this file exists as well.
  const NEW_KEYS = [
    "settlements.payRiders.paidOnline",
    "settlements.payRiders.collectingOnline",
    "settlements.payRiders.waitingOnline",
    "settlements.payRiders.waitingAfterDelivery",
  ];

  it.each(LOCALES)("%s defines every branched key as a non-empty string", (_l, messages) => {
    const missing = NEW_KEYS.filter((k) => {
      const v = at(messages, k);
      return typeof v !== "string" || v.trim() === "";
    });
    expect(missing).toEqual([]);
  });

  it("the whole payRiders namespace has identical keys in en / ur / ar", () => {
    const keysOf = (m: Messages) =>
      Object.keys((at(m, "settlements.payRiders") ?? {}) as object).sort();
    const expected = keysOf(enVendor as unknown as Messages);
    for (const [locale, messages] of LOCALES.slice(1)) {
      expect({ locale, keys: keysOf(messages) }).toEqual({ locale, keys: expected });
    }
  });

  it("interpolates the same {placeholders} in every locale", () => {
    const tokens = (s: unknown) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    for (const key of NEW_KEYS) {
      const expected = tokens(at(enVendor as unknown as Messages, key));
      for (const [locale, messages] of LOCALES.slice(1)) {
        expect({ locale, key, tokens: tokens(at(messages, key)) }).toEqual({
          locale,
          key,
          tokens: expected,
        });
      }
    }
  });

  it("the online sentences never assert a bank transfer, in any locale", () => {
    // The whole point of the branch. 'bank' / بینک / بنك must not appear in the
    // online copy — a translator reusing the COD sentence would undo this.
    const BANK = [/\bbank\b/i, /بینک/, /بنك/];
    for (const [locale, messages] of LOCALES) {
      for (const key of ["settlements.payRiders.paidOnline"]) {
        const value = String(at(messages, key));
        for (const re of BANK) {
          expect(`${locale}:${key}:${value}`).not.toMatch(re);
        }
      }
    }
  });

  it("the two waiting sentences say different things in every locale", () => {
    for (const [locale, messages] of LOCALES) {
      const online = at(messages, "settlements.payRiders.waitingOnline");
      const after = at(messages, "settlements.payRiders.waitingAfterDelivery");
      expect({ locale, same: online === after }).toEqual({ locale, same: false });
    }
  });
});

// ═══ GROUPING, SELECTION AND THE ERROR PATH ════════════════════════════════
//
// Copy is half the job. The other half is the SHAPE of the surface: N rows that
// share one live code must collapse into ONE card carrying the GROUP total, a
// selection may never span riders, and the refusal the new overlap guard raises
// must read as an instruction rather than a retry.

describe("Pay Riders — rows sharing a live code collapse into ONE card", () => {
  const collecting = (over: Partial<VendorPendingCodItem>) =>
    onlineFeeRow({
      settlementRequested: true,
      pinEventId: "pin-batch",
      settlementPin: "48213",
      ...over,
    });

  it("⭐ three rows, one pinEventId → one card showing the SUM", () => {
    renderPayRiders([
      collecting({ id: "a", orderNumber: "KHI-A", amountDue: 150 }),
      collecting({ id: "b", orderNumber: "KHI-B", amountDue: 180 }),
      collecting({ id: "c", orderNumber: "KHI-C", amountDue: 210 }),
    ]);

    // THE GROUP TOTAL — 540. Rendered flat, a vendor reads one code off three
    // cards that each say "pay PKR 180", pays 180 once, and stops.
    expect(screen.getAllByText(/540/).length).toBeGreaterThan(0);

    // ONE reveal affordance, not three — the whole point of the grouping.
    expect(screen.getAllByRole("button", { name: /show code/i })).toHaveLength(1);

    // ONE code on screen, not three. Five cells, spelling 48213 exactly once —
    // a card per row would render fifteen.
    revealAll();
    expect(pinDigits()).toEqual(["4", "8", "2", "1", "3"]);

    // Every order is still NAMED — a code whose holder cannot tie it to orders
    // is the 2026-08-06 incident verbatim.
    for (const n of ["KHI-A", "KHI-B", "KHI-C"]) {
      expect(screen.getByText(n)).toBeInTheDocument();
    }
  });

  it("⭐ the collecting prompt quotes the GROUP total, not one row's fee", () => {
    renderPayRiders([
      collecting({ id: "a", orderNumber: "KHI-A", amountDue: 150 }),
      collecting({ id: "b", orderNumber: "KHI-B", amountDue: 180 }),
    ]);
    // 330, the amount actually being handed over.
    expect(
      screen.getByText(filled("collectingOnline", { amount: "PKR 330.00" }))
    ).toBeInTheDocument();
    expect(
      screen.queryByText(filled("collectingOnline", { amount: "PKR 150.00" }))
    ).not.toBeInTheDocument();
  });

  it("two DIFFERENT codes stay two cards", () => {
    renderPayRiders([
      collecting({ id: "a", orderNumber: "KHI-A", pinEventId: "pin-1", settlementPin: "11111" }),
      collecting({
        id: "b",
        orderNumber: "KHI-B",
        pinEventId: "pin-2",
        settlementPin: "22222",
        riderId: "r2",
        riderName: "Usman Tariq",
      }),
    ]);
    // Two cards, two codes: ten cells, 11111 then 22222.
    revealAll();
    expect(pinDigits()).toEqual(["1", "1", "1", "1", "1", "2", "2", "2", "2", "2"]);
  });

  it("a collecting card offers NO initiate affordance — the code already exists", () => {
    mockInitiateFee.mockClear();
    renderPayRiders([collecting({ id: "a", orderNumber: "KHI-A" })]);
    // Minting a second code here would supersede the one being read aloud.
    expect(screen.queryByRole("button", { name: /pay all/i })).not.toBeInTheDocument();
    expect(mockInitiateFee).not.toHaveBeenCalled();
  });
});

describe("Pay Riders — ONE PIN HAS ONE VERIFIER", () => {
  const feeFor = (rider: string, over: Partial<VendorPendingCodItem>) =>
    onlineFeeRow({ riderId: rider, riderName: `Rider ${rider}`, ...over });

  it("⭐ two riders get two groups and two independent Pay-all buttons", () => {
    renderPayRiders([
      feeFor("r1", { id: "f1", orderNumber: "KHI-F1", amountDue: 150 }),
      feeFor("r2", { id: "f2", orderNumber: "KHI-F2", amountDue: 180 }),
    ]);
    // A vendor owing two riders takes two codes, one at a time.
    expect(screen.getAllByRole("button", { name: /pay all/i })).toHaveLength(2);
  });

  it("⭐ Pay-all sends ONE rider's ids only", () => {
    mockInitiateFee.mockClear();
    renderPayRiders([
      feeFor("r1", { id: "f1", orderNumber: "KHI-F1", amountDue: 150 }),
      feeFor("r1", { id: "f1b", orderNumber: "KHI-F1B", amountDue: 120 }),
      feeFor("r2", { id: "f2", orderNumber: "KHI-F2", amountDue: 180 }),
    ]);

    // Groups are sorted by rider NAME, so "Rider r1" is first.
    fireEvent.click(screen.getAllByRole("button", { name: /pay all/i })[0]);
    expect(mockInitiateFee).toHaveBeenCalledTimes(1);
    expect([...(mockInitiateFee.mock.calls[0][0] as string[])].sort()).toEqual(["f1", "f1b"]);
  });

  it("⭐ a request CANNOT span two riders — one PIN, one verifier", () => {
    // WHAT THIS USED TO TEST. A PIN has one verifierId, so a request may never
    // span riders — a shared code would let rider A close rider B's fees, and
    // the server refuses it with `400 mixed_riders`. This tab guarded that
    // client-side: per-row checkboxes plus a lock that cleared the selection
    // when the vendor crossed riders, and a toast saying why.
    //
    // There is no selection left to cross. Each rider is its own group and
    // "Pay all" acts on that group alone, so a cross-rider request is
    // unconstructable rather than merely refused — a stronger guarantee than
    // the lock was. (Mirrors the vendor app, which lost its checkboxes first.)
    mockInitiateFee.mockClear();
    renderPayRiders([
      feeFor("r1", { id: "f1", orderNumber: "KHI-F1", amountDue: 150 }),
      feeFor("r2", { id: "f2", orderNumber: "KHI-F2", amountDue: 180 }),
    ]);

    // Two riders ⇒ two groups ⇒ two independent buttons.
    expect(screen.getAllByRole("button", { name: /pay all/i })).toHaveLength(2);
    // Nothing to tick, and no sticky bar to accumulate a cross-rider set in.
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);

    // Each button sends exactly its own rider's ids.
    fireEvent.click(screen.getAllByRole("button", { name: /pay all/i })[0]);
    expect(mockInitiateFee).toHaveBeenCalledTimes(1);
    expect(mockInitiateFee.mock.calls[0][0]).toEqual(["f1"]);
  });

  it("⭐ the group subtotal counts only the PAYABLE rows", () => {
    // One rider, one COD attestation row (not vendor-initiable) and two fees.
    renderPayRiders([
      payRow({ id: "bank", orderNumber: "KHI-BANK", riderId: "r1", amountDue: 500 }),
      feeFor("r1", { id: "f1", orderNumber: "KHI-F1", amountDue: 150 }),
      feeFor("r1", { id: "f1b", orderNumber: "KHI-F1B", amountDue: 180 }),
    ]);
    // Pay all covers 2, not 3 — offering to "pay all 3" would put a row the
    // server refuses into the request.
    expect(screen.getByRole("button", { name: /pay all \(2\)/i })).toBeInTheDocument();
    // And the GROUP subtotal line reads 330, not 830. (830 legitimately appears
    // as the tab's own "you owe riders" header, which includes the
    // non-initiable row — that figure is a different question.)
    const subtotal = screen.getByText(/3 orders ·/);
    expect(subtotal.textContent).toMatch(/330/);
    expect(subtotal.textContent).not.toMatch(/830/);
  });

  it("a non-initiable row renders no checkbox at all", () => {
    renderPayRiders([payRow({ id: "bank", orderNumber: "KHI-BANK", riderId: "r1" })]);
    expect(screen.queryByLabelText("KHI-BANK")).not.toBeInTheDocument();
  });
});

describe("Pay Riders — the refusal copy is an instruction, not a retry", () => {
  /** Drives the page's own onError callback with a server-shaped failure. */
  const failWith = (code: string | null, message = "server prose") => {
    mockToastError.mockClear();
    mockInitiateFee.mockClear();
    mockInitiateFee.mockImplementation(
      (_ids: string[], opts?: { onError?: (e: unknown) => void }) =>
        opts?.onError?.({ response: { data: { code, message } } })
    );
  };

  afterAll(() => mockInitiateFee.mockReset());

  it("⭐ fee_settlement_in_flight tells the vendor to USE the live code", () => {
    failWith("fee_settlement_in_flight");
    renderPayRiders([onlineFeeRow()]);
    fireEvent.click(screen.getByRole("button", { name: /pay all/i }));

    const shown = String(mockToastError.mock.calls[0][0]);
    expect(shown).toBe(enVendor.settlements.payRiders.errors.fee_settlement_in_flight);
    // THE POINT: it must not read as "try again". The server refuses to kill
    // the live code precisely so the other party can keep reading it out.
    expect(shown).toMatch(/use the one on screen/i);
    expect(shown).not.toMatch(/try again|retry/i);
    expect(shown).not.toBe("server prose");
  });

  it.each([
    ["mixed_riders", /same rider/i],
    ["rider_fee_already_settled", /already collected/i],
    ["fee_population_not_vendor_initiable", /started by the rider/i],
  ])("%s reaches the vendor as a sentence", (code, matcher) => {
    failWith(code);
    renderPayRiders([onlineFeeRow()]);
    fireEvent.click(screen.getByRole("button", { name: /pay all/i }));

    const shown = String(mockToastError.mock.calls[0][0]);
    expect(shown).toMatch(matcher);
    expect(shown).not.toMatch(/payRiders\.errors/);
  });

  it("an UNMAPPED code falls back to the server message, never a raw key", () => {
    // The honest degradation: the server's own prose beats "payRiders.errors.x".
    failWith("order_not_fee_settleable", "You can collect the fee once picked up");
    renderPayRiders([onlineFeeRow()]);
    fireEvent.click(screen.getByRole("button", { name: /pay all/i }));

    const shown = String(mockToastError.mock.calls[0][0]);
    expect(shown).toBe("You can collect the fee once picked up");
    expect(shown).not.toMatch(/payRiders\.errors/);
  });

  it("a failure with no code at all still says something", () => {
    failWith(null, "");
    renderPayRiders([onlineFeeRow()]);
    fireEvent.click(screen.getByRole("button", { name: /pay all/i }));

    const shown = String(mockToastError.mock.calls[0][0]);
    expect(shown.trim()).not.toBe("");
    expect(shown).not.toMatch(/undefined|\[object/);
  });
});

describe("Pay Riders — three-locale parity for the error vocabulary", () => {
  type Messages = Record<string, unknown>;
  const LOCALES: [string, Messages][] = [
    ["en", enVendor as unknown as Messages],
    ["ur", urVendor as unknown as Messages],
    ["ar", arVendor as unknown as Messages],
  ];
  const errorsOf = (m: Messages) =>
    ((m as Record<string, Record<string, Record<string, Record<string, string>>>>).settlements
      ?.payRiders?.errors ?? {}) as Record<string, string>;

  it("⭐ every locale defines the same error codes, non-empty", () => {
    const expected = Object.keys(errorsOf(LOCALES[0][1])).sort();
    expect(expected.length).toBeGreaterThan(0);
    for (const [locale, messages] of LOCALES) {
      const errors = errorsOf(messages);
      expect({ locale, keys: Object.keys(errors).sort() }).toEqual({ locale, keys: expected });
      const empty = expected.filter((k) => typeof errors[k] !== "string" || !errors[k].trim());
      expect({ locale, empty }).toEqual({ locale, empty: [] });
    }
  });

  // REMOVED: "the selection-lock sentence exists in every locale".
  //
  // It pinned `payRiders.sameRiderOnly` — the toast shown when a vendor's
  // selection crossed riders and got cleared. There is no selection on this tab
  // any more, so the lock, the toast and the key are all gone; the one-rider
  // rule is structural now (a group IS one rider, "Pay all" acts on it alone).
  // Keeping a parity test for copy nothing renders would just protect a string
  // from being tidied up.

  it("⭐ payAll interpolates {count} in every locale", () => {
    // Without the token the button reads "Pay all" for a batch of six.
    for (const [locale, messages] of LOCALES) {
      const v = String(
        (messages as Record<string, Record<string, Record<string, string>>>).settlements?.payRiders
          ?.payAll
      );
      expect({ locale, hasCount: v.includes("{count}") }).toEqual({ locale, hasCount: true });
    }
  });

  it("the in-flight sentence never reads as a retry, in any locale", () => {
    // A translator reaching for "try again" would undo the whole guard.
    for (const [locale, messages] of LOCALES) {
      const v = String(errorsOf(messages).fee_settlement_in_flight);
      expect(`${locale}:${v}`).not.toMatch(/try again|retry|دوبارہ کوشش|حاول مرة/i);
    }
  });
});

// ═══ THE 2-MINUTE WINDOW MUST BE VISIBLE ═══════════════════════════════════
//
// `settlementPinExpiresAt` was added to `VendorPendingCodItem` in this phase
// with the stated reason that "the backend always sent it; the type omitted it,
// so a countdown had nothing to read". The Flutter vendor app renders it —
// `_CollectingGroupCard` passes it to SettlementRequestedBanner under the
// comment "ONE code, ONE timer, for the whole group".
//
// A settlement OTP lives 120 SECONDS. A vendor reading a dead code to a rider
// gets "Invalid PIN" on a code that looks right — the exact stale-PIN class
// this whole feature family was built to end — and on this surface there is
// nothing on screen that says the code can die.
describe("Pay Riders — the live code states its own deadline", () => {
  const collecting = (over: Partial<VendorPendingCodItem> = {}) =>
    onlineFeeRow({
      settlementRequested: true,
      pinEventId: "pin-9",
      settlementPin: "48213",
      // 95 seconds left on a 2-minute code.
      settlementPinExpiresAt: new Date(Date.now() + 95_000).toISOString(),
      ...over,
    } as Partial<VendorPendingCodItem>);

  it("⭐ the collecting card surfaces the expiry it is given", () => {
    renderPayRiders([collecting()]);

    // The code itself is reachable — the durable way back works.
    revealAll();
    expect(pinDigits()).toEqual(["4", "8", "2", "1", "3"]);

    // …but nothing tells the vendor it expires. Any of these would do: a
    // countdown, a "valid for" line, an expiry time, or a key whose name says
    // so. `settlementPinExpiresAt` is read by NOTHING in this repo today.
    const text = renderedText();
    const saysSomething = /expir|valid for|\b\d{1,2}:\d{2}\b|seconds|second|minute/i.test(text);
    expect(saysSomething).toBe(true);
  });
});

// ─── The batch a rider started: one badge, tap to read the code out ─────────
//
// A batch fare settlement is ONE code closing N fares. The vendor's whole job
// is to recognise it and read five digits to the rider standing there. Two
// properties make that safe and legible, and neither existed:
//
//   1. the code was rendered expanded the instant the row carried a pin, so a
//      live code sat on the counter tablet for its full two minutes in front
//      of whoever walked past. It is now behind one deliberate tap, with the
//      countdown visible BEFORE you look — revealing a code with four seconds
//      left on it is worse than not revealing it.
//   2. `settlementType` ('batch' when the PinEvent purpose is settle_bulk) was
//      sent by the backend and read by nothing, so a batch was
//      indistinguishable from a single-order code except by counting rows.
//
// Selection is deliberately untouched: rows on a live pin group into this card
// and are NOT selectable, every other row stays in the per-rider group with
// its checkboxes and "Pay all". Both routes to a code coexist.
describe("Pay Riders — a batch reads as a batch, and the code is behind a tap", () => {
  const inBatch = (over: Partial<VendorPendingCodItem> = {}) =>
    onlineFeeRow({
      settlementRequested: true,
      pinEventId: "pin-77",
      settlementPin: "48213",
      settlementType: "batch",
      settlementPinExpiresAt: new Date(Date.now() + 95_000).toISOString(),
      riderId: "r1",
      riderName: "Bilal Ahmed",
      ...over,
    } as Partial<VendorPendingCodItem>);

  it("⭐ the code is HIDDEN until the vendor taps for it", () => {
    renderPayRiders([
      inBatch({ id: "a", orderNumber: "KHI-A", amountDue: 190 }),
      inBatch({ id: "b", orderNumber: "KHI-B", amountDue: 220 }),
    ]);

    // Nothing to read off a passing glance.
    expect(pinDigits()).toEqual([]);
    const reveal = screen.getByRole("button", { name: /show code/i });

    // …but the clock is already visible, so the vendor knows what they are
    // about to commit to.
    // No trailing \b: textContent concatenates with no whitespace, so the
    // countdown reads "Expires in 1:34Show code" and a word boundary after
    // the digits never exists.
    expect(/\d{1,2}:\d{2}/.test(renderedText())).toBe(true);

    fireEvent.click(reveal);
    expect(pinDigits()).toEqual(["4", "8", "2", "1", "3"]);

    // And it can be put away again once the rider has it.
    fireEvent.click(screen.getByRole("button", { name: /hide code/i }));
    expect(pinDigits()).toEqual([]);
  });

  it("⭐ names it as a batch and says how many fares the one code closes", () => {
    renderPayRiders([
      inBatch({ id: "a", orderNumber: "KHI-A", amountDue: 190 }),
      inBatch({ id: "b", orderNumber: "KHI-B", amountDue: 220 }),
    ]);

    expect(screen.getByText(filled("batchBadge", { count: "2" }))).toBeInTheDocument();
    expect(screen.getByText(filled("batchRequested", { count: "2" }))).toBeInTheDocument();
    // The rider it belongs to, and the one figure handed over: 190+220.
    expect(screen.getByText(/Bilal Ahmed/)).toBeInTheDocument();
    expect(screen.getAllByText(/410/).length).toBeGreaterThan(0);
  });

  it("a single-order code is NOT dressed up as a batch", () => {
    renderPayRiders([inBatch({ id: "a", orderNumber: "KHI-A", settlementType: "single" })]);
    expect(screen.queryByText(filled("batchBadge", { count: "1" }))).not.toBeInTheDocument();
    // …but it is still a code the vendor can read out.
    expect(screen.getByRole("button", { name: /show code/i })).toBeInTheDocument();
  });

  it("⭐ trusts settlementType over the row count", () => {
    // A batch the rider opened over two orders, one of which has since left
    // this page. Counting rows would call it a single; the server says batch.
    renderPayRiders([inBatch({ id: "a", orderNumber: "KHI-A" })]);
    expect(screen.getByText(filled("batchBadge", { count: "1" }))).toBeInTheDocument();
  });

  it("⭐ offers NO reveal for an admin-issued code the vendor cannot read", () => {
    // The rider chose "settle with admin": the PIN was issued to the ADMIN, so
    // vendor.service.js sends settlementPin: null on purpose and every
    // read-back route 403s the vendor. A "Show code" button here could only
    // ever reveal nothing.
    renderPayRiders([
      inBatch({ id: "a", orderNumber: "KHI-A", settlementPin: null, pinEventId: "pin-77" }),
    ]);
    expect(screen.queryByRole("button", { name: /show code/i })).not.toBeInTheDocument();
    expect(pinDigits()).toEqual([]);
  });

  it("⭐ a live batch card and an untouched row coexist, neither selectable", () => {
    // The two surfaces still live side by side — a live code collapses into
    // the collecting card, an untouched fee keeps its per-rider "Pay all".
    // What is gone is the selection that used to sit between them.
    renderPayRiders([
      inBatch({ id: "a", orderNumber: "KHI-A" }),
      onlineFeeRow({ id: "z", orderNumber: "KHI-Z", riderId: "r1", riderName: "Bilal Ahmed" }),
    ]);

    expect(screen.getByRole("button", { name: /show code/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /pay all/i })).toBeInTheDocument();
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
  });
});
