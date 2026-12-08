// lib/dates/tenant-time.ts
//
// ─── THE SINGLE ADMIN OWNER for the tenant timezone ──────────────────────────
//
// Peers (change all three in one PR — see field-contracts.md at the workspace
// root for the registry):
//   • foodgo-backend    → src/helpers/tenantTime.helper.js
//   • flutter-boiler…   → lib/services/tenant_time.dart
//
// WHY THIS EXISTS
//
// The database stores instants in UTC and keeps doing so — nothing here changes
// what is STORED. The bug was purely on the way OUT: ~40 screens rendered an
// instant with a bare `toLocaleString()` / `toLocaleDateString()` /
// `toLocaleTimeString()`, which formats in the VIEWER'S BROWSER zone. An admin
// on a laptop set to UTC and a vendor on a phone set to PKT therefore printed
// two different clock faces for one and the same instant, which is exactly the
// "timestamps are not synchronised across Admin / Rider / Vendor" report.
//
// The business day is a PAKISTAN day, not the viewer's day, so the zone is
// pinned here rather than left to the runtime. Every date render in this app
// goes through `formatTenant*` and nothing re-declares "Asia/Karachi".
//
// WHAT THIS DELIBERATELY DOES NOT DO
//
//   • It does not touch DURATIONS. A duration is the difference between two
//     instants and is timezone-independent by construction — converting both
//     ends to PKT shifts both by the same amount and cancels exactly. If a
//     duration value moves after this change, something re-parsed a UTC instant
//     as a PKT wall-clock and the change is a regression, not a fix.
//   • It does not pin the LOCALE. Only the zone was wrong; each call site keeps
//     whatever locale it passed before (`locale` in the options, or the runtime
//     default when it passed none), so Urdu / Arabic keep their own numerals and
//     month names.
//   • It does not touch calendar-widget dates (`components/ui/calendar.tsx`,
//     `components/form/fields/date-input.tsx`). Those render a calendar DAY, not
//     an instant; forcing a zone on them would shift the highlighted day.
//   • It does not touch numeric `.toLocaleString()` (money / counts). Those are
//     number formatting and have nothing to do with time.
//
// No dependency is added — this is `Intl.DateTimeFormat` only. `date-fns` is in
// the tree but `date-fns-tz` is not, and one zone constant does not justify it.

/** IANA zone the whole product's business day is expressed in. */
export const TENANT_TZ = "Asia/Karachi";

/**
 * Phase-2 seam: today every tenant is Pakistan, so this returns the constant.
 * Call sites go through the function anyway, so a per-tenant timezone column
 * becomes a change to this one body instead of a grep across the app.
 */
export function resolveTenantTz(_tenantId?: string | null): string {
  return TENANT_TZ;
}

/** Anything a screen realistically holds for an instant. */
export type DateInput = Date | string | number | null | undefined;

export type TenantFormatOptions = Omit<Intl.DateTimeFormatOptions, "timeZone"> & {
  /** BCP-47 tag(s). Omitted = the runtime default, matching the old call sites. */
  locale?: string | string[];
  /** Rendered when the value is absent or unparseable. */
  fallback?: string;
};

/** What an absent / unparseable instant renders as — the app's existing dash. */
const FALLBACK = "—";

const YMD = /^(\d{4})-(\d{2})-(\d{2})$/;

// ─── Instant ⇄ PKT wall-clock ────────────────────────────────────────────────
//
// Pakistan has observed no DST since 2009, so the offset is a flat +05:00 today.
// It is still derived from the zone database rather than hardcoded, because a
// hardcoded +5 is the kind of shortcut nobody revisits if the rule ever changes.

const OFFSET_OPTIONS: Intl.DateTimeFormatOptions = {
  timeZone: TENANT_TZ,
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
};

let offsetFormatter: Intl.DateTimeFormat | undefined;

function partsAt(ms: number): Record<string, number> {
  offsetFormatter ??= new Intl.DateTimeFormat("en-US", OFFSET_OPTIONS);
  const out: Record<string, number> = {};
  for (const part of offsetFormatter.formatToParts(new Date(ms))) {
    if (part.type !== "literal") out[part.type] = Number(part.value);
  }
  return out;
}

/** Offset of the tenant zone at a given instant, in ms (+5h ⇒ 18_000_000). */
function tenantOffsetMs(ms: number): number {
  const p = partsAt(ms);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  // `asUtc` carries no milliseconds, so compare against the truncated instant.
  return asUtc - Math.floor(ms / 1000) * 1000;
}

