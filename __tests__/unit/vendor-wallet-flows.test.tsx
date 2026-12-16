// normal_wallet flow cards — COD received / delivery fees deducted, each with
// its own date range.
import React from "react";
import { render, screen } from "@testing-library/react";
import { FLOW_PRESETS, isValidRange, presetRange } from "@/lib/wallet/flow-range";

jest.mock("next-intl", () => {
  const messages = { vendor: require("@/i18n/messages/en/vendor").default };
  const get = (o: unknown, p: string): unknown =>
    p
      .split(".")
      .reduce<unknown>((a, k) => (a == null ? undefined : (a as Record<string, unknown>)[k]), o);
  return {
    __esModule: true,
    useTranslations: (ns: string) => (key: string, v?: Record<string, unknown>) => {
      const s = get(get(messages, ns), key);
      if (typeof s !== "string") return key;
      return v && "count" in v ? `${v.count} orders` : s;
    },
  };
});

const flowsCalls: unknown[][] = [];
jest.mock("@/hooks/use-vendor-wallet", () => ({
  __esModule: true,
  useVendorWalletFlows: (...args: unknown[]) => {
    flowsCalls.push(args);
    return {
      data: { codIn: { amount: 1550, orders: 3 }, feesOut: { amount: 350, orders: 3 } },
      isLoading: false,
      isError: false,
    };
  },
}));

import { WalletFlowCard } from "@/app/[locale]/vendor/wallet/components/wallet-flow-card";

describe("presetRange", () => {
  const today = "2026-10-28";
  it("maps every preset to tenant-local inclusive days", () => {
    expect(presetRange("all", today)).toEqual({ from: null, to: null });
    expect(presetRange("today", today)).toEqual({ from: today, to: today });
    expect(presetRange("last7", today)).toEqual({ from: "2026-10-22", to: today });
    expect(presetRange("thisMonth", today)).toEqual({ from: "2026-10-01", to: today });
    expect(presetRange("lastMonth", today)).toEqual({ from: "2026-09-01", to: "2026-09-30" });
  });
  it("last month across a year boundary", () => {
    expect(presetRange("lastMonth", "2026-01-15")).toEqual({
      from: "2025-12-01",
      to: "2025-12-31",
    });
  });
  it("a reversed custom range is invalid", () => {
    expect(isValidRange({ from: "2026-10-05", to: "2026-10-01" })).toBe(false);
    expect(isValidRange({ from: "2026-10-01", to: null })).toBe(true);
  });
});

describe("WalletFlowCard", () => {
  it.each([
    ["codIn", "COD received", "1,550"],
    ["feesOut", "Delivery fees deducted", "350"],
  ] as const)("%s shows its own total", (kind, label, amount) => {
    render(<WalletFlowCard kind={kind} branchId={null} locale="en" currency="PKR" />);
    const card = screen.getByTestId(`wallet-flow-${kind}`);
    expect(card).toHaveTextContent(label);
    expect(card).toHaveTextContent(amount);
    expect(card).toHaveTextContent("3 orders");
  });

  it("defaults to this month", () => {
    flowsCalls.length = 0;
    render(<WalletFlowCard kind="codIn" branchId="b1" locale="en" currency="PKR" />);
    const [branchId, range] = flowsCalls[0] as [string, { from: string; to: string }];
    expect(branchId).toBe("b1");
    expect(range.from).toMatch(/-01$/);
  });
});

describe("flow copy — en/ur/ar", () => {
  const locales = {
    en: require("@/i18n/messages/en/vendor").default,
    ur: require("@/i18n/messages/ur/vendor").default,
    ar: require("@/i18n/messages/ar/vendor").default,
  };
  it.each(Object.entries(locales))("%s has every flow key", (_l, m) => {
    const f = m.wallet.flows;
    for (const k of ["codIn", "feesOut"]) {
      expect(typeof f[k].label).toBe("string");
      expect(typeof f[k].hint).toBe("string");
    }
    for (const p of FLOW_PRESETS) expect(typeof f.presets[p]).toBe("string");
    for (const k of ["orders", "rangeLabel", "from", "to", "invalidRange", "error"]) {
      expect(typeof f[k]).toBe("string");
    }
  });
});
