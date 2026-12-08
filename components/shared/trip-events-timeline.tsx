"use client";

// components/shared/trip-events-timeline.tsx
// Renders the real trip-event feed for an order (Feature #2 — order lifecycle).
// Each row shows the transition (status / rider change), the actor, the reason,
// and the "time taken" since the previous event (humanized from durationMs).
//
// The COMPLETION row (`eventType: "completed"`) closes the money leg and adds
// two sub-lines: HOW it closed (`completionMode`, localized here — the server
// sends a mode, never a sentence) and WHO confirmed it (`confirmedByName`).
// Before it existed the feed dead-ended at "Delivered" while the header chip
// already read "Completed", so the card contradicted itself.
//
// A row flagged `derived: true` was NOT recorded — the server reconstructed it
// from the order's own settlement timestamp for an order that closed before the
// completion event was being written. It renders with a dashed, muted dot AND an
// explicit "Reconstructed from record" line. Do not "tidy" that into a tooltip:
// showing a reconstruction as an ordinary recorded event replaces a gap in the
// history with a false history, which is the worse of the two.
//
// RTL-safe: the vertical connector uses a logical `start` offset and directional
// glyphs are mirrored; duration numbers are forced to dir="ltr".

import type React from "react";
import { useTranslations } from "next-intl";
import {
  ArrowRight,
  Ban,
  Bike,
  CheckCircle2,
  History,
  MapPin,
  Package,
  PackageCheck,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  UserMinus,
  UserPlus,
  XCircle,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/tailwindUtils/utils";
import type { TripEvent, TripEventType } from "@/hooks/use-foodgo";
import { formatTenantDateTime } from "@/lib/dates/tenant-time";
import { humanizeDurationMs } from "@/lib/dates/duration";
import { useNow } from "@/hooks/use-now";
import { isClosedDisplayStatus } from "@/lib/orders/order-display";
import { formatStageStamp } from "@/components/shared/order-stage-clock";

// ─── Per-event-type presentation ───────────────────────────────────────────────

type DotTone = "pink" | "green" | "orange" | "red" | "muted";

// Every eventType the backend can emit needs an entry. The in-flight five below
// were missing, so each rendered as a grey Package dot with a raw
// `arrived_at_vendor`-style label — the timeline's own vocabulary drifting from
// the badges above it. The Record<TripEventType, …> type is what keeps this
// map honest: adding a value to the union without an entry here fails tsc.
const EVENT_META: Record<TripEventType, { Icon: LucideIcon; tone: DotTone }> = {
  created: { Icon: Package, tone: "muted" },
  assigned: { Icon: UserPlus, tone: "pink" },
  on_route: { Icon: Bike, tone: "pink" },
  unassigned: { Icon: UserMinus, tone: "orange" },
  reassigned: { Icon: RefreshCw, tone: "orange" },
  cancelled: { Icon: Ban, tone: "red" },
  arrived_at_vendor: { Icon: MapPin, tone: "pink" },
  picked_up: { Icon: PackageCheck, tone: "pink" },
  on_the_way: { Icon: Bike, tone: "pink" },
  arrived_at_customer: { Icon: MapPin, tone: "pink" },
  // Delivered = goods handed over, money leg may still be OPEN.
  delivered: { Icon: CheckCircle2, tone: "green" },
  // Completed = goods AND money closed. A distinct row from `delivered`, which
  // is the whole point of the two-label vocabulary.
  completed: { Icon: CheckCircle2, tone: "green" },
  failed_delivery: { Icon: XCircle, tone: "red" },
  returned: { Icon: XCircle, tone: "red" },
  conflict_raised: { Icon: ShieldAlert, tone: "red" },
  conflict_resolved: { Icon: ShieldCheck, tone: "green" },
};

function toneDotClass(tone: DotTone): string {
  switch (tone) {
    case "pink":
      return "bg-[#B33871] text-white";
    case "green":
      return "bg-[#00AA2F] text-white";
    case "orange":
      return "bg-[#F15922] text-white";
    case "red":
      return "bg-[#CF2121] text-white";
    default:
      return "bg-muted text-muted-foreground";
  }
}

// Reassign + cancel rows get a tinted card so they stand out from the normal flow.
function isHighlighted(eventType: TripEventType): boolean {
  return eventType === "reassigned" || eventType === "cancelled" || eventType === "unassigned";
}

function highlightCardClass(eventType: TripEventType): string {
  if (eventType === "cancelled") return "border-[#CF2121]/30 bg-[#CF2121]/5";
  // reassigned / unassigned
  return "border-[#F15922]/30 bg-[#F15922]/5";
}

// ─── Status / rider label helpers ───────────────────────────────────────────────

function StatusChange({
  from,
  to,
  statusLabel,
}: {
  from: string | null;
  to: string | null;
  statusLabel: (s: string) => string;
}) {
  if (!to) return null;
  const toLabel = statusLabel(to);
  const fromLabel = from ? statusLabel(from) : null;
  // Only show the arrow when the two sides actually READ differently. Some raw
  // statuses collapse onto one display label (`on_route_to_pickup` is just
  // "Assigned" to an operator), and a completion event recorded on an order
  // whose status flip failed carries the same status on both sides — either way
  // "Assigned → Assigned" is noise, not a transition. The two arrivals no longer
  // collapse, so those rows now read "Assigned → Arrived at Vendor" /
  // "On the Way → Arrived at Customer" — which is what a dispatcher opens this
  // timeline for.
  const showsTransition = fromLabel != null && fromLabel !== toLabel;
  return (
    <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
      {showsTransition && (
        <>
          <span className="font-medium text-foreground/80">{fromLabel}</span>
          <ArrowRight className="h-3 w-3 shrink-0 rtl:rotate-180" />
        </>
      )}
      <span className="font-semibold text-foreground">{toLabel}</span>
    </span>
  );
}

function RiderChange({
  fromName,
  toName,
  t,
}: {
  fromName: string | null;
  toName: string | null;
  t: ReturnType<typeof useTranslations>;
}) {
  if (!fromName && !toName) return null;
  return (
    <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
      <span className="font-medium">{t("riderLabel")}:</span>
      {fromName && (
        <>
          <span className="text-foreground/80">{fromName}</span>
          <ArrowRight className="h-3 w-3 shrink-0 rtl:rotate-180" />
        </>
      )}
      <span className="font-semibold text-foreground">{toName ?? t("unassignedRider")}</span>
    </span>
  );
}

// ─── Single row ──────────────────────────────────────────────────────────────────

function TripEventRow({
  event,
  isLast,
  t,
  statusLabel,
}: {
  event: TripEvent;
  isLast: boolean;
  t: ReturnType<typeof useTranslations>;
  statusLabel: (s: string) => string;
}) {
  const meta = EVENT_META[event.eventType] ?? { Icon: Package, tone: "muted" as DotTone };
  // A RECONSTRUCTED line is drawn hollow and muted — same place in the feed,
  // visibly not a recorded step. See the note rendered below; the dot alone is
  // deliberately not the only tell.
  const Icon = event.derived ? History : meta.Icon;
  const highlighted = isHighlighted(event.eventType);
  const eventLabel = t.has(`eventType.${event.eventType}`)
    ? t(`eventType.${event.eventType}`)
    : event.eventType.replace(/_/g, " ");
  // HOW the money leg closed. `t.has` guards a mode from a newer backend, which
  // falls back to the neutral `completion.unknown` rather than leaking a raw
  // wire value like "settled_with_vendor" at an operator.
  const completionLabel = event.completionMode
    ? t.has(`completion.${event.completionMode}`)
      ? t(`completion.${event.completionMode}`)
      : t.has("completion.unknown")
        ? t("completion.unknown")
        : null
    : null;

  return (
    <div className="flex items-stretch gap-3 relative">
      {/* Connector + dot column (logical start side → mirrors in RTL) */}
      <div className="relative flex flex-col items-center shrink-0">
        <span
          className={cn(
            "z-10 flex h-7 w-7 items-center justify-center rounded-full ring-2 ring-background shrink-0",
            event.derived
              ? "border border-dashed border-muted-foreground/60 bg-background text-muted-foreground"
              : toneDotClass(meta.tone)
          )}
        >
          <Icon className="h-3.5 w-3.5" />
        </span>
        {!isLast && <span className="w-px flex-1 bg-border mt-1" aria-hidden="true" />}
      </div>

      {/* Content */}
      <div className={cn("flex-1 min-w-0 pb-4")}>
        <div
          className={cn(
            "rounded-[var(--radius)] border px-3 py-2.5",
            highlighted ? highlightCardClass(event.eventType) : "border-transparent"
          )}
        >
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <p
              className={cn(
                "text-xs font-semibold",
                event.derived ? "text-muted-foreground" : "text-foreground"
              )}
            >
              {eventLabel}
              {/* WHEN it happened, beside WHAT happened — "Assigned 14:05". The
                  full date-time stays in the footer. */}
              <span
                dir="ltr"
                className="ms-2 text-xs font-semibold tabular-nums text-muted-foreground"
              >
                {formatStageStamp(event.createdAt)}
              </span>
            </p>
            {/* Time taken since previous event — numbers forced LTR */}
            {event.durationMs != null && event.durationMs > 0 && (
              <span
                dir="ltr"
                className="text-[10px] font-medium text-muted-foreground tabular-nums bg-muted/50 rounded-full px-2 py-0.5"
                title={t("timeTaken")}
              >
                {humanizeDurationMs(event.durationMs, t)}
              </span>
            )}
          </div>

          {/* Status transition */}
          {(event.toStatus || event.fromStatus) && (
            <div className="mt-1">
              <StatusChange from={event.fromStatus} to={event.toStatus} statusLabel={statusLabel} />
            </div>
          )}

          {/* Rider transition (only meaningful on assign/unassign/reassign) */}
          {(event.fromRiderName || event.toRiderName) && (
            <div className="mt-0.5">
              <RiderChange fromName={event.fromRiderName} toName={event.toRiderName} t={t} />
            </div>
          )}

          {/* HOW the money leg closed — "Settled with the vendor", "Paid online
              — no cash settlement", … Only ever present on a completion event. */}
          {completionLabel && (
            <p className="mt-1 text-[11px] text-muted-foreground">{completionLabel}</p>
          )}

          {/* WHO confirmed the settlement. Absent for an online-prepaid order
              (nobody confirms — the gateway did) and for a reconstructed line
              (unknowable from the order record, so never invented). */}
          {event.confirmedByName && (
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              {t("confirmedBy", { name: event.confirmedByName })}
            </p>
          )}

          {/* The reconstruction disclosure. It has to be a line the operator can
              READ on the row — a muted dot is not a claim, and this row is the
              difference between "we have no record" and "we recorded this". */}
          {event.derived && (
            <p
              className="mt-1 inline-flex items-center gap-1 text-[11px] italic text-muted-foreground"
              title={t("derivedTooltip")}
            >
              <History className="h-3 w-3 shrink-0" aria-hidden="true" />
              {t("derivedNote")}
            </p>
          )}

          {/* Reason */}
          {event.reason && (
            <p className="mt-1 text-[11px] text-muted-foreground">
              <span className="font-medium">{t("reasonLabel")}:</span> {event.reason}
            </p>
          )}

          {/* Footer: actor + timestamp */}
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-muted-foreground">
            {event.actorName && (
              <span>
                {t("byActor", { actor: event.actorName })}
                {t.has(`actorType.${event.actorType}`)
                  ? ` · ${t(`actorType.${event.actorType}`)}`
                  : ""}
              </span>
            )}
            <span dir="ltr" className="tabular-nums">
              {formatTenantDateTime(event.createdAt)}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Public component ──────────────────────────────────────────────────────────

export function TripEventsTimeline({
  events,
  isLoading,
  isError,
  statusLabel,
  currentStatus,
  currentStatusSince,
}: {
  events: TripEvent[];
  isLoading?: boolean;
  isError?: boolean;
  /** Localise a raw status string (e.g. "order_picked_up"). Falls back internally. */
  statusLabel: (status: string) => string;
  /**
   * VB#8 — the order's authoritative `displayStatus`. Rendered as a header chip
   * above the feed. Without it the timeline's newest row reads as the current
   * state, so a cancelled or returned order kept showing "On the Way" whenever
   * the terminal transition wasn't in the event feed (or hadn't arrived yet).
   */
  currentStatus?: string;
  /**
   * When the order entered `currentStatus` (the server's displayStatusSince).
   * The header then reads "Current status: On the Way · since 14:05 · 12m";
   * the elapsed part is dropped once the stage is closed.
   */
  currentStatusSince?: string | null;
}) {
  const t = useTranslations("admin.orderDetail.tripEvents");
  const now = useNow();
  const sinceMs = currentStatusSince ? new Date(currentStatusSince).getTime() : NaN;
  const hasSince = currentStatusSince != null && !Number.isNaN(sinceMs);
  const ticking =
    hasSince && now != null && !!currentStatus && !isClosedDisplayStatus(currentStatus);

  // The header is the order's own status, so it must render even when the event
  // feed is empty, loading or errored — those are exactly the cases where a
  // stale "On the Way" used to be the only thing on screen.
  const header = currentStatus ? (
    <div className="mb-3 flex items-center gap-2 border-b border-border pb-3">
      <span className="text-[10px] uppercase tracking-wide text-muted-foreground font-medium">
        {t("currentStatus")}
      </span>
      <span className="text-xs font-semibold text-foreground">{statusLabel(currentStatus)}</span>
      {hasSince && (
        <span
          className="text-xs text-muted-foreground"
          title={formatTenantDateTime(currentStatusSince)}
        >
          {"· "}
          {/* Closed stages read "at 14:32", like the board's In-stage column. */}
          {t(currentStatus && isClosedDisplayStatus(currentStatus) ? "closedAt" : "since", {
            time: `\u2068${formatStageStamp(currentStatusSince as string)}\u2069`,
          })}
          {ticking && (
            <>
              {" · "}
              <span dir="ltr" className="font-semibold tabular-nums text-foreground">
                {humanizeDurationMs((now as number) - sinceMs, t, "minutes")}
              </span>
            </>
          )}
        </span>
      )}
    </div>
  ) : null;

  function wrap(body: React.ReactNode) {
    return (
      <div className="flex flex-col">
        {header}
        {body}
      </div>
    );
  }

  if (isLoading) {
    return wrap(<p className="text-xs text-muted-foreground py-4 text-center">{t("loading")}</p>);
  }
  if (isError) {
    return wrap(<p className="text-xs text-destructive py-4 text-center">{t("error")}</p>);
  }
  if (events.length === 0) {
    return wrap(<p className="text-xs text-muted-foreground py-4 text-center">{t("empty")}</p>);
  }

  // Ordered by sequence (most recent first for a familiar activity-feed feel).
  const ordered = [...events].sort((a, b) => b.sequence - a.sequence);

  return wrap(
    <>
      {ordered.map((event, idx) => (
        <TripEventRow
          key={event.id}
          event={event}
          isLast={idx === ordered.length - 1}
          t={t}
          statusLabel={statusLabel}
        />
      ))}
    </>
  );
}
