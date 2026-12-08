"use client";

// hooks/use-now.ts
//
// A ticking "now" for live elapsed-time labels (the orders board's "In stage"
// column, the order-detail "since 14:05 · 12 min" header).
//
// ONE module-level interval shared by every subscriber through
// useSyncExternalStore — a 50-row board must not start 50 timers. The interval
// starts with the first subscriber and stops with the last. The server snapshot
// is null so SSR renders no elapsed value instead of a server-clock one that
// would mismatch on hydration.

import { useSyncExternalStore } from "react";

const DEFAULT_INTERVAL_MS = 15_000;

type Clock = {
  now: number;
  listeners: Set<() => void>;
  timer: ReturnType<typeof setInterval> | null;
  subscribe: (onChange: () => void) => () => void;
  getSnapshot: () => number;
};

const clocks = new Map<number, Clock>();

// subscribe/getSnapshot are created ONCE per interval and reused. An inline
// subscribe is a new function every render, so React unsubscribes and
// resubscribes each time — and if subscribing also refreshes `now`, the changed
// snapshot schedules another render: "Maximum update depth exceeded".
function clockFor(intervalMs: number): Clock {
  const existing = clocks.get(intervalMs);
  if (existing) return existing;
  const c: Clock = {
    now: Date.now(),
    listeners: new Set(),
    timer: null,
    subscribe: (onChange) => {
      c.listeners.add(onChange);
      if (!c.timer) {
        c.timer = setInterval(() => {
          c.now = Date.now();
          c.listeners.forEach((l) => l());
        }, intervalMs);
        // The clock may have sat idle (no subscribers) since its last tick —
        // or the wall clock moved (sleep/resume, a manual clock change, fake
        // timers in tests). Resync on the first subscriber, in EITHER
        // direction. Safe to do synchronously because subscribe is stable: React
        // notices the changed snapshot after subscribing and re-renders once.
        if (Math.abs(Date.now() - c.now) >= 1000) c.now = Date.now();
      }
      return () => {
        c.listeners.delete(onChange);
        if (c.listeners.size === 0 && c.timer) {
          clearInterval(c.timer);
          c.timer = null;
        }
      };
    },
    getSnapshot: () => c.now,
  };
  clocks.set(intervalMs, c);
  return c;
}

const getServerSnapshot = () => null;

export function useNow(intervalMs: number = DEFAULT_INTERVAL_MS): number | null {
  const clock = clockFor(intervalMs);
  return useSyncExternalStore(clock.subscribe, clock.getSnapshot, getServerSnapshot);
}
