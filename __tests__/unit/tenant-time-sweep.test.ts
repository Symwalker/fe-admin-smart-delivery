// REGRESSION GUARD for the tenant-timezone sweep.
//
// `tenant-time-contract.test.ts` pins what lib/dates/tenant-time.ts DOES. It
// cannot notice a screen that never calls it — and "a screen that formats its
// own dates" is the entire bug: ~40 surfaces rendered instants with a bare
// `toLocaleString()` / `toLocaleDateString()` / `toLocaleTimeString()`, i.e. in
// the VIEWER's browser zone, so an admin on a UTC laptop and a vendor on a PKT
// phone printed two different clock faces for one instant. Fixing the 40 without
// a guard just resets the clock on the 41st.
//
// So this walks the source, the way flutter-boiler-plate/test/tenant_time_test.dart
// walks lib/ and fails on `DateFormat(` or `.toLocal()`. Both stacks' guards now
// read the same and fail the same way.
//
// WHY A JEST TEST AND NOT AN ESLINT RULE. `package.json` lint-staged runs
// `prettier --write --ignore-unknown` and nothing else, so an eslint rule would
// not block a commit; `npm test` is the gate this repo actually enforces, and
// __tests__/unit/ is already where its contract tests live (i18n-request,
// order-status-vocabulary, portal-roles, tenant-time-contract).
//
// ─── HOW TO SATISFY IT ───────────────────────────────────────────────────────
//
//   rendering an instant  → formatTenantDateTime / formatTenantDate /
//                           formatTenantTime  (@/lib/dates/tenant-time)
//   "which day is it"     → tenantTodayYmd() / tenantYmd(x) / tenantYearMonth(x)
//   moving a day          → addTenantDays() / tenantMonthBoundsYmd()
//   a date-range param    → localDayRangeParams() (@/lib/dates/local-day-range)
//
// Adding a file to EXCLUSIONS is the wrong first move — it is how the sweep
// unravels one line at a time. Every entry below carries its reason.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

/** Repo root — this file lives at <root>/__tests__/unit/. */
const ROOT = join(__dirname, "..", "..");

/** Everything that renders or reasons about a date. Excludes __tests__ itself. */
const SWEPT_DIRS = [
  "app",
  "components",
  "hooks",
  "lib",
  "contexts",
  "providers",
  "redux",
  "socket",
  "validations",
];

const SKIP_DIRS = new Set(["node_modules", ".next", "__tests__", "__mocks__"]);

/** The tenant-timezone owner. It is allowed to do all of this; that is its job. */
const OWNER = "lib/dates/tenant-time.ts";

/**
 * Files allowed to format a date outside the owner. Three, each for a reason
 * that is about CALENDAR DAYS or dev scaffolding, never about an instant a user
 * reads as "when did this happen".
 */
const EXCLUSIONS: { file: string; reason: string }[] = [
  {
    file: OWNER,
    reason: "the single admin owner of the tenant timezone — this is its implementation",
  },
  {
    file: "components/ui/calendar.tsx",
    reason:
      "react-day-picker renders calendar DAYS, not instants; pinning a zone here would shift the highlighted day",
  },
  {
    file: "app/[locale]/socket-test/page.tsx",
    reason: "dev-only socket scratchpad, never shown to an operator",
  },
];

/** Day arithmetic is allowed anywhere under lib/dates/ — that is where it belongs. */
const DAY_MATH_OWNER_DIR = "lib/dates/";

const EXCLUDED_FILES = new Set(EXCLUSIONS.map((e) => e.file));

// ─── Walk ────────────────────────────────────────────────────────────────────

type Line = { file: string; line: number; text: string };

function collectFiles(dir: string, out: string[]): void {
  for (const entry of readdirSync(dir)) {
    if (SKIP_DIRS.has(entry)) continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) collectFiles(full, out);
    else if (/\.tsx?$/.test(entry)) out.push(full);
  }
}

/**
 * Every source line, minus comment-only lines — the same concession the Flutter
 * guard makes, so prose that NAMES a banned call (this file's own header, and
 * tenant-time.ts's "drop-in for .toLocaleDateString()" docs) does not fail it.
 */
