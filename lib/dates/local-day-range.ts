// lib/dates/local-day-range.ts
//
// Convert `<input type="date">` day strings (YYYY-MM-DD, a calendar day) into
// the ISO instants that bracket that day — what a date-range QUERY PARAM must
// carry.
//
// Why this exists (VB#1 / VB#3): the filter bars sent the bare day strings, and
// every backend consumer applies them as instants — `new Date('YYYY-MM-DD')`,
// which is midnight UTC (settlement.service.js applyListFilters,
// chat.service.js listConversations). Two consequences, both silent:
//
//   • `dateTo=2026-08-02` became `<= 2026-08-02T00:00:00Z`, i.e. the chosen
//     day was EXCLUDED after 00:00 UTC — 05:00 in Pakistan, so "to today"
//     dropped almost everything from today;
//   • a single-day window (the history view's "Day" preset sets
//     dateFrom === dateTo) became `>= midnight AND <= midnight` — an empty
//     range that matches only a row stamped at exactly 00:00:00.000Z.
//
// WHICH DAY, THOUGH. The original fix bracketed the BROWSER's local day, on the
// reasoning that the picker shows a local day. That reasoning was half right:
// the boundary instants are indeed what the wire needs, but the business day is
// a PAKISTAN day. An admin on a UTC laptop was filtering a window shifted five
// hours from the one the vendor sees on the same screen, so the two disagreed
// about which orders belong to "2026-08-02". The bounds now resolve against
// Asia/Karachi via lib/dates/tenant-time.ts — the single admin owner of the
// tenant timezone — so the server window, the client re-filter and the vendor's
// own app all describe the same day.
//
// Anything that is not a bare YYYY-MM-DD (already an instant, empty, garbage)
// passes through untouched, so double-conversion is impossible.
//
// (The `local` in these names now reads as "the tenant's local day" rather than
// "the browser's". Renaming the file would churn its importers for no behaviour
// gain, so it keeps its name and its signatures.)

import { tenantDayEndIso, tenantDayStartIso } from "@/lib/dates/tenant-time";

/** ISO instant of the PKT start (00:00:00.000) of a YYYY-MM-DD day. */
export function localDayStart(ymd: string | undefined): string | undefined {
  return tenantDayStartIso(ymd);
}

/** ISO instant of the PKT end (23:59:59.999) of a YYYY-MM-DD day. */
export function localDayEnd(ymd: string | undefined): string | undefined {
  return tenantDayEndIso(ymd);
}

/**
 * Both bounds at once, shaped for a `{ dateFrom, dateTo }` query. Blank / absent
 * values are omitted rather than sent as empty strings.
 */
export function localDayRangeParams(
  dateFrom: string | undefined,
  dateTo: string | undefined
): { dateFrom?: string; dateTo?: string } {
  const from = localDayStart(dateFrom);
  const to = localDayEnd(dateTo);
  return {
    ...(from ? { dateFrom: from } : {}),
    ...(to ? { dateTo: to } : {}),
  };
}
