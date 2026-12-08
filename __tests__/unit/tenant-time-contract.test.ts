// The tenant-timezone contract (admin side).
//
// THE BUG THIS PINS: ~40 screens rendered instants with a bare
// `toLocaleString()` / `toLocaleDateString()` / `toLocaleTimeString()`, which
// formats in the VIEWER'S BROWSER zone. One instant therefore printed two
// different clock faces on two machines, which is what the report described as
// "timestamps are not synchronised across Admin / Rider / Vendor". The business
// day is a Pakistan day, so lib/dates/tenant-time.ts pins Asia/Karachi and every
// date render goes through it.
//
// Every assertion here is written against ABSOLUTE instants (explicit `Z` /
// `+05:00`) and explicit locales, so the suite asserts the same thing on a UTC
// CI runner as on a PKT laptop. That property is the whole point: a test that
// passes only in the author's timezone cannot detect this bug class.

import {
  TENANT_TZ,
  resolveTenantTz,
  formatTenantDate,
  formatTenantDateTime,
  formatTenantTime,
  tenantDayEndIso,
  tenantDayStartIso,
  tenantTodayYmd,
  tenantYmd,
  tenantYearMonth,
  addTenantDays,
  tenantMonthBoundsYmd,
} from "@/lib/dates/tenant-time";

// 19:00Z on the 1st is 00:00 PKT on the 2nd — the seam where a browser-zone
// render and a PKT render disagree about the calendar day.
const MIDNIGHT_PKT = "2026-08-01T19:00:00.000Z";
// One millisecond earlier is still the 1st in PKT.
const JUST_BEFORE = "2026-08-01T18:59:59.999Z";

describe("tenant timezone owner", () => {
  it("is the single declaration of the tenant zone", () => {
    expect(TENANT_TZ).toBe("Asia/Karachi");
    // Phase-2 seam: per-tenant zones resolve through the function, so call sites
    // never need to change when the constant becomes a lookup.
    expect(resolveTenantTz("any-tenant")).toBe(TENANT_TZ);
  });

  it("renders an instant in PKT regardless of the runner's timezone", () => {
    // en-CA numeric dates are YYYY-MM-DD, so the calendar day is unambiguous.
    expect(formatTenantDate(MIDNIGHT_PKT, { locale: "en-CA" })).toBe("2026-08-02");
    expect(formatTenantDate(JUST_BEFORE, { locale: "en-CA" })).toBe("2026-08-01");
    expect(formatTenantTime(MIDNIGHT_PKT, { locale: "en-GB", hour12: false })).toBe("00:00:00");
    expect(formatTenantDateTime(MIDNIGHT_PKT, { locale: "en-US" })).toBe("8/2/2026, 12:00:00 AM");
  });

  it("prints ONE clock face for one instant, however the caller holds it", () => {
    // This is the reported symptom in miniature: two screens, one instant. A
    // Date, its ISO string and its epoch value must all render identically.
    const iso = "2026-08-02T09:30:00.000Z";
    const asDate = formatTenantDateTime(new Date(iso), { locale: "en-US" });
    const asString = formatTenantDateTime(iso, { locale: "en-US" });
    const asEpoch = formatTenantDateTime(new Date(iso).getTime(), { locale: "en-US" });
    expect(asString).toBe(asDate);
    expect(asEpoch).toBe(asDate);
    expect(asDate).toBe("8/2/2026, 2:30:00 PM");
  });

  it("cannot be un-pinned by a caller passing its own timeZone", () => {
    // Guards against a future call site "helpfully" re-declaring a zone.
    const sneaky = formatTenantDateTime(MIDNIGHT_PKT, {
      locale: "en-CA",
      timeZone: "UTC",
    } as Parameters<typeof formatTenantDateTime>[1]);
    expect(sneaky).toBe(formatTenantDateTime(MIDNIGHT_PKT, { locale: "en-CA" }));
  });

  it("keeps durations timezone-independent", () => {
    // The report also claimed Total Duration was wrong "because the endpoints
    // are not aligned to PKT". A duration is a difference between two instants
    // and cancels any common offset exactly — so nothing here may change one.
    // If this ever fails, someone re-parsed a UTC instant as a PKT wall-clock.
    const start = new Date("2026-08-02T02:00:00+05:00");
    const end = new Date("2026-08-02T02:45:00+05:00");
    expect(Math.round((end.getTime() - start.getTime()) / 60000)).toBe(45);
  });

  it("honours caller-named components instead of merging the defaults", () => {
    // `dateStyle` selects the whole field set; merging the numeric defaults on
    // top would throw a RangeError or resurrect fields the caller dropped.
    expect(formatTenantDate(MIDNIGHT_PKT, { locale: "en-US", dateStyle: "medium" })).toBe(
      "Aug 2, 2026"
    );
    expect(
      formatTenantTime(MIDNIGHT_PKT, {
        locale: "en-GB",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      })
    ).toBe("00:00");
  });

  it("renders a dash for absent or unparseable values", () => {
    expect(formatTenantDateTime(null)).toBe("—");
    expect(formatTenantDateTime(undefined)).toBe("—");
    expect(formatTenantDateTime("")).toBe("—");
    expect(formatTenantDateTime("not a date")).toBe("—");
    expect(formatTenantDateTime(null, { fallback: "N/A" })).toBe("N/A");
  });

  it("brackets a PKT calendar day and passes non-YMD input through", () => {
    expect(tenantDayStartIso("2026-08-02")).toBe("2026-08-01T19:00:00.000Z");
    expect(tenantDayEndIso("2026-08-02")).toBe("2026-08-02T18:59:59.999Z");
    // Already an instant / blank / garbage — untouched, so no double conversion.
    const instant = "2026-08-02T05:00:00.000Z";
    expect(tenantDayStartIso(instant)).toBe(instant);
    expect(tenantDayEndIso(instant)).toBe(instant);
    expect(tenantDayStartIso("")).toBeUndefined();
    expect(tenantDayStartIso(undefined)).toBeUndefined();
  });

  it("reports today's PKT day, not the runner's day", () => {
    expect(tenantTodayYmd(MIDNIGHT_PKT)).toBe("2026-08-02");
    expect(tenantTodayYmd(JUST_BEFORE)).toBe("2026-08-01");
    // Round-trip: the bounds of today's PKT day must contain that instant.
    const now = new Date("2026-08-02T09:30:00.000Z");
    const ymd = tenantTodayYmd(now);
    expect(new Date(tenantDayStartIso(ymd)!).getTime()).toBeLessThanOrEqual(now.getTime());
    expect(new Date(tenantDayEndIso(ymd)!).getTime()).toBeGreaterThanOrEqual(now.getTime());
  });

  it("names the PKT day and month an arbitrary instant falls in", () => {
    // The read-side counterpart of the bracketing above: "which business day is
    // this row on". At 00:00 PKT the UTC day is still yesterday, and both the
    // day and the MONTH can differ — which is how a monthly earnings card and a
    // settlement screen ended up disagreeing on the 1st.
    expect(tenantYmd(MIDNIGHT_PKT)).toBe("2026-08-02");
    expect(tenantYmd(JUST_BEFORE)).toBe("2026-08-01");
    // The month seam: 19:00Z on 31 July is already August in Karachi, so for
    // five hours the UTC month and the business month are different months.
    expect(tenantYearMonth("2026-07-31T19:00:00.000Z")).toBe("2026-08");
    expect(tenantYearMonth("2026-07-31T18:59:59.999Z")).toBe("2026-07");
  });
});

