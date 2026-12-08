// Date-range query params vs backends that apply them as instants.
//
// THE BUG THIS PINS: the settlement-history presets and the chat filter bar
// sent bare YYYY-MM-DD values. Every consumer applies them with
// `new Date(param)` and >= / <= (settlement.service.js applyListFilters,
// chat.service.js listConversations) — so `dateTo` cut the range at MIDNIGHT
// UTC of the chosen day (excluding the day itself after 05:00 PKT), and the
// history "Day" preset, which sets dateFrom === dateTo, produced
// `>= midnight AND <= the same midnight`: an empty window that matches only a
// row stamped at exactly 00:00:00.000Z. The tab simply rendered empty, in any
// timezone, with no error anywhere.
//
// The helper sends the day's boundary instants instead. The simulation below
// applies the params exactly as the backend does, so the old-vs-new outcome is
// asserted directly.
//
// WHICH DAY: the boundaries are the ASIA/KARACHI day, not the browser's. The
// business day is a Pakistan day, so an admin on a UTC machine must filter the
// same window a vendor on a PKT phone sees. Every expectation below is written
// against absolute instants (explicit `+05:00` / `Z` offsets) rather than
// `new Date(y, m, d)`, so this suite asserts the same thing on a UTC CI runner
// as it does on a PKT laptop — which is exactly the property the old version
// lacked: it asserted `start.getHours() === 0`, true only where the runner's
// zone happened to be PKT.

// settlement-history.tsx is a client component; next-intl's ESM chain (via
// use-intl) doesn't survive the jest transform, so mock it exactly as
// settlement-history-contract.test.ts does. `presetRange` is pure — the mock
// only exists to let the module load.
jest.mock("next-intl", () => ({
  __esModule: true,
  useTranslations: () => {
    const t = (key: string) => key;
    t.has = () => true;
    return t;
  },
}));

import { localDayStart, localDayEnd, localDayRangeParams } from "@/lib/dates/local-day-range";
import { tenantDayEndIso, tenantDayStartIso } from "@/lib/dates/tenant-time";
import { presetRange } from "@/components/settlement/settlement-history";

/** Apply a date range exactly as the backend does: new Date(param), >=, <=. */
function backendIncludes(stamp: Date, dateFrom?: string, dateTo?: string): boolean {
  if (dateFrom && !(stamp.getTime() >= new Date(dateFrom).getTime())) return false;
  if (dateTo && !(stamp.getTime() <= new Date(dateTo).getTime())) return false;
  return true;
}

describe("localDayRangeParams vs instant-applying backends", () => {
  // A settlement created at 10:00 PKT on 2026-08-02 — mid-morning of the
  // filtered day, nothing exotic.
  const midMorning = new Date("2026-08-02T10:00:00+05:00");
  const day = "2026-08-02";

  it("REPRO: the bare-YMD single-day window ('Day' preset) excluded the whole day", () => {
    // Old behaviour: dateFrom === dateTo === "2026-08-02" straight onto the wire.
    expect(backendIncludes(midMorning, day, day)).toBe(false);
  });

  it("the boundary instants include the whole PKT day", () => {
    const params = localDayRangeParams(day, day);
    expect(backendIncludes(midMorning, params.dateFrom, params.dateTo)).toBe(true);
    // The first and last minutes of the PKT day are inside it…
    expect(
      backendIncludes(new Date("2026-08-02T00:00:00+05:00"), params.dateFrom, params.dateTo)
    ).toBe(true);
    expect(
      backendIncludes(new Date("2026-08-02T23:59:59+05:00"), params.dateFrom, params.dateTo)
    ).toBe(true);
    // …and the neighbouring days are still excluded.
    expect(
      backendIncludes(new Date("2026-08-01T23:59:59+05:00"), params.dateFrom, params.dateTo)
    ).toBe(false);
    expect(
      backendIncludes(new Date("2026-08-03T00:00:01+05:00"), params.dateFrom, params.dateTo)
    ).toBe(false);
  });

  it("resolves the boundaries in Asia/Karachi, not in the runner's timezone", () => {
    // PKT is UTC+05:00 (Pakistan has observed no DST since 2009), so the PKT day
    // 2026-08-02 runs from 19:00Z the previous evening to 18:59:59.999Z.
    expect(localDayStart(day)).toBe("2026-08-01T19:00:00.000Z");
    expect(localDayEnd(day)).toBe("2026-08-02T18:59:59.999Z");
  });

  it("covers the 00:00–05:00 PKT window the UTC-day version dropped", () => {
    // 02:30 PKT on the 2nd is 21:30Z on the 1st — a UTC-day window for the 2nd
    // would put this row on the previous day and hide it. This is the shift the
    // reporter saw as "timestamps out of sync".
    const earlyHours = new Date("2026-08-02T02:30:00+05:00");
    const params = localDayRangeParams(day, day);
    expect(backendIncludes(earlyHours, params.dateFrom, params.dateTo)).toBe(true);
  });

  it("month boundaries resolve through real calendar math", () => {
    const params = localDayRangeParams("2026-07-31", "2026-08-01");
    const lastOfJuly = new Date("2026-07-31T12:00:00+05:00");
    const firstOfAug = new Date("2026-08-01T12:00:00+05:00");
    expect(backendIncludes(lastOfJuly, params.dateFrom, params.dateTo)).toBe(true);
    expect(backendIncludes(firstOfAug, params.dateFrom, params.dateTo)).toBe(true);
    expect(
      backendIncludes(new Date("2026-08-02T00:30:00+05:00"), params.dateFrom, params.dateTo)
    ).toBe(false);
  });

  it("passes non-YMD values through untouched and omits blanks", () => {
    const iso = "2026-08-02T05:00:00.000Z";
    expect(localDayStart(iso)).toBe(iso); // already an instant — no double conversion
    expect(localDayEnd(undefined)).toBeUndefined();
    expect(localDayRangeParams("", "")).toEqual({});
    expect(localDayRangeParams("2026-08-02", undefined)).toEqual({
      dateFrom: localDayStart("2026-08-02"),
    });
  });
});

