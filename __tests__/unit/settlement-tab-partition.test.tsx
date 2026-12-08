// ─── "Individual" means ONE ORDER, and "Batch" means more than one ──────────
//
// REPORTED: a rider applies for an individual settlement and the admin can
// only find it under Batch.
//
// TWO FAULTS, one on each tab.
//
// 1. settlement.service.js picks the purpose as
//      settleTo === 'admin' ? 'settle_with_admin'
//                           : (orderIds.length === 1 ? 'settle_per_order'
//                                                    : 'settle_bulk')
//    so settleTo WINS over the order count. A rider settling ONE order with
//    the ADMIN mints `settle_with_admin`, never `settle_per_order`. The
//    Individual tab read GET /settlement/per-order with its default filter
//    (`purpose = 'settle_per_order'`), so that settlement was excluded
//    structurally — no filter the admin could clear would reveal it.
//
// 2. GET /settlement applies NO purpose filter at all. The Batch tab listed
//    every active PIN, singles included, under a heading that says Batch. So
//    the row the Individual tab was missing turned up there instead.
//
// The partition is now on `orderCount`, the server's own count of covered
// orders — not a purpose whitelist, which would need re-editing every time a
// purpose is added.

import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";

import type { SettlementListItem, SettlementPerOrderItem } from "@/hooks/use-foodgo";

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
  usePathname: () => "/en/admin/settlements",
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }),
}));

const mockPerOrder = jest.fn();
const mockSettlements = jest.fn();
jest.mock("@/hooks/use-foodgo", () => ({
  __esModule: true,
  useSettlements: (...a: unknown[]) => mockSettlements(...a),
  useSettlementsPerOrder: (...a: unknown[]) => mockPerOrder(...a),
  useVendorsList: () => ({ data: { items: [] } }),
  useRevealPerOrderPin: () => ({ mutate: jest.fn(), isPending: false }),
  useRevealPin: () => ({ mutate: jest.fn(), isPending: false }),
}));

jest.mock("@/components/settlement/settlement-history", () => ({
  __esModule: true,
  SettlementHistory: () => <div data-testid="history-tab" />,
}));

import AdminSettlementsPage from "@/app/[locale]/admin/settlements/page";

// ── fixtures ────────────────────────────────────────────────────────────────

/** A row as GET /settlement/per-order returns it with `purposes=all`. */
function perOrder(over: Partial<SettlementPerOrderItem> = {}): SettlementPerOrderItem {
  return {
    pinEventId: "pe-1",
    purpose: "settle_per_order",
    settleTo: "vendor",
    status: "issued",
    expiresAt: new Date(Date.now() + 95_000).toISOString(),
    total: "1350",
    orderCount: 1,
    orderId: "o1",
    orderNumber: "KHI-SINGLE",
    riderName: "Bilal Ahmed",
    vendorName: "Pizza Co",
    pinMasked: false,
    ...over,
  } as SettlementPerOrderItem;
}

function listed(over: Partial<SettlementListItem> = {}): SettlementListItem {
  return {
    pinEventId: "pe-9",
    purpose: "settle_bulk",
    settleTo: "vendor",
    status: "issued",
    expiresAt: new Date(Date.now() + 95_000).toISOString(),
    total: "2700",
    orderCount: 2,
    riderName: "Bilal Ahmed",
    vendorName: "Pizza Co",
    ...over,
  } as SettlementListItem;
}

function renderPage() {
  const params = Object.assign(Promise.resolve({ locale: "en" }), {
    status: "fulfilled",
    value: { locale: "en" },
  });
  render(<AdminSettlementsPage params={params as Promise<{ locale: string }>} />);
}

function openTab(name: RegExp) {
  const trigger = screen.getByRole("tab", { name });
  // Radix activates on mouseDown, not click.
  fireEvent.mouseDown(trigger);
  fireEvent.click(trigger);
  expect(trigger).toHaveAttribute("data-state", "active");
}

beforeEach(() => {
  jest.clearAllMocks();
  mockPerOrder.mockReturnValue({ data: { items: [], count: 0 }, isLoading: false, isError: false });
  mockSettlements.mockReturnValue({
    data: { items: [], count: 0 },
    isLoading: false,
    isError: false,
  });
});

