// lib/map/marker-motion.ts
//
// The ONE owner of rider-marker motion on every web map (admin live map, order
// detail map for admin + vendor, public tracking page). Pure + framework-free so
// it is unit-testable without a map; React binds it in components/shared/
// animated-marker.tsx. The Flutter app mirrors these rules in
// lib/features/maps/marker_motion.dart — change both together.
//
// Why: the server fans a rider fix out at most every 3 s (tracking.service's
// SETNX throttle), so a marker that is simply moved to each fix teleports. This
// glides it there instead:
//
//   • Position — LINEAR interpolation from where the marker IS NOW (mid-glide
//     included, so a fix that lands early never makes it jump back) to the new
//     fix, over the observed gap between fixes, clamped to [MIN, MAX]. Linear,
//     not eased: an eased glide visibly slows to a stop at every fix, which
//     reads as stutter on a rider who is moving steadily.
//   • Bearing — the device heading when the rider is actually moving (a GPS
//     course is meaningless below walking pace), else the bearing of the move
//     itself, else the last known bearing. Turned along the SHORTEST arc
//     (350° → 10° is +20°, not −340°), eased, over ROTATE_MS.
//   • Stationary heartbeat — the app's 15-s keepalive while standing still (and
//     GPS jitter of a few metres) is ignored: no glide, no spin.
//   • Teleport — a jump longer than TELEPORT_METERS (rider re-appearing after a
//     stale gap, or a bad fix) snaps; gliding across the city would draw a
//     movement that never happened.
//   • Reduced motion — `prefers-reduced-motion` snaps every fix.
//
// rAF runs ONLY while something is moving; an idle marker costs nothing. A
// background tab pauses rAF; on return the first frame is past the end of the
// glide and lands on the target, so there is no catch-up animation.

export type MotionFix = {
  lat: number;
  lng: number;
  /** Device course in degrees (0 = north, clockwise). null/negative = unknown. */
  heading?: number | null;
  /** Metres per second. */
  speed?: number | null;
};

export type MotionFrame = {
  lat: number;
  lng: number;
  /** Degrees, 0 = north, clockwise, in [0, 360). null until a direction is known. */
  bearing: number | null;
};

export const MARKER_MOTION = {
  /** Longest glide — the server's fan-out window (tracking.service 3-s throttle). */
  MAX_DURATION_MS: 3_000,
  /** Shortest glide — two fixes arriving back-to-back (REST poll + socket). */
  MIN_DURATION_MS: 300,
  /** Turn time for the heading arrow. */
  ROTATE_MS: 600,
  /** Below this the fix is GPS jitter / a stationary heartbeat. */
  STATIONARY_METERS: 3,
  /** Above this, snap instead of gliding. */
  TELEPORT_METERS: 2_000,
  /** Device heading is trusted only at or above this speed (~3.6 km/h). */
  MIN_SPEED_FOR_DEVICE_HEADING: 1,
} as const;

const EARTH_RADIUS_M = 6_371_000;
const toRad = (d: number) => (d * Math.PI) / 180;
const toDeg = (r: number) => (r * 180) / Math.PI;

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export const normalizeDegrees = (deg: number) => ((deg % 360) + 360) % 360;

/** Signed shortest turn from `from` to `to`, in (-180, 180]. */
export function shortestAngleDelta(from: number, to: number): number {
  const d = normalizeDegrees(to - from);
  return d > 180 ? d - 360 : d;
}

export const lerpAngle = (from: number, to: number, t: number) =>
  normalizeDegrees(from + shortestAngleDelta(from, to) * t);

/** Great-circle distance in metres (haversine). */
export function distanceMeters(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Initial great-circle bearing from a to b, degrees in [0, 360). */
export function bearingDegrees(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const φ1 = toRad(a.lat);
  const φ2 = toRad(b.lat);
  const Δλ = toRad(b.lng - a.lng);
  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  return normalizeDegrees(toDeg(Math.atan2(y, x)));
}

const isValidHeading = (h: number | null | undefined): h is number =>
  typeof h === "number" && Number.isFinite(h) && h >= 0;

/**
 * Which way the marker should point after moving `from` → `to` (see header).
 * Returns `previous` when neither the device nor the move says anything.
 */
export function resolveBearing(
  from: { lat: number; lng: number } | null,
  to: MotionFix,
  previous: number | null
): number | null {
  const speed = typeof to.speed === "number" && Number.isFinite(to.speed) ? to.speed : null;
  if (
    isValidHeading(to.heading) &&
    speed != null &&
    speed >= MARKER_MOTION.MIN_SPEED_FOR_DEVICE_HEADING
  ) {
    return normalizeDegrees(to.heading);
  }
  if (from && distanceMeters(from, to) >= MARKER_MOTION.STATIONARY_METERS) {
    return bearingDegrees(from, to);
  }
  // No speed reported (older app builds) but a heading is: better than nothing
  // for the very first fix, never overriding a bearing we already derived.
  if (previous == null && speed == null && isValidHeading(to.heading)) {
    return normalizeDegrees(to.heading);
  }
  return previous;
}

const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;
const clamp01 = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);