function sourceLines(): Line[] {
  const files: string[] = [];
  for (const d of SWEPT_DIRS) collectFiles(join(ROOT, d), files);
  const lines: Line[] = [];
  for (const full of files) {
    const rel = relative(ROOT, full).split("\\").join("/");
    readFileSync(full, "utf8")
      .split("\n")
      .forEach((text, i) => {
        const code = text.trimStart();
        if (code.startsWith("//") || code.startsWith("*") || code.startsWith("/*")) return;
        lines.push({ file: rel, line: i + 1, text });
      });
  }
  return lines;
}

const ALL_LINES = sourceLines();

function offenders(pattern: RegExp, allow: (file: string) => boolean): string[] {
  return ALL_LINES.filter((l) => !allow(l.file) && pattern.test(l.text)).map(
    (l) => `${l.file}:${l.line}  ${l.text.trim()}`
  );
}

const notExcluded = (file: string) => !EXCLUDED_FILES.has(file);
const notDayMathOwner = (file: string) => !file.startsWith(DAY_MATH_OWNER_DIR);

// ─── Guards ──────────────────────────────────────────────────────────────────

describe("tenant-time sweep guard", () => {
  it("scans a real, non-empty source tree", () => {
    // If the walk silently found nothing (a moved directory, a bad ROOT), every
    // assertion below would pass vacuously and the guard would be decorative.
    expect(ALL_LINES.length).toBeGreaterThan(5_000);
  });

  it("no file renders a date with toLocaleDateString / toLocaleTimeString", () => {
    const hits = offenders(/\.toLocaleDateString\(|\.toLocaleTimeString\(/, (f) =>
      EXCLUDED_FILES.has(f)
    );
    expect(hits).toEqual([]);
  });

  it("no file renders a Date with toLocaleString", () => {
    // Deliberately narrow: `toLocaleString` on a NUMBER is money/count grouping
    // (~55 legitimate sites) and has nothing to do with time. Only a call whose
    // receiver is visibly a Date is a violation.
    const hits = offenders(
      /new Date\([^)]*\)\s*\.toLocaleString\(|\b(date|dateTime|timestamp|instant|createdAt|updatedAt|deliveredAt|d)\s*\.toLocaleString\(/,
      (f) => EXCLUDED_FILES.has(f)
    );
    expect(hits).toEqual([]);
  });

  it("no file outside the owner constructs an Intl.DateTimeFormat", () => {
    // The mirror of the Flutter guard's ban on a local `DateFormat(`: a
    // hand-built formatter is a second place the zone can be set, or forgotten.
    const hits = offenders(/new Intl\.DateTimeFormat\(/, (f) => f === OWNER);
    expect(hits).toEqual([]);
  });

  it("no file outside lib/dates/ derives a calendar day from a browser Date", () => {
    // THE RULE THAT WOULD HAVE CAUGHT THE SURVIVORS. Formatting was swept first,
    // but three surfaces still ASKED "which day is this" of the browser:
    // vendor analytics built its month from `toISOString().slice(0, 10)` (the
    // UTC day) and `getFullYear()/getMonth()`, settlement-history built its
    // presets from `getDate()`, and the rider screens compared `toDateString()`.
    // Each then fed the answer to a helper that correctly bracketed the wrong
    // day — the failure looks like the helper working, which is why it survived
    // the first sweep.
    //
    // `.getTime()` is deliberately NOT here: it is an instant, and durations are
    // timezone-independent by construction.
    const hits = offenders(
      /\.toISOString\(\)\.(slice\(0,\s*10\)|split\()|\.toDateString\(\)|\.(getFullYear|getMonth|getDate)\(\)|\.(setDate|setMonth|setFullYear)\(/,
      (f) => !notDayMathOwner(f)
    );
    expect(hits).toEqual([]);
  });

  it("documents a reason for every exclusion", () => {
    // Structural, not cosmetic: an entry added without a reason is the first
    // step of the sweep unravelling.
    for (const e of EXCLUSIONS) expect(e.reason.length).toBeGreaterThan(20);
    expect(EXCLUSIONS).toHaveLength(3);
  });
});
