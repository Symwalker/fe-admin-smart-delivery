// The shared admin money formatter (wallet-issues #4 / #21 / #23).
//
// WHY THIS FILE EXISTS: every wallet surface used to roll its own renderer, and
// the bugs they produced were all invisible to types — "PKR -,180" (a separator
// inserted after the minus sign), a thousands separator that appeared or
// vanished with the VIEWER's browser locale, and a hardcoded "PKR " prefix
// outside the message catalogues. These assertions pin the behaviour the single
// formatter has to keep.

import {
  DEFAULT_CURRENCY,
  formatLedgerAmount,
  formatMoney,
  formatMoneyWithCurrency,
  toMoneyNumber,
} from "@/lib/money/money";

describe("toMoneyNumber", () => {
  it("accepts the backend's 2dp strings", () => {
    expect(toMoneyNumber("1849.50")).toBe(1849.5);
    expect(toMoneyNumber(1849.5)).toBe(1849.5);
  });

  it("never yields NaN — an unopened account reads as zero, not as garbage", () => {
    expect(toMoneyNumber(null)).toBe(0);
    expect(toMoneyNumber(undefined)).toBe(0);
    expect(toMoneyNumber("")).toBe(0);
    expect(toMoneyNumber("not-a-number")).toBe(0);
  });
});

describe("formatMoney", () => {
  it("groups thousands and always shows 2 decimals", () => {
    expect(formatMoney(1234.5)).toBe("1,234.50");
    expect(formatMoney("150000")).toBe("150,000.00");
    expect(formatMoney(0)).toBe("0.00");
  });

  it("puts the minus sign BEFORE the digits — the 'PKR -,180' bug", () => {
    expect(formatMoney(-180)).toBe("-180.00");
    expect(formatMoney(-150000)).toBe("-150,000.00");
    // The exact shape that shipped broken: a separator must never follow the sign.
    expect(formatMoney(-180)).not.toContain("-,");
    expect(formatMoney(-150000)).not.toContain("-,");
  });

  it("does not round away paise", () => {
    expect(formatMoney("1849.5")).toBe("1,849.50");
    expect(formatMoney(1849.49)).toBe("1,849.49");
  });

  it("keeps Latin digits in every page language (money is rendered dir=ltr)", () => {
    for (const locale of ["en", "ur", "ar"]) {
      expect(formatMoney(1234.5, locale)).toMatch(/^[\d,.]+$/);
    }
  });

  it("falls back instead of blanking a balance on a bad locale tag", () => {
    expect(formatMoney(1234.5, "not a locale")).toBe("1,234.50");
  });
});

describe("formatMoneyWithCurrency", () => {
  it("takes the currency from the data, not from a hardcoded component string", () => {
    expect(formatMoneyWithCurrency(1234.5, "en", "PKR")).toBe("PKR 1,234.50");
    expect(formatMoneyWithCurrency(1234.5, "en", "AED")).toBe("AED 1,234.50");
  });

  it("falls back to the tenant currency when the API omits it", () => {
    expect(formatMoneyWithCurrency(10, "en", "")).toBe(`${DEFAULT_CURRENCY} 10.00`);
  });
});

describe("formatLedgerAmount", () => {
  it("signs credits and debits", () => {
    expect(formatLedgerAmount(150, "credit", "en", "PKR")).toBe("+ PKR 150.00");
    expect(formatLedgerAmount(150, "debit", "en", "PKR")).toBe("- PKR 150.00");
  });

  it("renders an 'other' row with NO sign — it is information, not a charge", () => {
    // wallet-issues #3 / #5: the vendor-direct net-zero pair and delivery.markup
    // move no vendor account. Signing them is what made a vendor believe they
    // had been charged 150 for a fee they never paid.
    expect(formatLedgerAmount(150, "other", "en", "PKR")).toBe("PKR 150.00");
    expect(formatLedgerAmount(150, null, "en", "PKR")).toBe("PKR 150.00");
  });

  it("uses the magnitude — the direction carries the sign, not the number", () => {
    expect(formatLedgerAmount(-150, "debit", "en", "PKR")).toBe("- PKR 150.00");
  });
});
