// Pure helpers for converting between HH:MM time strings (used in the UI) and
// minutes-from-midnight integers (0–1439, the backend contract for shifts).

/** Convert minutes-from-midnight (0–1439) to a zero-padded "HH:MM" string. */
export function minutesToHHMM(total: number): string {
  const clamped = Math.max(0, Math.min(1439, Math.round(total)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/**
 * Parse an "HH:MM" string into minutes-from-midnight. Returns null when the
 * string is malformed or out of the 0–1439 range.
 */
export function hhmmToMinutes(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
  if (h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
}

/**
 * Whether a shift wraps past midnight (the end is at/before the start). The
 * backend treats endMinute <= startMinute as an overnight shift.
 */
export function isOvernight(startMinute: number, endMinute: number): boolean {
  return endMinute <= startMinute;
}

/** Display the shift duration in minutes, accounting for an overnight wrap. */
export function shiftDurationMinutes(startMinute: number, endMinute: number): number {
  return endMinute > startMinute ? endMinute - startMinute : 1440 - startMinute + endMinute;
}

/** Format a duration in minutes as "Hh Mm" (e.g. "8h 30m"). */
export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}
