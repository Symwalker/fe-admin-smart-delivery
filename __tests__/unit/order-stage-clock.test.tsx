// The orders board's "In stage" column (components/shared/order-stage-clock.tsx)
// and the two pieces it is built on: the shared ticking clock (hooks/use-now.ts)
// and the one duration humanizer (lib/dates/duration.ts).
//
// Contract pinned here:
//   • an OPEN stage ticks ("12m", "<1m", "2d 3h") off the server's
//     displayStatusSince — the component only subtracts;
//   • a CLOSED stage (completed/settled/cancelled/returned/failed/resolved)
//     shows when it closed ("at 14:32") and does not change on a tick;
//   • delivered and conflicted are deliberately OPEN — money / the dispute is
//     still outstanding, and how long is exactly what an operator wants;
//   • a missing / garbage start renders a dash, never "NaN" or "Invalid Date";
//   • browser clock behind the server's never renders a negative duration;
//   • a 25-row board runs ONE interval, not 25, and stops it on unmount;
//   • regression: an inline `subscribe` in useNow made React resubscribe every
//     render and loop into "Maximum update depth exceeded".
//
// next-intl is mocked the same way as trip-events-timeline.test.tsx — keys
// resolve against the REAL en admin catalog.

import React from "react";
import { act, render } from "@testing-library/react";
import enAdmin from "@/i18n/messages/en/admin";

jest.mock("next-intl", () => {
  const messages = { admin: require("@/i18n/messages/en/admin").default };
  const get = (obj: unknown, path: string): unknown =>
    path
      .split(".")
      .reduce<unknown>((o, k) => (o == null ? undefined : (o as Record<string, unknown>)[k]), obj);
  const interpolate = (str: string, values?: Record<string, unknown>) =>
    values
      ? str.replace(/\{(\w+)\}/g, (_m, k) => (values[k] != null ? String(values[k]) : `{${k}}`))
      : str;
  const useTranslations = (ns?: string) => {
    const base = ns ? get(messages, ns) : messages;
    const t = (key: string, values?: Record<string, unknown>) => {
      const v = get(base, key);
      return typeof v === "string" ? interpolate(v, values) : key;
    };
    t.has = (key: string) => typeof get(base, key) === "string";
    return t;
  };
  return { __esModule: true, useTranslations };
});

import { OrderStageClock, formatStageStamp } from "@/components/shared/order-stage-clock";
import { humanizeDurationMs } from "@/lib/dates/duration";
import { useNow } from "@/hooks/use-now";
import type { DisplayableOrder } from "@/lib/orders/order-display";

type Dur = Record<string, string>;
const DUR = (
  enAdmin as unknown as { orderDetail: { tripEvents: { duration: Dur; closedAt: string } } }
).orderDetail.tripEvents;

// A translator over the real en duration catalog, for the pure humanizer.
const tDur = (key: string, values?: Record<string, number>) => {
  const k = key.replace(/^duration\./, "");
  const s = DUR.duration[k];
  if (typeof s !== "string") return key;
  return values ? s.replace(/\{(\w+)\}/g, (_m, n) => String(values[n])) : s;
};

const TICK = 15_000;
const BASE = new Date("2026-10-24T09:00:00.000Z").getTime();
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

/**
 * Mount, then run exactly one tick so the shared clock reads BASE + 15 s no
 * matter what an earlier test left in it (the clock is module state).
 */
function mountAt(ui: React.ReactElement) {
  const r = render(ui);
  act(() => {
    jest.advanceTimersByTime(TICK);
  });
  return r;
}
const NOW = BASE + TICK; // what the clock reads after mountAt
const iso = (ms: number) => new Date(ms).toISOString();
const order = (over: Partial<DisplayableOrder>): DisplayableOrder =>
  ({ status: "assigned", displayStatus: "assigned", ...over }) as DisplayableOrder;

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(BASE);
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

// ─── humanizeDurationMs (pure) ─────────────────────────────────────────────

describe("humanizeDurationMs", () => {
  it("seconds resolution keeps exact gaps (the trip-event pill)", () => {
    expect(humanizeDurationMs(45_000, tDur)).toBe("45s");
    expect(humanizeDurationMs(125_000, tDur)).toBe("2m 5s");
    expect(humanizeDurationMs(65 * MIN, tDur)).toBe("1h 5m");
    expect(humanizeDurationMs(2 * HOUR, tDur)).toBe("2h");
  });

  it("minutes resolution never shows seconds: under a minute reads lessThanMinute", () => {
    expect(humanizeDurationMs(0, tDur, "minutes")).toBe(DUR.duration.lessThanMinute);
    expect(humanizeDurationMs(59_000, tDur, "minutes")).toBe(DUR.duration.lessThanMinute);
    expect(humanizeDurationMs(12 * MIN + 40_000, tDur, "minutes")).toBe("12m");
  });

  it("minutes resolution rolls over to days at 24h", () => {
    expect(humanizeDurationMs(23 * HOUR + 59 * MIN, tDur, "minutes")).toBe("23h 59m");
    expect(humanizeDurationMs(DAY, tDur, "minutes")).toBe("1d");
    expect(humanizeDurationMs(2 * DAY + 3 * HOUR + 10 * MIN, tDur, "minutes")).toBe("2d 3h");
  });

  it("seconds resolution does NOT roll over to days (exact gaps stay in hours)", () => {
    expect(humanizeDurationMs(25 * HOUR, tDur)).toBe("25h");
  });

  it("negative input (browser clock behind the server) clamps to zero", () => {
    expect(humanizeDurationMs(-5 * MIN, tDur, "minutes")).toBe(DUR.duration.lessThanMinute);
    expect(humanizeDurationMs(-5 * MIN, tDur)).toBe("0s");
  });
});

