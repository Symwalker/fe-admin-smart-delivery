// lib/map/marker-motion.ts — the one owner of rider-marker glide + heading on
// every web map. Mirrored in the Flutter app (lib/features/maps/marker_motion.dart,
// test/marker_motion_test.dart); keep the two suites asserting the same rules.

import {
  MARKER_MOTION,
  bearingDegrees,
  createMarkerMotion,
  distanceMeters,
  lerpAngle,
  resolveBearing,
  shortestAngleDelta,
  type MotionFrame,
} from "@/lib/map/marker-motion";
import React from "react";
import { act, render } from "@testing-library/react";
import { AnimatedMarker } from "@/components/shared/animated-marker";

// Fake react-map-gl Marker for the AnimatedMarker section at the bottom: it
// mirrors the real one's per-render prop re-application and ref'd instance.
type FakeMaplibreMarker = {
  lngLat: { lng: number; lat: number };
  setLngLat: jest.Mock;
  getLngLat: () => { lng: number; lat: number };
  getElement: () => HTMLElement;
};
const mockMarkerInstances: FakeMaplibreMarker[] = [];
jest.mock("react-map-gl/maplibre", () => {
  const R = require("react");
  const Marker = R.forwardRef(
    (props: { longitude: number; latitude: number; children?: unknown }, ref: unknown) => {
      const elRef = R.useRef(null);
      const [inst] = R.useState(() => {
        const m: FakeMaplibreMarker = {
          lngLat: { lng: props.longitude, lat: props.latitude },
          setLngLat: jest.fn(([lng, lat]: [number, number]) => {
            m.lngLat = { lng, lat };
          }),
          getLngLat: () => m.lngLat,
          getElement: () => elRef.current as unknown as HTMLElement,
        };
        return m;
      });
      // Record the instance React actually keeps (StrictMode double-invokes the
      // useState initializer above and discards one result).
      R.useImperativeHandle(ref, () => {
        mockMarkerInstances.push(inst);
        return inst;
      }, [inst]);
      const cur = inst.getLngLat();
      if (cur.lng !== props.longitude || cur.lat !== props.latitude) {
        inst.setLngLat([props.longitude, props.latitude]);
      }
      return R.createElement("div", { ref: elRef, "data-testid": "am-el" }, props.children);
    }
  );
  return { __esModule: true, Marker };
});

// ~111 m per 0.001° of latitude.
const KHI = { lat: 24.86, lng: 67.01 };
const north = (m: number) => ({ lat: KHI.lat + m / 111_195, lng: KHI.lng });

function harness(opts: { reduced?: boolean } = {}) {
  let t = 0;
  let pending: ((ts: number) => void) | null = null;
  const frames: MotionFrame[] = [];
  const motion = createMarkerMotion({
    onFrame: (f) => frames.push(f),
    now: () => t,
    requestFrame: (cb) => {
      pending = cb;
      return 1;
    },
    cancelFrame: () => {
      pending = null;
    },
    reducedMotion: () => !!opts.reduced,
  });
  /** Advance the clock and run every frame the engine asks for in that span. */
  const advance = (ms: number, frameMs = 16) => {
    const end = t + ms;
    while (t < end) {
      t = Math.min(end, t + frameMs);
      const cb = pending;
      pending = null;
      if (cb) cb(t);
    }
  };
  return {
    motion,
    frames,
    advance,
    setClock: (ms: number) => (t = ms),
    running: () => pending != null,
  };
}

describe("geometry", () => {
  it("bearing: due north 0°, due east 90°", () => {
    expect(bearingDegrees(KHI, north(100))).toBeCloseTo(0, 3);
    expect(bearingDegrees(KHI, { lat: KHI.lat, lng: KHI.lng + 0.001 })).toBeCloseTo(90, 1);
  });

  it("distance: 0.001° latitude ≈ 111 m", () => {
    expect(distanceMeters(KHI, { lat: KHI.lat + 0.001, lng: KHI.lng })).toBeCloseTo(111.2, 0);
  });

  it("turns take the shortest arc across north", () => {
    expect(shortestAngleDelta(350, 10)).toBe(20);
    expect(shortestAngleDelta(10, 350)).toBe(-20);
    expect(lerpAngle(350, 10, 0.5)).toBeCloseTo(0, 6);
  });
});

describe("resolveBearing", () => {
  it("trusts the device heading only when the rider is moving", () => {
    expect(resolveBearing(KHI, { ...north(50), heading: 200, speed: 5 }, null)).toBe(200);
    // Slow → GPS course is noise; use the move itself (north).
    expect(resolveBearing(KHI, { ...north(50), heading: 200, speed: 0.2 }, null)).toBeCloseTo(0, 3);
  });

  it("keeps the previous bearing when standing still", () => {
    expect(resolveBearing(KHI, { ...KHI, heading: null, speed: 0 }, 135)).toBe(135);
  });

  it("ignores negative / non-finite headings (platform 'unknown')", () => {
    expect(resolveBearing(null, { ...KHI, heading: -1, speed: 9 }, null)).toBeNull();
  });
});

