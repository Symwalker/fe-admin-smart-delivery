// ─── COD settlement codes in the VENDOR portal ──────────────────────────────
//
// Two reported failures, both of them "I applied a settlement and there is no
// code anywhere":
//
//   1. BATCH TAB — "View" sent the vendor to the DASHBOARD. It pushed
//      `/{locale}/admin/settlements/{id}`, and there is no vendor
//      settlement-detail route at all (only app/[locale]/admin/settlements/
//      [id]). The role guard bounced them off the admin page. The one button
//      that looked like the way to the code was the way out of the screen.
//      Nothing needed fetching to fix it: GET /settlement already declares
//      `pin` on its LIST response for the issuing vendor.
//
//   2. INDIVIDUAL TAB — no code, ever. That tab is fed by `useVendorOrders`,
//      and `activeSettlementPin` is populated only in `vendor.getOrder` (the
//      DETAIL endpoint). `listOrders` never sets it, and the field being
//      optional on VendorOrder hid the gap, so every row arrived with it
//      undefined. The pending-COD payload DOES carry the overlay and the page
//      already fetches it, so the strip reads what is in hand.
//
// Both now show the code where the vendor already is, behind one tap.

import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";

import type { VendorPendingCodItem } from "@/hooks/use-vendor";
import type { SettlementListItem } from "@/hooks/use-foodgo";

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

// The REGRESSION is a navigation, so the spy has to be stable across renders.
const mockPush = jest.fn();
jest.mock("next/navigation", () => ({
  __esModule: true,
  usePathname: () => "/en/vendor/settlements",
  useRouter: () => ({ push: mockPush, replace: jest.fn(), back: jest.fn() }),
}));

jest.mock("@/contexts/branch-context", () => ({
  __esModule: true,
  useVendorBranchScope: () => ({ branchId: null }),
}));

// The real table is another screen's; the strip above it is what this is about.
jest.mock("@/components/settlement/pending-cods-table", () => ({
  __esModule: true,
  PendingCodsTable: () => <div data-testid="individual-tab" />,
}));
jest.mock("@/components/settlement/settlement-history", () => ({
  __esModule: true,
  SettlementHistory: () => <div data-testid="history-tab" />,
}));

const mockSettlements = jest.fn();
jest.mock("@/hooks/use-foodgo", () => ({
  __esModule: true,
  useSettlements: (...a: unknown[]) => mockSettlements(...a),
}));

const mockSettle = jest.fn();
jest.mock("@/hooks/use-vendor-fee-settlement", () => ({
  useInitiateVendorFeeSettlement: () => ({ mutate: jest.fn(), isPending: false }),
  useInitiateVendorSettlement: () => ({
    mutate: (...a: unknown[]) => mockSettle(...a),
    isPending: false,
  }),
}));

jest.mock("sonner", () => ({
  __esModule: true,
  toast: { error: jest.fn(), info: jest.fn(), success: jest.fn(), warning: jest.fn() },
  Toaster: () => null,
}));

