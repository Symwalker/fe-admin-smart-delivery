"use client";

// components/shared/audit-field-diff.tsx
// The field-level view of an `audit_log` row: "phone: 03001234567 → 03009998888",
// not "admin updated rider #4f2a1c".
//
// WHY THIS EXISTS. Every admin edit of a rider has ALWAYS been audited — the row
// was written, the actor and the timestamp were right. What was missing is the
// only part an operator or a security reviewer actually needs: WHICH field moved
// and to what. The Activity Log collapsed each row to one generated sentence and
// never read the before/after payload at all, so "an admin changed something on
// this rider" was the most any investigation could ever conclude.
//
// TWO GENERATIONS OF ROWS, both of which must render:
//   • historical — the generic admin PATCH handler wrote `row.toJSON()` on BOTH
//     sides, so `before` and `after` are complete entity snapshots;
//   • current — only the changed keys are stored.
// Diffing the two sides collapses both to the same list, which is why this takes
// the pair rather than a pre-computed set of changes. A snapshot pair whose diff
// is unexpectedly wide (a create, a bulk import) is summarised behind a toggle
// instead of dumping forty rows into the feed.
//
// SECRETS. The backend excludes credential-like keys before persisting, and this
// masks them again on render. Two independent layers on purpose: this table is
// now displayed verbatim to operators and exported to CSV, so a single missed
// key on either side would put a secret on a screen. See MASKED_KEY below for
// why the rule is "secret-ish AND not a timestamp".

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/tailwindUtils/utils";

/** How many changed fields render before the list collapses behind a toggle. */
const COLLAPSE_AFTER = 6;

const SECRET_KEY = /(password|passwd|pwd|token|secret|pin|otp|api[_-]?key|credential|hash)/i;
// A timestamp is never a secret. Without this exception `passwordChangedAt` —
// the one genuinely useful field on a `rider.password_reset` row — renders as
// four bullets, which reads as "the reset recorded nothing".
const TIMESTAMP_KEY = /(At|_at)$/;

/** Keys whose VALUE must never be rendered, exported, or logged. */
export function isMaskedAuditKey(key: string): boolean {
  return SECRET_KEY.test(key) && !TIMESTAMP_KEY.test(key);
}

export type AuditChange = {
  key: string;
  before: unknown;
  after: unknown;
  masked: boolean;
};

type Payload = Record<string, unknown> | null | undefined;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Order-independent structural comparison — audit payloads are plain JSON. */
function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a == null && b == null) return true;
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}

/**
 * The changed keys between two audit payloads, in stable (alphabetical) order.
 *
 * Exported because the Activity Log's CSV export must serialise exactly what the
 * screen shows — including the masking — rather than re-deriving it and drifting.
 */
export function diffAuditPayload(before: Payload, after: Payload): AuditChange[] {
  const b = isPlainRecord(before) ? before : {};
  const a = isPlainRecord(after) ? after : {};
  const keys = [...new Set([...Object.keys(b), ...Object.keys(a)])].sort();

  return keys
    .filter((key) => !sameValue(b[key], a[key]))
    .map((key) => ({
      key,
      before: b[key],
      after: a[key],
      masked: isMaskedAuditKey(key),
    }));
}

/** Render a JSON-ish audit value as something an operator can read. */
function formatValue(value: unknown, emptyLabel: string): string {
  if (value === null || value === undefined || value === "") return emptyLabel;
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "number" || typeof value === "string") return String(value);
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function ValueChip({ text, tone }: { text: string; tone: "before" | "after" }) {
  return (
    <span
      className={cn(
        "inline-block max-w-[22ch] truncate rounded-[var(--radius)] border px-1.5 py-0.5 align-middle font-mono text-[11px]",
        tone === "before"
          ? "border-border bg-muted/60 text-muted-foreground line-through decoration-muted-foreground/50"
          : "border-primary/25 bg-primary/5 text-foreground"
      )}
      title={text}
    >
      {text}
    </span>
  );
}

/**
 * Field-level detail for one audit row.
 *
 * Pass the RAW payload pair straight through — normalisation, masking and the
 * snapshot-vs-subset decision are this component's job, not the caller's.
 */
export function AuditFieldDiff({
  before,
  after,
  className,
}: {
  before: Payload;
  after: Payload;
  className?: string;
}) {
  const t = useTranslations("admin.activity");
  const [expanded, setExpanded] = useState(false);

  const changes = diffAuditPayload(before, after);

  if (changes.length === 0) {
    return <p className={cn("text-xs text-muted-foreground", className)}>{t("noChanges")}</p>;
  }

  const collapsed = changes.length > COLLAPSE_AFTER && !expanded;
  const visible = collapsed ? changes.slice(0, COLLAPSE_AFTER) : changes;

  return (
    <div className={cn("space-y-1", className)}>
      <ul className="space-y-1">
        {visible.map((change) => (
          <li key={change.key} className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="font-medium text-foreground">{change.key}</span>
            {change.masked ? (
              <span className="font-mono text-[11px] text-muted-foreground">{t("masked")}</span>
            ) : (
              <>
                <ValueChip text={formatValue(change.before, t("emptyValue"))} tone="before" />
                {/* The arrow is directional copy, not decoration: in RTL the
                    reading order flips, so an un-rotated arrow points from the
                    NEW value back at the OLD one. */}
                <ArrowRight
                  aria-hidden
                  className="h-3 w-3 shrink-0 text-muted-foreground rtl:rotate-180"
                />
                <ValueChip text={formatValue(change.after, t("emptyValue"))} tone="after" />
              </>
            )}
          </li>
        ))}
      </ul>

      {changes.length > COLLAPSE_AFTER && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="text-[11px] font-medium text-primary underline underline-offset-2 hover:opacity-80"
        >
          {expanded ? t("showLess") : t("showAll", { count: changes.length })}
        </button>
      )}
    </div>
  );
}
