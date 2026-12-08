// lib/dates/duration.ts
//
// The ONE duration humanizer — the trip-events gap pill ("2m 5s") and the stage
// clocks ("12m", "1h 5m") both go through it. Takes the translator so the unit
// copy stays in the catalog (`admin.orderDetail.tripEvents.duration.*`); numbers
// are wrapped dir="ltr" at the call site.

type DurationT = (key: string, values?: Record<string, number>) => string;

export type DurationResolution = "seconds" | "minutes";

/**
 * Largest sensible unit for a span of milliseconds.
 *
 *   • "seconds" (default) — exact gaps between two recorded events: "45s",
 *     "2m 5s", "1h 5m".
 *   • "minutes" — a live clock that ticks every 15 s, where seconds would be
 *     wrong between ticks: "<1m", "12m", "1h 5m", "2d 3h".
 *
 * Negative input (browser clock behind the server's) clamps to 0 — a few
 * seconds of skew must never render as "-1m".
 */
export function humanizeDurationMs(
  durationMs: number,
  t: DurationT,
  resolution: DurationResolution = "seconds"
): string {
  const totalSec = Math.max(0, Math.round(durationMs / 1000));
  if (totalSec < 60) {
    return resolution === "minutes"
      ? t("duration.lessThanMinute")
      : t("duration.seconds", { value: totalSec });
  }
  const totalMin = Math.floor(totalSec / 60);
  if (totalMin < 60) {
    const sec = totalSec % 60;
    return resolution === "seconds" && sec > 0
      ? t("duration.minutesSeconds", { minutes: totalMin, seconds: sec })
      : t("duration.minutes", { value: totalMin });
  }
  const totalHours = Math.floor(totalMin / 60);
  // An order stuck in a stage for days ("pending since last week") would
  // otherwise read "312h 5m".
  if (resolution === "minutes" && totalHours >= 24) {
    const days = Math.floor(totalHours / 24);
    const hours = totalHours % 24;
    return hours > 0
      ? t("duration.daysHours", { days, hours })
      : t("duration.days", { value: days });
  }
  const min = totalMin % 60;
  return min > 0
    ? t("duration.hoursMinutes", { hours: totalHours, minutes: min })
    : t("duration.hours", { value: totalHours });
}