const mockPendingCods = jest.fn();
jest.mock("@/hooks/use-vendor", () => ({
  __esModule: true,
  useVendorOrders: () => ({ data: { items: [] }, isLoading: false, isError: false }),
  useVendorPendingPickAndPay: () => ({ data: [], isLoading: false, isError: false }),
  useVendorPendingCods: (...a: unknown[]) => mockPendingCods(...a),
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

// ── fixtures ────────────────────────────────────────────────────────────────

/** A pending COD row: the rider is holding this vendor's cash. */
function codRow(over: Partial<VendorPendingCodItem> = {}): VendorPendingCodItem {
  return {
    id: "o1",
    orderNumber: "KHI-700",
    vendorOrderNo: null,
    batchId: null,
    riderId: "r1",
    status: "delivered",
    deliveredAt: "2026-10-06T09:30:00.000Z",
    // NOT vendor_direct: plain cash the rider owes the vendor.
    settlementMode: "cash",
    paymentType: "cod",
    feeReason: null,
    riderFeeOwed: false,
    riderFeeAmount: 0,
    riderFeeSettledAt: null,
    direction: "rider_to_vendor",
    codCollectedAt: "2026-10-06T09:35:00.000Z",
    codAmount: 1350,
    amountDue: 1350,
    payableToVendor: 1350,
    deliveryCharge: 150,
    orderTotal: 1500,
    customerName: "Ayesha Khan",
    customerPhone: "03001234567",
    customerAddress: "Gulshan-e-Iqbal",
    riderName: "Bilal Ahmed",
    riderPhone: "03007654321",
    settlementRequested: false,
    settlementPin: null,
    pinEventId: null,
    settlementType: null,
    ...over,
  } as VendorPendingCodItem;
}

/** The same row with a live code on it. */
const codCollecting = (over: Partial<VendorPendingCodItem> = {}) =>
  codRow({
    settlementRequested: true,
    pinEventId: "pin-5",
    settlementPin: "48213",
    settlementPinExpiresAt: new Date(Date.now() + 95_000).toISOString(),
    ...over,
  } as Partial<VendorPendingCodItem>);

function batchItem(over: Partial<SettlementListItem> = {}): SettlementListItem {
  return {
    pinEventId: "pe-1",
    purpose: "settle_bulk",
    settleTo: "vendor",
    status: "issued",
    expiresAt: new Date(Date.now() + 95_000).toISOString(),
    total: "2700",
    orderCount: 2,
    riderName: "Bilal Ahmed",
    vendorName: "Pizza Co",
    pin: "48213",
    orders: [
      { id: "o1", orderNumber: "KHI-A" },
      { id: "o2", orderNumber: "KHI-B" },
    ],
    ...over,
  } as SettlementListItem;
}

const pinDigits = () =>
  [...document.querySelectorAll("div[dir='ltr'] > span.h-11.w-9")].map(
    (el) => el.textContent ?? ""
  );

function renderPage() {
  const params = Object.assign(Promise.resolve({ locale: "en" }), {
    status: "fulfilled",
    value: { locale: "en" },
  });
  render(<VendorSettlementsPage params={params as Promise<{ locale: string }>} />);
}

function openTab(name: RegExp) {
  const trigger = screen.getByRole("tab", { name });
  // Radix activates on mouseDown, not click — a bare click leaves tab 1 active
  // and every assertion below would run against an empty panel.
  fireEvent.mouseDown(trigger);
  fireEvent.click(trigger);
  expect(trigger).toHaveAttribute("data-state", "active");
}

beforeEach(() => {
  jest.clearAllMocks();
  mockSettlements.mockReturnValue({ data: { items: [] }, isLoading: false, isError: false });
  mockPendingCods.mockReturnValue({ data: [], isLoading: false, isError: false });
});

// ── Batch tab ───────────────────────────────────────────────────────────────

describe("Batch tab — a rider's request the vendor decides the shape of", () => {
  // WHAT THIS REPLACED. These three tests covered a read-only table of active
  // PIN events with a "View" button — including the bug where View pushed
  // `/{locale}/admin/settlements/{id}`, an admin route the vendor's role guard
  // bounced them off, landing them on the dashboard.
  //
  // That tab is gone. History has its own tab; this one now does what the
  // app's Batch tab does: shows a rider's batch request with its orders
  // tickable, and issues ONE code for whatever the vendor actually takes. The
  // "never leave the portal" property is kept below, because it was a real bug
  // and a future rewrite could reintroduce it.

  /** A row in a rider-requested BATCH. */
  const inBatch = (over: Partial<VendorPendingCodItem> = {}) =>
    codRow({
      settlementRequested: true,
      pinEventId: "pin-batch",
      settlementType: "batch",
      settlementPin: "48213",
      settlementPinExpiresAt: new Date(Date.now() + 95_000).toISOString(),
      ...over,
    } as Partial<VendorPendingCodItem>);

  const threeOrderRequest = () => [
    inBatch({ id: "a", orderNumber: "KHI-A", codAmount: 1000, amountDue: 1000 }),
    inBatch({ id: "b", orderNumber: "KHI-B", codAmount: 1100, amountDue: 1100 }),
    inBatch({ id: "c", orderNumber: "KHI-C", codAmount: 1200, amountDue: 1200 }),
  ];

  it("⭐ shows the request with every order tickable, and NO code", () => {
    mockPendingCods.mockReturnValue({
      data: threeOrderRequest(),
      isLoading: false,
      isError: false,
    });
    renderPage();
    openTab(/batch/i);

    // All three named and ticked — "all or less", so the vendor removes what
    // they are not taking rather than building the set up from nothing.
    for (const n of ["KHI-A", "KHI-B", "KHI-C"]) {
      expect(screen.getByText(n)).toBeInTheDocument();
    }
    const boxes = screen.getAllByRole("checkbox");
    expect(boxes).toHaveLength(3);
    for (const b of boxes) expect(b).toBeChecked();

    // THE POINT: no digits until the vendor has chosen. A whole-batch code on
    // screen presents the decision as already made.
    expect(pinDigits()).toEqual([]);
  });

  it("⭐ taking FEWER sends only the ticked orders, and names the code it replaces", () => {
    mockPendingCods.mockReturnValue({
      data: threeOrderRequest(),
      isLoading: false,
      isError: false,
    });
    renderPage();
    openTab(/batch/i);

    // Untick the third — the vendor is only taking two of the three.
    fireEvent.click(screen.getAllByRole("checkbox")[2]);

    // Narrowing EXPIRES the rider's code, so it confirms first.
    fireEvent.click(screen.getByRole("button", { name: /issue code/i }));
    expect(mockSettle).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /issue the new code/i }));

    expect(mockSettle).toHaveBeenCalledTimes(1);
    const vars = mockSettle.mock.calls[0][0] as Record<string, unknown>;
    expect(vars.orderIds).toEqual(["a", "b"]);
    expect(vars.mode).toBe("cash");
    // Without this the server refuses the narrowing with
    // 409 settlement_in_flight rather than quietly expiring the rider's code.
    expect(vars.supersedePinEventId).toBe("pin-batch");
  });

  it("⭐ taking ALL of it needs no confirm — nothing is being replaced", () => {
    mockPendingCods.mockReturnValue({
      data: threeOrderRequest(),
      isLoading: false,
      isError: false,
    });
    renderPage();
    openTab(/batch/i);

    fireEvent.click(screen.getByRole("button", { name: /issue code/i }));

    expect(mockSettle).toHaveBeenCalledTimes(1);
    const vars = mockSettle.mock.calls[0][0] as Record<string, unknown>;
    expect(vars.orderIds).toEqual(["a", "b", "c"]);
  });

  it("⭐ never navigates — the old View button bounced the vendor to the dashboard", () => {
    mockPendingCods.mockReturnValue({
      data: threeOrderRequest(),
      isLoading: false,
      isError: false,
    });
    renderPage();
    openTab(/batch/i);
    fireEvent.click(screen.getByRole("button", { name: /issue code/i }));

    expect(mockPush).not.toHaveBeenCalled();
  });

  it("⭐ a SINGLE-order request is not on this tab", () => {
    // Singles belong to Individual: one order, nothing to choose. Offering
    // selection over one row would be a choice that is not a choice.
    mockPendingCods.mockReturnValue({
      data: [inBatch({ id: "s", orderNumber: "KHI-SOLO", settlementType: "single" })],
      isLoading: false,
      isError: false,
    });
    renderPage();
    openTab(/batch/i);

    expect(screen.queryByText("KHI-SOLO")).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  });

  it("⭐ a vendor_direct row never appears here — wrong direction", () => {
    // That is a fee the vendor OWES the rider. Listing it as cash to collect
    // would tell the vendor to take money they have to hand over.
    mockPendingCods.mockReturnValue({
      data: [inBatch({ id: "f", orderNumber: "KHI-FEE", settlementMode: "vendor_direct" })],
      isLoading: false,
      isError: false,
    });
    renderPage();
    openTab(/batch/i);

    expect(screen.queryByText("KHI-FEE")).not.toBeInTheDocument();
  });
});

