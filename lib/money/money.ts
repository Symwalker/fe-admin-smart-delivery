// lib/money/money.ts
//
// ─── THE SINGLE ADMIN OWNER for money rendering ──────────────────────────────
//
// Peers (change all of them in one PR — see field-contracts.md at the workspace
// root for the registry):
//   • flutter-boiler-plate → lib/services/money_format.dart
//   • foodgo-backend       → money is serialised as a 2dp STRING; never formatted
//
// WHY THIS EXISTS (wallet-issues #21, #4, #23)
//
// Every wallet surface rolled its own money renderer and they all disagreed:
//   • the portals used `Number(x).toLocaleString(undefined, …)` — "undefined"
//     means the BROWSER's locale, not the page's next-intl locale, so an Urdu
//     page could render Latin grouping while an Arabic one rendered Eastern
//     digits, purely by accident of the viewer's OS.
//   • the Flutter apps hand-rolled a separator loop that inserted a comma right
//     after the minus sign ("PKR -,180"), and 5 of 6 live rider wallets are
//     negative.
//   • some surfaces printed a bare number with a hardcoded "PKR " prefix
//     outside the message catalogues.
//
// One formatter per stack, and this is the admin one. Rules it fixes by
// construction:
//   • NEGATIVES  — Intl puts the sign before the digits; there is no hand-rolled
//     separator loop to get wrong.
//   • DIGITS     — the numbering system is pinned to `latn`. Money is always
//     rendered inside dir="ltr" in this app (an account number read in mixed
//     script is a support call), so the digits must not shift with the page
//     language even though the GROUPING follows the active locale.
//   • CURRENCY   — the code comes from the API response (`currency`), never from
//     a hardcoded string in a component.
//
// WHAT THIS DELIBERATELY DOES NOT DO
//   • It does not touch counts / percentages — those are not money.
//   • It does not round: the backend already ships 2dp strings, and this keeps
//     exactly 2 fraction digits so "1849.5" never renders as "1,850".

/** The tenant currency. Only a fallback — prefer the `currency` the API returns. */
export const DEFAULT_CURRENCY = "PKR";

/** Money arrives from the backend as a 2dp string; tiles compute in numbers. */
export type MoneyLike = number | string | null | undefined;

/**
 * Coerce an API money value to a finite number.
 * null / undefined / "" / NaN all resolve to 0 — a wallet tile must never
 * render "NaN" because one account has not been opened yet.
 */
export function toMoneyNumber(value: MoneyLike): number {
  if (value == null || value === "") return 0;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

/**
 * Format a money amount for display: grouped, always 2dp, Latin digits.
 * Negative values render as "-1,234.56" (sign first — never "-,234").
 *
 * @param value  money from the API (number or 2dp string)
 * @param locale the ACTIVE next-intl locale (useCurrentLocale()), not the browser's
 */
export function formatMoney(value: MoneyLike, locale = "en"): string {
  const n = toMoneyNumber(value);
  const options: Intl.NumberFormatOptions = {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    // Pin the digits (see header). Typed via the index signature because
    // `numberingSystem` is not in the lib.dom NumberFormatOptions surface.
    ...({ numberingSystem: "latn" } as Intl.NumberFormatOptions),
  };
  try {
    return new Intl.NumberFormat(locale, options).format(n);
  } catch {
    // An unknown/invalid locale tag must never blank a balance.
    return new Intl.NumberFormat("en", options).format(n);
  }
}

/**
 * Format with the currency code in front: "PKR 1,234.56".
 * The code is a DATA value (API `currency`), so it is not translated — but it
 * also never gets hardcoded into a component or a message catalogue.
 */
export function formatMoneyWithCurrency(
  value: MoneyLike,
  locale = "en",
  currency: string = DEFAULT_CURRENCY
): string {
  return `${currency || DEFAULT_CURRENCY} ${formatMoney(value, locale)}`;
}

/**
 * Signed rendering for a ledger row: "+ PKR 150.00" / "- PKR 150.00".
 * `direction` mirrors the backend's vendor-POV tag. Anything that is neither a
 * credit nor a debit (wallet-issues #3/#5 — the vendor-direct net-zero pair and
 * delivery.markup, which move no vendor/branch account) is INFORMATIONAL and
 * must render with NO sign, so it can never read as the vendor losing money.
 */
export function formatLedgerAmount(
  value: MoneyLike,
  direction: "credit" | "debit" | "other" | null | undefined,
  locale = "en",
  currency: string = DEFAULT_CURRENCY
): string {
  const body = formatMoneyWithCurrency(Math.abs(toMoneyNumber(value)), locale, currency);
  if (direction === "credit") return `+ ${body}`;
  if (direction === "debit") return `- ${body}`;
  return body;
}

/**
 * Wrap a figure in a Unicode LEFT-TO-RIGHT ISOLATE (U+2066 … U+2069) for
 * interpolation INSIDE a translated sentence.
 *
 * `dir="ltr"` on an element covers a figure that sits in its own node. A
 * figure interpolated into an Urdu/Arabic sentence ("{rider} کے پاس {amount}")
 * has no node of its own, and the bidi algorithm reorders "PKR -1,234.00" into
 * "1,234.00- PKR" — a negative wallet that reads as a positive one. The
 * isolate keeps the figure's internal order without affecting the sentence.
 */
export function isolateLtr(text: string): string {
  return `⁦${text}⁩`;
}