// ─── OrderStageClock ───────────────────────────────────────────────────────

describe("OrderStageClock — open stages tick", () => {
  it("⭐ an open stage shows elapsed time and advances on the shared tick", () => {
    const since = iso(NOW - 12 * MIN);
    const { container } = mountAt(<OrderStageClock order={order({ displayStatusSince: since })} />);
    expect(container.textContent).toBe("12m");

    act(() => {
      jest.advanceTimersByTime(4 * TICK);
    }); // +60 s
    expect(container.textContent).toBe("13m");
  });

  it("just entered the stage → <1m", () => {
    const { container } = mountAt(
      <OrderStageClock order={order({ displayStatusSince: iso(NOW - 5_000) })} />
    );
    expect(container.textContent).toBe(DUR.duration.lessThanMinute);
  });

  it("stuck for days → 2d 3h, not 51h", () => {
    const { container } = mountAt(
      <OrderStageClock
        order={order({
          status: "pending_assignment",
          displayStatus: "pending",
          displayStatusSince: iso(NOW - (2 * DAY + 3 * HOUR)),
        })}
      />
    );
    expect(container.textContent).toBe("2d 3h");
  });

  it("⭐ a start in the future (clock skew) renders <1m, never a negative", () => {
    const { container } = mountAt(
      <OrderStageClock order={order({ displayStatusSince: iso(NOW + 5 * MIN) })} />
    );
    expect(container.textContent).toBe(DUR.duration.lessThanMinute);
    expect(container.textContent).not.toMatch(/-/);
  });

  it.each([
    ["delivered", "delivered"],
    ["conflicted", "conflicted"],
  ])("⭐ %s keeps ticking on purpose (money / dispute still open)", (status, display) => {
    const { container } = mountAt(
      <OrderStageClock
        order={order({ status, displayStatus: display, displayStatusSince: iso(NOW - 40 * MIN) })}
      />
    );
    expect(container.textContent).toBe("40m");
  });

  it("the tooltip carries the full stage start", () => {
    const since = iso(NOW - 12 * MIN);
    const { container } = mountAt(<OrderStageClock order={order({ displayStatusSince: since })} />);
    expect(container.querySelector("[title]")?.getAttribute("title")).toMatch(/^since /);
  });
});

describe("OrderStageClock — closed stages are static", () => {
  it.each([
    ["cod_settled", "completed"],
    ["cod_settled", "settled"],
    ["cancelled", "cancelled"],
    ["returned", "returned"],
    ["failed_delivery", "failed"],
    ["resolved", "resolved"],
  ])("⭐ %s (%s) reads 'at <time>' and does not move on a tick", (status, display) => {
    const since = iso(NOW - 3 * HOUR);
    const { container } = mountAt(
      <OrderStageClock
        order={order({ status, displayStatus: display, displayStatusSince: since })}
      />
    );
    const expected = DUR.closedAt.replace("{time}", `⁨${formatStageStamp(since)}⁩`);
    expect(container.textContent).toBe(expected);

    act(() => {
      jest.advanceTimersByTime(10 * MIN);
    });
    expect(container.textContent).toBe(expected);
  });

  it("a closed stage from an earlier day carries the date, not a bare time", () => {
    const since = iso(NOW - 3 * DAY);
    expect(formatStageStamp(since)).not.toBe(formatStageStamp(iso(NOW)));
    const { container } = mountAt(
      <OrderStageClock
        order={order({
          status: "cancelled",
          displayStatus: "cancelled",
          displayStatusSince: since,
        })}
      />
    );
    expect(container.textContent).toContain(formatStageStamp(since));
    expect(formatStageStamp(since).length).toBeGreaterThan(formatStageStamp(iso(NOW)).length);
  });
});

describe("OrderStageClock — null-safe", () => {
  it.each([
    ["null", null],
    ["undefined", undefined],
    ["empty", ""],
    ["garbage", "not-a-date"],
  ])("%s displayStatusSince → a dash, never NaN / Invalid Date", (_l, since) => {
    const { container } = mountAt(
      <OrderStageClock order={order({ displayStatusSince: since as string | null })} />
    );
    expect(container.textContent).toBe("—");
    expect(container.textContent).not.toMatch(/NaN|Invalid/);
  });
});

// ─── useNow — one interval for the whole board ─────────────────────────────