export type MarkerMotionOptions = {
  onFrame: (frame: MotionFrame) => void;
  /** Injectable for tests. */
  now?: () => number;
  requestFrame?: (cb: (ts: number) => void) => number;
  cancelFrame?: (id: number) => void;
  /** Snap every fix (prefers-reduced-motion). Read on each fix. */
  reducedMotion?: () => boolean;
};

export type MarkerMotion = {
  /** Feed a new fix. The first one snaps. */
  setTarget: (fix: MotionFix) => void;
  /** Where the marker is drawn right now (null before the first fix). */
  current: () => MotionFrame | null;
  /** Cancel any running frame loop (unmount). */
  stop: () => void;
};

export function createMarkerMotion({
  onFrame,
  now = () => performance.now(),
  requestFrame = (cb) => requestAnimationFrame(cb),
  cancelFrame = (id) => cancelAnimationFrame(id),
  reducedMotion = () => false,
}: MarkerMotionOptions): MarkerMotion {
  let frame: MotionFrame | null = null;

  // Position glide
  let from: { lat: number; lng: number } | null = null;
  let to: { lat: number; lng: number } | null = null;
  let moveStart = 0;
  let moveDuration = 0;

  // Bearing turn
  let bearingFrom: number | null = null;
  let bearingTo: number | null = null;
  let turnStart = 0;

  let lastFixAt: number | null = null;
  let rafId: number | null = null;

  const emit = () => {
    if (frame) onFrame(frame);
  };

  const step = () => {
    rafId = null;
    if (!frame) return;
    const t = now();
    let moving = false;

    if (from && to) {
      const p = moveDuration > 0 ? clamp01((t - moveStart) / moveDuration) : 1;
      frame = { ...frame, lat: lerp(from.lat, to.lat, p), lng: lerp(from.lng, to.lng, p) };
      if (p >= 1) from = null;
      else moving = true;
    }

    if (bearingFrom != null && bearingTo != null) {
      const p = clamp01((t - turnStart) / MARKER_MOTION.ROTATE_MS);
      frame = { ...frame, bearing: lerpAngle(bearingFrom, bearingTo, easeOutCubic(p)) };
      if (p >= 1) bearingFrom = null;
      else moving = true;
    }

    emit();
    if (moving) rafId = requestFrame(step);
  };

  const ensureRunning = () => {
    if (rafId == null) rafId = requestFrame(step);
  };

  const stop = () => {
    if (rafId != null) cancelFrame(rafId);
    rafId = null;
  };

  const setTarget = (fix: MotionFix) => {
    if (!Number.isFinite(fix.lat) || !Number.isFinite(fix.lng)) return;
    const t = now();
    const gap = lastFixAt == null ? MARKER_MOTION.MAX_DURATION_MS : t - lastFixAt;
    lastFixAt = t;

    // First fix: appear in place.
    if (!frame) {
      frame = { lat: fix.lat, lng: fix.lng, bearing: resolveBearing(null, fix, null) };
      to = { lat: fix.lat, lng: fix.lng };
      bearingTo = frame.bearing;
      emit();
      return;
    }

    // Compare against where the marker is HEADING, not where it is drawn: a
    // heartbeat that repeats the in-flight target must not restart the glide.
    const heading = to ?? frame;
    const moved = distanceMeters(heading, fix);
    if (moved < MARKER_MOTION.STATIONARY_METERS) {
      // A loop cancelled by stop() (React StrictMode's mount→cleanup→mount)
      // resumes on the next fix instead of freezing the marker mid-glide.
      if (from || bearingFrom != null) ensureRunning();
      return;
    }

    const nextBearing = resolveBearing(heading, fix, bearingTo ?? frame.bearing);

    if (reducedMotion() || distanceMeters(frame, fix) > MARKER_MOTION.TELEPORT_METERS) {
      stop();
      from = null;
      bearingFrom = null;
      to = { lat: fix.lat, lng: fix.lng };
      bearingTo = nextBearing;
      frame = { lat: fix.lat, lng: fix.lng, bearing: nextBearing };
      emit();
      return;
    }

    from = { lat: frame.lat, lng: frame.lng };
    to = { lat: fix.lat, lng: fix.lng };
    moveStart = t;
    moveDuration = Math.min(
      MARKER_MOTION.MAX_DURATION_MS,
      Math.max(MARKER_MOTION.MIN_DURATION_MS, gap)
    );

    if (nextBearing != null && nextBearing !== bearingTo) {
      if (frame.bearing == null) {
        // First known direction: point that way at once rather than spin from north.
        frame = { ...frame, bearing: nextBearing };
        bearingFrom = null;
      } else {
        bearingFrom = frame.bearing;
        turnStart = t;
      }
      bearingTo = nextBearing;
    }

    ensureRunning();
  };

  return { setTarget, current: () => frame, stop };
}

/** `prefers-reduced-motion: reduce`, SSR/jsdom-safe. */
export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