// ─── The same bug, at a differently-named pair of params ─────────────────────
//
// The sweep above only ever looked for `dateFrom`/`dateTo`. Vendor analytics
// calls them `from`/`to` and was therefore missed: the page sent bare
// YYYY-MM-DD, and vendorAnalytics.service.js applies them as instants
// (`o."createdAt" >= :from AND o."createdAt" <= :to`), so `to` cut the range at
// 05:00 PKT and the LAST DAY OF THE MONTH was silently absent from every figure
// on the screen — sales, orders, returns, new-vs-repeat — while the picker
// still showed the correct end date.

describe("vendor analytics from/to (the same contract, different param names)", () => {
  const monthEnd = "2026-08-31";

  it("REPRO: the bare day string dropped the whole last day of the month", () => {
    const dinnerRush = new Date("2026-08-31T18:00:00+05:00");
    expect(backendIncludes(dinnerRush, "2026-08-01", monthEnd)).toBe(false);
  });

  it("the boundary instants keep the last day's orders in the month", () => {
    // Exactly what useVendorAnalyticsSummary now puts on the wire.
    const from = tenantDayStartIso("2026-08-01");
    const to = tenantDayEndIso(monthEnd);
    expect(backendIncludes(new Date("2026-08-31T18:00:00+05:00"), from, to)).toBe(true);
    expect(backendIncludes(new Date("2026-08-31T23:59:00+05:00"), from, to)).toBe(true);
    // The first minutes of the month — the ones a UTC-day bound eats — are in.
    expect(backendIncludes(new Date("2026-08-01T00:30:00+05:00"), from, to)).toBe(true);
    // …and September is still out.
    expect(backendIncludes(new Date("2026-09-01T00:30:00+05:00"), from, to)).toBe(false);
  });
});

// ─── The day the preset PICKS, not just the bounds it brackets ───────────────
//
// `localDayRangeParams` was already correct here; what was wrong sat one step
// EARLIER. settlement-history built its preset days out of a browser `Date`
// (`d.getFullYear()/getMonth()/getDate()`, then `from.setDate(... - 6)`), so
// between 00:00 and 05:00 PKT on a non-PKT machine the helper faithfully
// bracketed the WRONG PKT day. Both passes agreed with each other and both were
// a day behind the vendor reading the same screen — which is why it survived a
// sweep that only checked what went on the wire.
//
// Asserted against an absolute instant, so this holds on a UTC CI runner, a PKT
// laptop and a US one alike.

describe("settlement-history presets resolve the PKT day", () => {
  // 20:30Z on the 2nd is 01:30 PKT on the 3rd: PKT has already rolled over,
  // UTC and every zone west of it has not. The old browser-day version returned
  // 2026-08-02 here on a UTC runner.
  const earlyPkt = new Date("2026-08-02T20:30:00Z");

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(earlyPkt);
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it("'day' brackets the PKT day, not the browser's", () => {
    const { dateFrom, dateTo } = presetRange("day");
    expect(dateFrom).toBe("2026-08-03");
    expect(dateTo).toBe("2026-08-03");

    // End to end: an order stamped an hour ago must land inside the window the
    // wire actually carries.
    const params = localDayRangeParams(dateFrom, dateTo);
    expect(backendIncludes(new Date("2026-08-03T00:30:00+05:00"), params.dateFrom, params.dateTo)) //
      .toBe(true);
  });

  it("'week' is 7 PKT days inclusive of today, across a month boundary", () => {
    expect(presetRange("week")).toEqual({ dateFrom: "2026-07-28", dateTo: "2026-08-03" });
  });

  it("'month' is 30 PKT days inclusive of today", () => {
    expect(presetRange("month")).toEqual({ dateFrom: "2026-07-05", dateTo: "2026-08-03" });
  });

  it("'all' stays unbounded", () => {
    expect(presetRange("all")).toEqual({});
  });
});