describe("createMarkerMotion", () => {
  it("first fix appears in place, no animation loop", () => {
    const h = harness();
    h.motion.setTarget(KHI);
    expect(h.frames).toEqual([{ lat: KHI.lat, lng: KHI.lng, bearing: null }]);
    expect(h.running()).toBe(false);
  });

  it("glides LINEARLY over the gap between fixes (≤ 3 s) and stops", () => {
    const h = harness();
    h.motion.setTarget(KHI);
    h.setClock(3_000);
    const target = north(90);
    h.motion.setTarget(target);
    expect(h.running()).toBe(true);

    h.advance(1_500);
    const mid = h.motion.current()!;
    // Linear: halfway in time = halfway in space.
    expect(mid.lat).toBeCloseTo((KHI.lat + target.lat) / 2, 6);

    h.advance(1_600);
    expect(h.motion.current()!.lat).toBeCloseTo(target.lat, 9);
    expect(h.running()).toBe(false);
  });

  it("caps the glide at 3 s even after a long silence", () => {
    const h = harness();
    h.motion.setTarget(KHI);
    h.setClock(20_000); // e.g. a 15-s heartbeat gap
    h.motion.setTarget(north(200));
    h.advance(MARKER_MOTION.MAX_DURATION_MS + 50);
    expect(h.running()).toBe(false);
  });

  it("an early fix continues from the DRAWN point — never jumps back or forward", () => {
    const h = harness();
    h.motion.setTarget(KHI);
    h.setClock(3_000);
    h.motion.setTarget(north(90));
    h.advance(1_000);
    const before = h.motion.current()!;
    h.motion.setTarget(north(180));
    h.advance(16);
    const after = h.motion.current()!;
    expect(after.lat).toBeGreaterThanOrEqual(before.lat);
    expect(distanceMeters(before, after)).toBeLessThan(10);
  });

  it("a stationary heartbeat / GPS jitter (< 3 m) neither moves nor turns the marker", () => {
    const h = harness();
    h.motion.setTarget(KHI);
    h.setClock(3_000);
    h.motion.setTarget(north(60));
    h.advance(3_100);
    const settled = h.motion.current()!;
    const count = h.frames.length;
    h.setClock(20_000);
    h.motion.setTarget({ ...north(61), heading: 270, speed: 0 });
    h.advance(1_000);
    expect(h.frames.length).toBe(count);
    expect(h.motion.current()).toEqual(settled);
  });

  it("first movement sets the bearing at once; later turns ease along the short arc", () => {
    const h = harness();
    h.motion.setTarget(KHI);
    h.setClock(3_000);
    h.motion.setTarget(north(60)); // heading north
    expect(h.motion.current()!.bearing).toBeCloseTo(0, 3);
    h.advance(3_100);

    // Turn to east: should pass through ~45°, never through 180°.
    const here = h.motion.current()!;
    h.motion.setTarget({ lat: here.lat, lng: here.lng + 0.0006 });
    h.advance(MARKER_MOTION.ROTATE_MS / 4);
    const b = h.motion.current()!.bearing!;
    expect(b).toBeGreaterThan(0);
    expect(b).toBeLessThan(90);
    h.advance(MARKER_MOTION.ROTATE_MS);
    expect(h.motion.current()!.bearing).toBeCloseTo(90, 0);
  });

  it("snaps instead of gliding across town (> 2 km)", () => {
    const h = harness();
    h.motion.setTarget(KHI);
    h.setClock(3_000);
    const far = north(5_000);
    h.motion.setTarget(far);
    expect(h.motion.current()!.lat).toBe(far.lat);
    expect(h.running()).toBe(false);
  });

  it("prefers-reduced-motion snaps every fix", () => {
    const h = harness({ reduced: true });
    h.motion.setTarget(KHI);
    h.setClock(3_000);
    const target = north(90);
    h.motion.setTarget(target);
    expect(h.motion.current()!.lat).toBe(target.lat);
    expect(h.running()).toBe(false);
  });

  it("stop() cancels the loop; the next fix resumes it", () => {
    const h = harness();
    h.motion.setTarget(KHI);
    h.setClock(3_000);
    h.motion.setTarget(north(90));
    h.motion.stop();
    expect(h.running()).toBe(false);
    h.motion.setTarget(north(90)); // same target (heartbeat)
    expect(h.running()).toBe(true);
  });

  it("ignores non-finite coordinates", () => {
    const h = harness();
    h.motion.setTarget({ lat: NaN, lng: 67 });
    expect(h.motion.current()).toBeNull();
  });
});