// ─── Day arithmetic ──────────────────────────────────────────────────────────
//
// Presets ("last 7 days", "this month") used to walk a browser Date and then
// stringify it. Moving the arithmetic onto the PKT day itself is the fix, and
// an off-by-one HERE is the one way this change could NARROW a settlement
// window rather than widen it — so the rollovers are pinned explicitly rather
// than left to the implementation.

describe("PKT day arithmetic", () => {
  it("moves whole days in both directions", () => {
    expect(addTenantDays("2026-08-03", -6)).toBe("2026-07-28"); // week preset
    expect(addTenantDays("2026-08-03", -29)).toBe("2026-07-05"); // month preset
    expect(addTenantDays("2026-08-03", 0)).toBe("2026-08-03");
    expect(addTenantDays("2026-08-03", 1)).toBe("2026-08-04");
  });

  it("rolls over months, years and a leap day", () => {
    expect(addTenantDays("2026-01-01", -1)).toBe("2025-12-31");
    expect(addTenantDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addTenantDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(addTenantDays("2028-03-01", -1)).toBe("2028-02-29"); // 2028 is a leap year
  });

  it("passes a non-YMD value through instead of inventing a day", () => {
    expect(addTenantDays("2026-08-02T05:00:00.000Z", -1)).toBe("2026-08-02T05:00:00.000Z");
    expect(addTenantDays("", 1)).toBe("");
  });

  it("bounds a calendar month by its real last day", () => {
    expect(tenantMonthBoundsYmd("2026-08-17")).toEqual({ from: "2026-08-01", to: "2026-08-31" });
    expect(tenantMonthBoundsYmd("2026-02-10")).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(tenantMonthBoundsYmd("2028-02-10")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
    expect(tenantMonthBoundsYmd("2026-04-30")).toEqual({ from: "2026-04-01", to: "2026-04-30" });
    // The first of the month is inside its own month, not the previous one —
    // the exact off-by-one a UTC-day derivation produced east of Greenwich.
    expect(tenantMonthBoundsYmd("2026-08-01")).toEqual({ from: "2026-08-01", to: "2026-08-31" });
  });
});