describe("Individual tab carries every SINGLE-order settlement", () => {
  it("⭐ asks the endpoint to widen past its settle_per_order default", () => {
    renderPage();
    openTab(/individual/i);

    // Without purposes:"all" the endpoint hard-filters settle_per_order and a
    // single-order settle_with_admin can never arrive.
    const filters = mockPerOrder.mock.calls.at(-1)?.[2] as Record<string, unknown>;
    expect(filters).toMatchObject({ purposes: "all" });
  });

  it("⭐ lists a rider settling ONE order with the ADMIN", () => {
    // The exact row that was invisible: settleTo admin beats the order count,
    // so its purpose is settle_with_admin.
    mockPerOrder.mockReturnValue({
      data: {
        items: [
          perOrder({
            pinEventId: "pe-admin",
            purpose: "settle_with_admin",
            settleTo: "admin",
            orderNumber: "KHI-WITH-ADMIN",
            vendorName: null,
          }),
        ],
        count: 1,
      },
      isLoading: false,
      isError: false,
    });
    renderPage();
    openTab(/individual/i);

    expect(screen.getByText("KHI-WITH-ADMIN")).toBeInTheDocument();
  });

  it("⭐ says WHO each settlement is with", () => {
    // The tab now carries both populations, so "with the vendor" can no longer
    // be implied — who it settles with decides who must act.
    mockPerOrder.mockReturnValue({
      data: {
        items: [
          perOrder({ pinEventId: "a", orderNumber: "KHI-A", settleTo: "vendor" }),
          perOrder({
            pinEventId: "b",
            orderNumber: "KHI-B",
            settleTo: "admin",
            purpose: "settle_with_admin",
          }),
        ],
        count: 2,
      },
      isLoading: false,
      isError: false,
    });
    renderPage();
    openTab(/individual/i);

    // Scoped to the TABLE: the filter bar carries a "Vendor" label of its own,
    // and the badge copy is just "Vendor" / "Admin".
    const rowText = (orderNumber: string) => {
      const cell = screen.getByText(orderNumber);
      return cell.closest("tr")?.textContent ?? "";
    };
    expect(rowText("KHI-A")).toContain("Vendor");
    expect(rowText("KHI-B")).toContain("Admin");
    // …and they are genuinely different, not the same label twice.
    expect(rowText("KHI-A")).not.toContain("Admin");
  });

  it("⭐ drops the multi-order rows the widening pulls in", () => {
    // purposes:"all" also returns settle_bulk and pick_and_pay. A batch in the
    // Individual tab is the mirror image of the reported bug.
    mockPerOrder.mockReturnValue({
      data: {
        items: [
          perOrder({ pinEventId: "single", orderNumber: "KHI-SINGLE" }),
          perOrder({
            pinEventId: "bulk",
            purpose: "settle_bulk",
            orderCount: 3,
            orderNumber: "KHI-BULK",
          }),
        ],
        count: 2,
      },
      isLoading: false,
      isError: false,
    });
    renderPage();
    openTab(/individual/i);

    expect(screen.getByText("KHI-SINGLE")).toBeInTheDocument();
    expect(screen.queryByText("KHI-BULK")).not.toBeInTheDocument();
  });
});

describe("Batch tab carries only actual batches", () => {
  it("⭐ hides a single-order settlement", () => {
    // GET /settlement has no purpose filter, so the single arrives here and
    // this tab used to render it — which is how an individual settlement ended
    // up visible ONLY under Batch.
    mockSettlements.mockReturnValue({
      data: {
        items: [
          listed({ pinEventId: "one", orderCount: 1, purpose: "settle_per_order", total: "1350" }),
        ],
        count: 1,
      },
      isLoading: false,
      isError: false,
    });
    renderPage();
    openTab(/batch/i);

    expect(screen.queryByText(/1,?350/)).not.toBeInTheDocument();
  });

  it("still lists a real batch", () => {
    mockSettlements.mockReturnValue({
      data: { items: [listed({ orderCount: 2, total: "2700" })], count: 1 },
      isLoading: false,
      isError: false,
    });
    renderPage();
    openTab(/batch/i);

    expect(screen.getAllByText(/2,?700/).length).toBeGreaterThan(0);
  });

  it("⭐ a single-order settlement is in exactly ONE tab, never both", () => {
    // The two tabs read different endpoints, and the same PinEvent comes back
    // from both. Before the partition it rendered twice.
    const single = { pinEventId: "dup", orderCount: 1, total: "1350" };
    mockPerOrder.mockReturnValue({
      data: { items: [perOrder({ ...single, orderNumber: "KHI-DUP" })], count: 1 },
      isLoading: false,
      isError: false,
    });
    mockSettlements.mockReturnValue({
      data: { items: [listed({ ...single, purpose: "settle_per_order" })], count: 1 },
      isLoading: false,
      isError: false,
    });

    renderPage();
    openTab(/individual/i);
    expect(screen.getByText("KHI-DUP")).toBeInTheDocument();

    openTab(/batch/i);
    expect(screen.queryByText("KHI-DUP")).not.toBeInTheDocument();
    expect(screen.queryByText(/1,?350/)).not.toBeInTheDocument();
  });
});