/**
 * The UTC instant at which the tenant zone's clock reads the given wall-clock.
 * Two passes so a future DST rule resolves correctly: the first offset is read
 * at the naive guess, the second at the corrected instant.
 */
function tenantWallClockToMs(
  y: number,
  month: number,
  d: number,
  h: number,
  min: number,
  s: number,
  msec: number
): number {
  const guess = Date.UTC(y, month - 1, d, h, min, s, msec);
  const first = guess - tenantOffsetMs(guess);
  const second = guess - tenantOffsetMs(first);
  return second;
}

function toDate(value: DateInput): Date | null {
  if (value === null || value === undefined || value === "") return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

// ─── Formatting ──────────────────────────────────────────────────────────────
//
// Defaults reproduce the component sets `toLocaleString` / `toLocaleDateString`
// / `toLocaleTimeString` pick when given no options, so every swept call site
// renders exactly what it did before EXCEPT for the zone.

const DATE_DEFAULTS: Intl.DateTimeFormatOptions = {
  year: "numeric",
  month: "numeric",
  day: "numeric",
};

const TIME_DEFAULTS: Intl.DateTimeFormatOptions = {
  hour: "numeric",
  minute: "numeric",
  second: "numeric",
};

/**
 * Options that SELECT which fields appear. If a caller names any of these, its
 * choice replaces the defaults wholesale — merging them would resurrect fields
 * the caller deliberately dropped. Everything else (`hour12`, `numberingSystem`,
 * …) only tunes the rendering and merges on top.
 */
const COMPONENT_KEYS = [
  "dateStyle",
  "timeStyle",
  "weekday",
  "era",
  "year",
  "month",
  "day",
  "dayPeriod",
  "hour",
  "minute",
  "second",
  "fractionalSecondDigits",
  "timeZoneName",
] as const;

// Building an Intl.DateTimeFormat per table row is measurably slow, so they are
// memoised on locale + options.
const formatterCache = new Map<string, Intl.DateTimeFormat>();

function getFormatter(
  locale: string | string[] | undefined,
  options: Intl.DateTimeFormatOptions
): Intl.DateTimeFormat {
  const key = `${Array.isArray(locale) ? locale.join(",") : (locale ?? "")}|${JSON.stringify(options)}`;
  let f = formatterCache.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat(locale, options);
    formatterCache.set(key, f);
  }
  return f;
}

function render(
  value: DateInput,
  defaults: Intl.DateTimeFormatOptions,
  opts: TenantFormatOptions | undefined
): string {
  const { locale, fallback = FALLBACK, ...rest } = opts ?? {};
  const d = toDate(value);
  if (!d) return fallback;
  const named = COMPONENT_KEYS.some((k) => rest[k] !== undefined);
  // `timeZone` goes last so no caller can accidentally un-pin it.
  return getFormatter(locale, {
    ...(named ? {} : defaults),
    ...rest,
    timeZone: TENANT_TZ,
  }).format(d);
}

/** Date + time of an instant, in PKT. Drop-in for `new Date(x).toLocaleString()`. */
export function formatTenantDateTime(value: DateInput, opts?: TenantFormatOptions): string {
  return render(value, { ...DATE_DEFAULTS, ...TIME_DEFAULTS }, opts);
}

/** Calendar date of an instant, in PKT. Drop-in for `.toLocaleDateString()`. */
export function formatTenantDate(value: DateInput, opts?: TenantFormatOptions): string {
  return render(value, DATE_DEFAULTS, opts);
}

/** Clock time of an instant, in PKT. Drop-in for `.toLocaleTimeString()`. */
export function formatTenantTime(value: DateInput, opts?: TenantFormatOptions): string {
  return render(value, TIME_DEFAULTS, opts);
}

// ─── Day boundaries ──────────────────────────────────────────────────────────
//
// `<input type="date">` yields a bare YYYY-MM-DD. It names a PKT calendar day,
// and every backend consumer applies a range param as an INSTANT — so the day
// has to be turned into the pair of instants that bracket it in PKT.

