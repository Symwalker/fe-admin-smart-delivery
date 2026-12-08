// Render tests for the admin Trip-events timeline (Feature #2 — order lifecycle).
//
// Verifies the component the admin uses to audit a delivery: it humanizes the
// per-step "time taken" (durationMs), renders the rider hand-off + actor +
// reason, and degrades to the loading / empty states.
//
// next-intl ships ESM (via @formatjs) that the project's jest transform doesn't
// un-ignore, so we mock useTranslations and resolve keys against the REAL en
// admin messages — exercising the component's label logic + humanizer + i18n
// keys without dragging in the ESM chain.

import React from "react";
import { act, render } from "@testing-library/react";
import enAdmin from "@/i18n/messages/en/admin";
import type { TripEvent } from "@/hooks/use-foodgo";

jest.mock("next-intl", () => {
  // Root messages mirror the app: the admin module lives under the "admin" key,
  // so component namespaces like "admin.orderDetail.tripEvents" resolve.
  // eslint-disable-next-line @typescript-eslint/no-var-requires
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

// Imported after the mock is declared (jest hoists the mock above imports anyway).
import { TripEventsTimeline } from "@/components/shared/trip-events-timeline";
import { formatStageStamp } from "@/components/shared/order-stage-clock";

type TripEventMessages = Record<string, string> & {
  eventType: Record<string, string>;
  completion: Record<string, string>;
};
const tEv = (enAdmin as unknown as { orderDetail: { tripEvents: TripEventMessages } }).orderDetail
  .tripEvents;
const tCompletion = tEv.completion;

const now = new Date("2026-06-06T10:00:00.000Z").toISOString();

const events: TripEvent[] = [
  {
    id: "e1",
    orderId: "o1",
    eventType: "assigned",
    actorType: "admin",
    actorId: "a1",
    actorName: "Admin User",
    fromStatus: "pending_assignment",
    toStatus: "assigned",
    fromRiderId: null,
    toRiderId: "r1",
    fromRiderName: null,
    toRiderName: "Ali Raza",
    reason: null,
    durationMs: null,
    sequence: 1,
    createdAt: now,
  },
  {
    id: "e2",
    orderId: "o1",
    eventType: "reassigned",
    actorType: "admin",
    actorId: "a1",
    actorName: "Admin User",
    fromStatus: "assigned",
    toStatus: "pending_assignment",
    fromRiderId: "r1",
    toRiderId: null,
    fromRiderName: "Ali Raza",
    toRiderName: null,
    reason: "rider offline",
    durationMs: 125000,
    sequence: 2,
    createdAt: now,
  },
];

const statusLabel = (s: string) => s;

describe("TripEventsTimeline (#2)", () => {
  it("renders rider hand-off, actor, reason and a humanized time-taken badge", () => {
    const { container } = render(<TripEventsTimeline events={events} statusLabel={statusLabel} />);

    // Rider hand-off + actor + reason are surfaced.
    expect(container.textContent).toContain("Ali Raza");
    expect(container.textContent).toContain("Admin User");
    expect(container.textContent).toContain("rider offline");

    // Exactly one "time taken" badge — only the reassigned event has durationMs>0
    // (the first event's durationMs is null and must NOT render a badge).
    const badges = container.querySelectorAll(`[title="${tEv.timeTaken}"]`);
    expect(badges).toHaveLength(1);
    // 125000 ms = 2m 5s → the humanized value carries both numbers.
    const badgeText = badges[0].textContent || "";
    expect(badgeText).toMatch(/2/);
    expect(badgeText).toMatch(/5/);

    // Numeric/duration content is forced LTR for RTL safety.
    expect(badges[0].getAttribute("dir")).toBe("ltr");
  });

  it("shows the empty state when there are no events", () => {
    const { container } = render(<TripEventsTimeline events={[]} statusLabel={statusLabel} />);
    expect(container.textContent).toContain(tEv.empty);
  });

  // ─── The completion row (the money leg) ──────────────────────────────────
  // The feed used to dead-end at "Delivered" while the header chip already read
  // "Completed", because nothing wrote a trip event when the order was settled.

  it("renders a RECORDED completion with how it closed and who confirmed it", () => {
    const completed: TripEvent = {
      id: "e3",
      orderId: "o1",
      eventType: "completed",
      actorType: "rider",
      actorId: "r1",
      actorName: "Ali Raza",
      fromStatus: "delivered",
      toStatus: "cod_settled",
      fromRiderId: null,
      toRiderId: null,
      fromRiderName: null,
      toRiderName: null,
      reason: null,
      durationMs: 300000,
      sequence: 3,
      createdAt: now,
      completionMode: "settled_with_vendor",
      confirmedByType: "vendor",
      confirmedByName: "Pizza Hut",
    };

    const { container } = render(
      <TripEventsTimeline events={[completed]} statusLabel={statusLabel} />
    );

    expect(container.textContent).toContain(tEv.eventType.completed);
    expect(container.textContent).toContain(tCompletion.settled_with_vendor);
    expect(container.textContent).toContain("Pizza Hut");
    // A recorded event must never carry the reconstruction disclosure.
    expect(container.textContent).not.toContain(tEv.derivedNote);
  });

  it("marks a DERIVED completion as reconstructed, on the row itself", () => {
    // The server rebuilt this line from the order's settlement timestamp because
    // no completion event was ever recorded. Rendering it as an ordinary event
    // would replace a gap in the history with a FALSE history — worse than the
    // gap. The disclosure must be readable text, not only a colour or a tooltip.
    const derived: TripEvent = {
      id: "derived:completed:o1",
      orderId: "o1",
      eventType: "completed",
      actorType: "system",
      actorId: null,
      actorName: null,
      fromStatus: "delivered",
      toStatus: "cod_settled",
      fromRiderId: null,
      toRiderId: null,
      fromRiderName: null,
      toRiderName: null,
      reason: null,
      durationMs: null,
      sequence: 3,
      createdAt: now,
      derived: true,
      completionMode: "settled_with_admin",
      // Unknowable for a historical order — omitted rather than invented.
      confirmedByType: null,
      confirmedByName: null,
    };

    const { container } = render(
      <TripEventsTimeline events={[derived]} statusLabel={statusLabel} />
    );

    expect(container.textContent).toContain(tEv.eventType.completed);
    expect(container.textContent).toContain(tCompletion.settled_with_admin);
    expect(container.textContent).toContain(tEv.derivedNote);
    // The long-form explanation is reachable from the row.
    expect(container.querySelector(`[title="${tEv.derivedTooltip}"]`)).not.toBeNull();
    // Nothing is invented for the confirmer.
    expect(container.textContent).not.toContain("Confirmed by");
  });

  it("says an online order was prepaid and names no confirmer", () => {
    const online: TripEvent = {
      id: "e4",
      orderId: "o1",
      eventType: "completed",
      actorType: "rider",
      actorId: "r1",
      actorName: "Ali Raza",
      fromStatus: "delivered",
      toStatus: "cod_settled",
      fromRiderId: null,
      toRiderId: null,
      fromRiderName: null,
      toRiderName: null,
      reason: null,
      durationMs: null,
      sequence: 3,
      createdAt: now,
      completionMode: "online_prepaid",
      confirmedByType: null,
      confirmedByName: null,
    };

    const { container } = render(
      <TripEventsTimeline events={[online]} statusLabel={statusLabel} />
    );
    expect(container.textContent).toContain(tCompletion.online_prepaid);
    expect(container.textContent).not.toContain("Confirmed by");
  });

  it("falls back to a neutral line for a completionMode it doesn't know", () => {
    // A newer backend must never leak a raw wire value at an operator.
    const future: TripEvent = {
      id: "e5",
      orderId: "o1",
      eventType: "completed",
      actorType: "system",
      actorId: null,
      actorName: null,
      fromStatus: null,
      toStatus: null,
      fromRiderId: null,
      toRiderId: null,
      fromRiderName: null,
      toRiderName: null,
      reason: null,
      durationMs: null,
      sequence: 1,
      createdAt: now,
      completionMode: "wallet_offset",
    };

    const { container } = render(
      <TripEventsTimeline events={[future]} statusLabel={statusLabel} />
    );
    expect(container.textContent).toContain(tCompletion.unknown);
    expect(container.textContent).not.toContain("wallet_offset");
  });

  it("localizes the in-flight event types instead of showing raw wire values", () => {
    // These five were absent from the label map, so each rendered as
    // "arrived at vendor" — the timeline's vocabulary drifting from the badges.
    const inflight: TripEvent[] = (
      ["arrived_at_vendor", "picked_up", "on_the_way", "arrived_at_customer"] as const
    ).map((eventType, i) => ({
      id: `f${i}`,
      orderId: "o1",
      eventType,
      actorType: "rider",
      actorId: "r1",
      actorName: "Ali Raza",
      fromStatus: null,
      toStatus: null,
      fromRiderId: null,
      toRiderId: null,
      fromRiderName: null,
      toRiderName: null,
      reason: null,
      durationMs: null,
      sequence: i + 1,
      createdAt: now,
    }));

    const { container } = render(
      <TripEventsTimeline events={inflight} statusLabel={statusLabel} />
    );
    for (const key of [
      "arrived_at_vendor",
      "picked_up",
      "on_the_way",
      "arrived_at_customer",
    ] as const) {
      expect(container.textContent).toContain(tEv.eventType[key]);
      expect(container.textContent).not.toContain(key.replace(/_/g, " "));
    }
  });

  it("hides the status arrow when both sides read the same", () => {
    // `on_route_to_pickup` and `arrived_at_vendor` both collapse to "Assigned",
    // and a completion recorded on an order whose status flip failed carries the
    // same status on both sides. "Assigned → Assigned" is noise, not a change.
    const sameSides: TripEvent = {
      id: "e6",
      orderId: "o1",
      eventType: "completed",
      actorType: "rider",
      actorId: "r1",
      actorName: "Ali Raza",
      fromStatus: "delivered",
      toStatus: "delivered",
      fromRiderId: null,
      toRiderId: null,
      fromRiderName: null,
      toRiderName: null,
      reason: null,
      durationMs: null,
      sequence: 1,
      createdAt: now,
    };

    const { container } = render(
      <TripEventsTimeline events={[sameSides]} statusLabel={statusLabel} />
    );
    // The label appears once (the status line), not twice around an arrow.
    expect(container.textContent?.match(/delivered/g) ?? []).toHaveLength(1);
  });

  it("shows the loading and error states", () => {
    const loading = render(<TripEventsTimeline events={[]} isLoading statusLabel={statusLabel} />);
    expect(loading.container.textContent).toContain(tEv.loading);

    const errored = render(<TripEventsTimeline events={[]} isError statusLabel={statusLabel} />);
    expect(errored.container.textContent).toContain(tEv.error);
  });
});

// ─── Order stage clock (2026-10-24) ─────────────────────────────────────────
// The rider's "start trip" tap now records an `on_route` row; every row shows
// its clock time beside the label; the header reads
// "Current status: X · since 14:05 · 12m" (no elapsed once the stage closed).

describe("TripEventsTimeline — stage clock", () => {
  type Hdr = { since: string; closedAt: string; eventType: Record<string, string> };
  const tHdr = tEv as unknown as Hdr;
  const BASE = new Date("2026-10-24T09:00:00.000Z").getTime();
  const TICK = 15_000;
  const MIN = 60_000;
  const strip = (s: string | null | undefined) => (s ?? "").replace(/[\u2068\u2069]/g, "");

  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(BASE);
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  const row = (over: Partial<TripEvent>): TripEvent => ({
    id: "s1",
    orderId: "o1",
    eventType: "assigned",
    actorType: "rider",
    actorId: "r1",
    actorName: "Ali Raza",
    fromStatus: null,
    toStatus: null,
    fromRiderId: null,
    toRiderId: null,
    fromRiderName: null,
    toRiderName: null,
    reason: null,
    durationMs: null,
    sequence: 1,
    createdAt: new Date(BASE).toISOString(),
    ...over,
  });

  it("⭐ labels an on_route row 'Rider Started Trip', never the raw wire value", () => {
    const { container } = render(
      <TripEventsTimeline
        events={[
          row({ eventType: "on_route", fromStatus: "assigned", toStatus: "on_route_to_pickup" }),
        ]}
        statusLabel={statusLabel}
      />
    );
    expect(tHdr.eventType.on_route).toBe("Rider Started Trip");
    expect(container.textContent).toContain(tHdr.eventType.on_route);
    expect(container.textContent).not.toContain("on route");
  });

  it("⭐ every row shows its own clock time beside the label, forced LTR", () => {
    const at1 = new Date(BASE - 30 * MIN).toISOString();
    const at2 = new Date(BASE - 25 * MIN).toISOString();
    const { container } = render(
      <TripEventsTimeline
        events={[
          row({ id: "a", eventType: "assigned", createdAt: at1 }),
          row({ id: "b", eventType: "on_route", createdAt: at2, sequence: 2 }),
        ]}
        statusLabel={statusLabel}
      />
    );
    const labels = Array.from(container.querySelectorAll("p.text-xs.font-semibold"));
    const onRoute = labels.find((p) => p.textContent?.startsWith(tHdr.eventType.on_route));
    expect(onRoute).toBeDefined();
    const stamp = onRoute!.querySelector('span[dir="ltr"]');
    expect(stamp?.textContent).toBe(formatStageStamp(at2));
    const assigned = labels.find((p) => p.textContent?.startsWith(tHdr.eventType.assigned));
    expect(assigned!.querySelector('span[dir="ltr"]')?.textContent).toBe(formatStageStamp(at1));
  });

  it("⭐ header reads 'since <time> · <elapsed>' for an open stage and ticks", () => {
    const since = new Date(BASE + TICK - 12 * MIN).toISOString();
    const { container } = render(
      <TripEventsTimeline
        events={[]}
        statusLabel={statusLabel}
        currentStatus="on_the_way"
        currentStatusSince={since}
      />
    );
    act(() => {
      jest.advanceTimersByTime(TICK);
    });
    const text = strip(container.textContent);
    expect(text).toContain(tHdr.since.replace("{time}", formatStageStamp(since)));
    expect(text).toContain("12m");

    act(() => {
      jest.advanceTimersByTime(4 * TICK);
    });
    expect(strip(container.textContent)).toContain("13m");
  });

  it("closed stage header reads 'at <time>' (same as the board) and drops the elapsed part", () => {
    const since = new Date(BASE - 3 * 60 * MIN).toISOString();
    const { container } = render(
      <TripEventsTimeline
        events={[]}
        statusLabel={statusLabel}
        currentStatus="completed"
        currentStatusSince={since}
      />
    );
    act(() => {
      jest.advanceTimersByTime(TICK);
    });
    const text = strip(container.textContent);
    expect(text).toContain(tHdr.closedAt.replace("{time}", formatStageStamp(since)));
    expect(text).not.toContain(tHdr.since.replace("{time}", formatStageStamp(since)));
    expect(text).not.toMatch(/\d+h|\d+m\b|<1m/);
  });

  it("delivered keeps ticking in the header (money leg still open)", () => {
    const since = new Date(BASE + TICK - 40 * MIN).toISOString();
    const { container } = render(
      <TripEventsTimeline
        events={[]}
        statusLabel={statusLabel}
        currentStatus="delivered"
        currentStatusSince={since}
      />
    );
    act(() => {
      jest.advanceTimersByTime(TICK);
    });
    expect(strip(container.textContent)).toContain("40m");
  });

  it.each([[null], [undefined], ["garbage"]])(
    "no usable since (%s) → header shows the status only, no 'since', no NaN",
    (since) => {
      const { container } = render(
        <TripEventsTimeline
          events={[]}
          statusLabel={statusLabel}
          currentStatus="assigned"
          currentStatusSince={since as string | null}
        />
      );
      act(() => {
        jest.advanceTimersByTime(TICK);
      });
      expect(container.textContent).toContain("assigned");
      expect(container.textContent).not.toContain(tHdr.since.replace(" {time}", ""));
      expect(container.textContent).not.toMatch(/NaN|Invalid/);
    }
  );
});