// ── Individual tab ──────────────────────────────────────────────────────────

describe("Individual tab — a live COD code is on the tab, not one hop away", () => {
  it("⭐ shows the code for a requested COD settlement", () => {
    mockPendingCods.mockReturnValue({
      data: [codCollecting()],
      isLoading: false,
      isError: false,
    });
    renderPage();
    // Individual is the default tab.
    expect(screen.getByText(/Bilal Ahmed/)).toBeInTheDocument();
    // The VENDOR-action instruction, not the settle-with-admin one.
    expect(screen.getByText(/take the cash/i)).toBeInTheDocument();
    expect(screen.getByText("KHI-700")).toBeInTheDocument();

    expect(pinDigits()).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: /show code/i }));
    expect(pinDigits()).toEqual(["4", "8", "2", "1", "3"]);
  });

  it("⭐ groups a batch into ONE code, not one card per order", () => {
    mockPendingCods.mockReturnValue({
      data: [
        codCollecting({ id: "a", orderNumber: "KHI-A", amountDue: 1350 }),
        codCollecting({ id: "b", orderNumber: "KHI-B", amountDue: 1350 }),
      ],
      isLoading: false,
      isError: false,
    });
    renderPage();

    expect(screen.getAllByRole("button", { name: /show code/i })).toHaveLength(1);
    // The group total the rider is handing over: 2700.
    expect(screen.getAllByText(/2,?700/).length).toBeGreaterThan(0);
  });

  it("⭐ leaves vendor_direct rows to the Pay Riders tab", () => {
    // Opposite direction — the vendor owes the RIDER a fee. Showing it here
    // would tell the vendor to take cash they actually have to hand over.
    mockPendingCods.mockReturnValue({
      data: [codCollecting({ settlementMode: "vendor_direct", feeReason: "online_prepaid" })],
      isLoading: false,
      isError: false,
    });
    renderPage();
    expect(screen.queryByText(/take the cash/i)).not.toBeInTheDocument();
  });

  it("a row with no settlement requested shows no code strip", () => {
    mockPendingCods.mockReturnValue({
      data: [codRow()],
      isLoading: false,
      isError: false,
    });
    renderPage();
    expect(screen.queryByRole("button", { name: /show code/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/take the cash/i)).not.toBeInTheDocument();
  });
});

describe("Individual tab — the COD-claim strip is for the vendor OWNER only", () => {
  beforeEach(() => {
    mockPendingCods.mockReturnValue({ data: [codRow()], isLoading: false, isError: false });
  });
  afterEach(() => {
    mockActor.role = "vendor";
    mockActor.vendorId = "v1";
    mockActor.isSubUser = false;
  });

  it("mounts for the owner", () => {
    renderPage();
    expect(screen.getByTestId("cod-claim-strip")).toBeInTheDocument();
  });

  it("is absent for a sub-user — the server would 403 forbidden_role", () => {
    mockActor.role = "vendor_sub";
    mockActor.isSubUser = true;
    renderPage();
    expect(screen.queryByTestId("cod-claim-strip")).not.toBeInTheDocument();
  });
});