// ─── The React binding (components/shared/animated-marker.tsx) ───────────────
//
// The fake <Marker> (top of file) reproduces what the REAL react-map-gl Marker
// does on every render (@vis.gl/react-maplibre marker.ts): if the
// longitude/latitude props differ from the maplibre marker's position,
// setLngLat(props). That is the hazard AnimatedMarker has to survive — any
// parent re-render mid-glide (the fleet map's 5-s stale tick, another rider's
// fix) re-applies the props, so handing it the raw target would snap the pin to
// the end of its glide.

const east = (m: number) => ({
  lat: KHI.lat,
  lng: KHI.lng + m / (111_195 * Math.cos((KHI.lat * Math.PI) / 180)),
});

describe("AnimatedMarker — the react-map-gl binding", () => {
  const am = (
    position: { lat: number; lng: number },
    extra: { onFrame?: (f: MotionFrame) => void; label?: string } = {}
  ) =>
    React.createElement(AnimatedMarker, {
      position,
      onFrame: extra.onFrame,
      children: React.createElement("span", null, extra.label ?? "x"),
    });
  const marker = () => mockMarkerInstances[mockMarkerInstances.length - 1];

  beforeEach(() => {
    mockMarkerInstances.length = 0;
    // Modern fake timers fake requestAnimationFrame AND performance.now, so the
    // real engine runs inside the real binding on a controllable clock.
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it("⭐ a parent re-render mid-glide keeps the pin where it is DRAWN, not at the target", () => {
    const { rerender } = render(am(KHI));
    act(() => jest.advanceTimersByTime(3_000));
    const target = east(100);
    rerender(am(target));
    act(() => jest.advanceTimersByTime(1_500)); // halfway through a 3-s glide
    const mid = marker().getLngLat().lng;
    expect(mid).toBeGreaterThan(KHI.lng);
    expect(mid).toBeLessThan(target.lng);

    // Unrelated re-render (new children, same fix): the real Marker re-applies props here.
    rerender(am({ ...target }, { label: "re-render" }));
    expect(marker().getLngLat().lng).toBeCloseTo(mid, 9);

    act(() => jest.advanceTimersByTime(2_000));
    expect(marker().getLngLat().lng).toBeCloseTo(target.lng, 9);
  });

  it("publishes the bearing as CSS vars on the marker element; unknown until it moves", () => {
    const { rerender, getByTestId } = render(am(KHI));
    const node = getByTestId("am-el");
    expect(node.style.getPropertyValue("--marker-bearing-known")).toBe("0");
    act(() => jest.advanceTimersByTime(3_000));
    rerender(am(east(100)));
    act(() => jest.advanceTimersByTime(3_500));
    expect(node.style.getPropertyValue("--marker-bearing-known")).toBe("1");
    expect(parseFloat(node.style.getPropertyValue("--marker-bearing"))).toBeCloseTo(90, 0);
  });

  it("onFrame sees the drawn frames and ends on the fix (camera follow)", () => {
    const frames: MotionFrame[] = [];
    const onFrame = (f: MotionFrame) => frames.push(f);
    const { rerender } = render(am(KHI, { onFrame }));
    act(() => jest.advanceTimersByTime(3_000));
    const target = east(100);
    rerender(am(target, { onFrame }));
    act(() => jest.advanceTimersByTime(3_500));
    expect(frames.length).toBeGreaterThan(10);
    expect(frames[frames.length - 1].lng).toBeCloseTo(target.lng, 9);
  });

  it("⭐ unmounting mid-glide cancels the frame loop (no rAF left behind)", () => {
    const { rerender, unmount } = render(am(KHI));
    act(() => jest.advanceTimersByTime(3_000));
    rerender(am(east(100)));
    act(() => jest.advanceTimersByTime(500));
    expect(jest.getTimerCount()).toBeGreaterThan(0); // gliding
    const m = marker();
    const calls = m.setLngLat.mock.calls.length;
    unmount();
    expect(jest.getTimerCount()).toBe(0);
    act(() => jest.advanceTimersByTime(3_000));
    expect(m.setLngLat.mock.calls.length).toBe(calls);
  });

  it("an idle marker runs no frame loop (same coords, new object)", () => {
    const { rerender } = render(am(KHI));
    act(() => jest.advanceTimersByTime(3_000));
    rerender(am({ ...KHI }));
    expect(jest.getTimerCount()).toBe(0);
  });

  it("under StrictMode (mount → cleanup → mount) the next fix still glides to the end", () => {
    const strict = (p: { lat: number; lng: number }) =>
      React.createElement(React.StrictMode, null, am(p));
    const { rerender } = render(strict(KHI));
    act(() => jest.advanceTimersByTime(3_000));
    const target = east(100);
    rerender(strict(target));
    act(() => jest.advanceTimersByTime(3_500));
    expect(marker().getLngLat().lng).toBeCloseTo(target.lng, 9);
    expect(jest.getTimerCount()).toBe(0);
  });
});