/** Epoch ms of 00:00:00.000 PKT on a YYYY-MM-DD day; `null` if not a YMD. */
export function tenantDayStartMs(ymd: string | undefined | null): number | null {
  const m = ymd ? YMD.exec(ymd) : null;
  if (!m) return null;
  return tenantWallClockToMs(Number(m[1]), Number(m[2]), Number(m[3]), 0, 0, 0, 0);
}

/** Epoch ms of 23:59:59.999 PKT on a YYYY-MM-DD day; `null` if not a YMD. */
export function tenantDayEndMs(ymd: string | undefined | null): number | null {
  const m = ymd ? YMD.exec(ymd) : null;
  if (!m) return null;
  return tenantWallClockToMs(Number(m[1]), Number(m[2]), Number(m[3]), 23, 59, 59, 999);
}

/**
 * ISO instant of the PKT start of a YYYY-MM-DD day.
 * Anything that is not a bare YYYY-MM-DD (already an instant, empty, garbage)
 * passes through untouched, so double-conversion is impossible.
 */
export function tenantDayStartIso(ymd: string | undefined): string | undefined {
  const ms = tenantDayStartMs(ymd);
  return ms === null ? ymd || undefined : new Date(ms).toISOString();
}

/** ISO instant of the PKT end (23:59:59.999) of a YYYY-MM-DD day. */
export function tenantDayEndIso(ymd: string | undefined): string | undefined {
  const ms = tenantDayEndMs(ymd);
  return ms === null ? ymd || undefined : new Date(ms).toISOString();
}

/**
 * The PKT calendar day an instant falls on, as YYYY-MM-DD.
 *
 * This is the read-side counterpart of `tenantDayStartMs`: it answers "which
 * business day is this timestamp on", which is NOT the same question as
 * `d.getFullYear()/getMonth()/getDate()` (the viewer's day) or
 * `d.toISOString().slice(0, 10)` (the UTC day). Between 00:00 and 05:00 PKT the
 * UTC day is still yesterday, and on a browser west of Karachi the local day can
 * be yesterday for most of the working afternoon.
 */
export function tenantYmd(value: DateInput = new Date()): string {
  const d = toDate(value) ?? new Date();
  const p = partsAt(d.getTime());
  return `${String(p.year).padStart(4, "0")}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

/** Today's PKT calendar day as YYYY-MM-DD — what an `<input type="date">` wants. */
export function tenantTodayYmd(at: DateInput = new Date()): string {
  return tenantYmd(at);
}

/** The PKT calendar MONTH an instant falls in, as YYYY-MM. */
export function tenantYearMonth(value: DateInput = new Date()): string {
  return tenantYmd(value).slice(0, 7);
}

// ─── Day arithmetic on a PKT day ─────────────────────────────────────────────
//
// Presets like "last 7 days" and "this month" used to walk a browser `Date`
// (`from.setDate(from.getDate() - 6)`) and then stringify it, which is the
// viewer's calendar, not the tenant's. Doing the arithmetic on the YMD itself
// keeps the whole computation inside the PKT calendar; the helpers below are the
// only sanctioned way to move a day.
//
// The arithmetic runs in UTC on purpose. A UTC day is exactly 24 h with no DST
// rule anywhere, so `Date.UTC` normalises month/year rollover exactly, and the
// result is read straight back out with `getUTC*` — it is never re-interpreted
// in any zone, so no offset can shift the answer by a day.

/** Move a YYYY-MM-DD day by whole days, staying in the tenant's calendar. */
export function addTenantDays(ymd: string, days: number): string {
  const m = YMD.exec(ymd);
  if (!m) return ymd;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + days));
  return ymdFromUtc(d);
}

/**
 * First and last day of the PKT calendar month that a YYYY-MM-DD day sits in.
 * `to` is the real last day (28/29/30/31) — `Date.UTC(y, m + 1, 0)` rolls back
 * one day from the first of the next month, so February and leap years are
 * handled by the calendar rather than by a table.
 */
export function tenantMonthBoundsYmd(ymd: string): { from: string; to: string } {
  const m = YMD.exec(ymd);
  if (!m) return { from: ymd, to: ymd };
  const year = Number(m[1]);
  const month = Number(m[2]);
  return {
    from: ymdFromUtc(new Date(Date.UTC(year, month - 1, 1))),
    to: ymdFromUtc(new Date(Date.UTC(year, month, 0))),
  };
}

function ymdFromUtc(d: Date): string {
  return `${String(d.getUTCFullYear()).padStart(4, "0")}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}