describe("useNow — shared interval", () => {
  it("⭐ 25 rows start ONE interval, and it stops when the board unmounts", () => {
    const spy = jest.spyOn(global, "setInterval");
    const rows = Array.from({ length: 25 }, (_, i) => (
      <OrderStageClock key={i} order={order({ displayStatusSince: iso(NOW - (i + 1) * MIN) })} />
    ));
    const { unmount, container } = mountAt(<div>{rows}</div>);
    const clockIntervals = spy.mock.calls.filter(([, ms]) => ms === TICK);
    expect(clockIntervals).toHaveLength(1);
    expect(container.textContent).toContain("25m");

    unmount();
    expect(jest.getTimerCount()).toBe(0);
  });

  it("⭐ regression: re-rendering subscribers never loops ('Maximum update depth exceeded')", () => {
    const errors = jest.spyOn(console, "error").mockImplementation(() => {});
    let probeRenders = 0;
    function Probe() {
      useNow();
      probeRenders += 1;
      return null;
    }
    function Board({ n }: { n: number }) {
      return (
        <div data-n={n}>
          <Probe />
          {Array.from({ length: 30 }, (_, i) => (
            <OrderStageClock key={i} order={order({ displayStatusSince: iso(NOW - i * MIN) })} />
          ))}
        </div>
      );
    }
    const { rerender } = render(<Board n={0} />);
    for (let n = 1; n <= 20; n++) rerender(<Board n={n} />);

    // 1 mount + 20 parent re-renders; a resubscribe-per-render loop adds more
    // (or throws). Allow StrictMode-style double renders, nothing unbounded.
    expect(probeRenders).toBeLessThanOrEqual(2 * 21);
    act(() => {
      jest.advanceTimersByTime(3 * TICK);
    });
    expect(probeRenders).toBeLessThanOrEqual(2 * 24);

    const looped = errors.mock.calls.some((args) => /Maximum update depth/.test(String(args[0])));
    expect(looped).toBe(false);
  });

  it("server render has no clock (null snapshot): an open stage shows its start stamp, no elapsed", () => {
    const { renderToString } = require("react-dom/server");
    const since = iso(BASE - 12 * MIN);
    const html: string = renderToString(
      <OrderStageClock order={order({ displayStatusSince: since })} />
    );
    expect(html).toContain(formatStageStamp(since));
    expect(html).not.toContain("12m");
  });
});

// ─── useNow — first-subscriber resync, in EITHER direction ─────────────────
//
// The clock is module state that keeps its last `now` while nobody subscribes.
// It used to resync only FORWARD (and only on a later microtask), so after the
// wall clock moved BACK — sleep/resume across a manual clock fix, or fake timers
// in a test — a freshly mounted card kept a future `now` and printed
// "1d 19h" for a stage that started minutes ago. Each case uses its own interval
// so it owns a fresh clock.
describe("useNow — the first subscriber resyncs to the wall clock", () => {
  function Probe({ ms }: { ms: number }) {
    const n = useNow(ms);
    return <span data-testid={`now-${ms}`}>{String(n)}</span>;
  }
  const read = (ms: number) =>
    Number(document.querySelector(`[data-testid="now-${ms}"]`)!.textContent);

  it("⭐ BACKWARD: a clock last read days ahead snaps back on remount (no '1d 19h' for a fresh stage)", () => {
    const INT = 11_000;
    jest.setSystemTime(BASE + 2 * DAY);
    const first = render(<Probe ms={INT} />);
    expect(read(INT)).toBe(BASE + 2 * DAY);
    first.unmount();

    jest.setSystemTime(BASE);
    render(<Probe ms={INT} />);
    expect(read(INT)).toBe(BASE);
  });

  it("⭐ FORWARD: an idle clock catches up on remount immediately, without waiting a tick", () => {
    const INT = 12_000;
    const first = render(<Probe ms={INT} />);
    first.unmount();

    jest.setSystemTime(BASE + 3 * HOUR);
    render(<Probe ms={INT} />);
    expect(read(INT)).toBe(BASE + 3 * HOUR);
  });

  it("sub-second drift is left alone (no snapshot churn on every remount)", () => {
    const INT = 13_000;
    const first = render(<Probe ms={INT} />);
    first.unmount();

    jest.setSystemTime(BASE + 500);
    render(<Probe ms={INT} />);
    expect(read(INT)).toBe(BASE);
  });

  it("an OrderStageClock mounted after the clock moved back reads the true elapsed time", () => {
    // The default-interval clock is shared with the board tests above; push it
    // far ahead, let every subscriber go, then come back to BASE.
    jest.setSystemTime(BASE + 2 * DAY);
    const ahead = render(
      <OrderStageClock order={order({ displayStatusSince: iso(BASE + 2 * DAY - MIN) })} />
    );
    // One real tick so the shared clock genuinely STORES the future time.
    act(() => {
      jest.advanceTimersByTime(TICK);
    });
    ahead.unmount();

    jest.setSystemTime(BASE);
    const { container } = render(
      <OrderStageClock order={order({ displayStatusSince: iso(BASE - 12 * MIN) })} />
    );
    expect(container.textContent).toContain("12m");
    expect(container.textContent).not.toMatch(/\dd/);
  });
});
