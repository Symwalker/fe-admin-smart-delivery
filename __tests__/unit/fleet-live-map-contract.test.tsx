// ─── Live map part 2 — the admin side of the stage ring ──────────────────────
//
// The backend owns the data (tracking.service getFleetSnapshot with
// includeActiveOrders → `activeOrders: [{orderId, orderNumber, displayStatus,
// displayStatusSince}]`, `[]` idle, `null` enrichment failed). What the portal
// owns, and what this file pins:
//
//   1. useFleetSocket
//      • go-online: a just-arrived socket fix survives a snapshot that does not
//        list the rider yet, aged on BROWSER RECEIVE time — the bug was a fast
//        admin-PC clock wiping the rider (server `ts` vs browser `Date.now()`);
//      • a socket fix merges POSITION only: name / code / activeOrders survive;
//      • a re-seed takes identity + activeOrders from the snapshot and the
//        position from whichever copy is newer;
//      • order.* events → ONE debounced snapshot invalidation per burst;
//      • always the `fleet` room, zone filtered client-side;
//      • no-arg call does not loop (module-level EMPTY default);
//      • offline → online clears the "went offline at" stamp, so a fix stamped
//        at/before it (fix ts is server-stamped; API nodes' clocks can differ)
//        still shows the marker;
//      • zone switch: the go-online grace never carries a rider into a zone
//        view their fix does not serve; switching back to All shows everyone.
//   2. The palette (lib/orders/order-display): Okabe–Ito, one colour per
//      in-hand stage, green for the afterglow, neutral fallback.
//   3. FleetRiderMarker: one arc per order, clockwise from 12, full circle for
//      one, count badge at ≥2, no ring when idle / failed / stale; hover (mouse)
//      opens with a close grace, tap / click / Enter / Space toggle.
//   4. FleetRiderCard: rows (dot, order link, shared status label, stage clock),
//      loading / unavailable / idle states, rider link.
//   5. FleetStageLegend: shared labels, collapsible.
//   6. FleetMap: re-fits once per zone change; the empty-zone overlay shows only
//      for a selected zone whose snapshot loaded with no markers.
//
// i18n parity for admin.map lives in rider-admin-i18n-parity.test.ts.

import React from "react";
import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

// ── socket singleton (with onAny / offAny, like socket.io-client) ────────────
type Handler = (...args: unknown[]) => void;
const socketHandlers = new Map<string, Handler>();
const anyHandlers = new Set<Handler>();
const fakeSocket = {
  connected: true,
  connect: jest.fn(),
  emit: jest.fn(),
  on: (event: string, fn: Handler) => socketHandlers.set(event, fn),
  off: (event: string) => socketHandlers.delete(event),
  onAny: jest.fn((fn: Handler) => anyHandlers.add(fn)),
  offAny: jest.fn((fn: Handler) => anyHandlers.delete(fn)),
};
jest.mock("@/socket/socket.io", () => ({ __esModule: true, getSocketIO: () => fakeSocket }));

// next-intl over the REAL en catalogs (admin + shared), same approach as
// order-stage-clock.test.tsx.
jest.mock("next-intl", () => {
  const messages = {
    admin: require("@/i18n/messages/en/admin").default,
    shared: require("@/i18n/messages/en/shared").default,
  };
  const get = (obj: unknown, path: string): unknown =>
    path
      .split(".")
      .reduce<unknown>((o, k) => (o == null ? undefined : (o as Record<string, unknown>)[k]), obj);
  // ICU messages (plurals) go through intl-messageformat — the engine
  // next-intl itself uses — so a plural renders as it does in the app.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { IntlMessageFormat } = require("intl-messageformat");
  const interpolate = (str: string, values?: Record<string, unknown>) => {
    if (!values) return str;
    if (str.includes(", plural,")) return String(new IntlMessageFormat(str, "en").format(values));
    return str.replace(/\{(\w+)\}/g, (_m, k) => (values[k] != null ? String(values[k]) : `{${k}}`));
  };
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
jest.mock("next/navigation", () => ({ __esModule: true, usePathname: () => "/en/admin/live-map" }));
jest.mock("next/link", () => ({
  __esModule: true,
  default: ({ children, href, ...rest }: { children: React.ReactNode; href: string }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

// ── FleetMap harness (section 6) ─────────────────────────────────────────────
// MapLibre cannot run in jsdom. The fake <Map> exposes getMap() → recording
// fitBounds / flyTo, which is all FleetMap's auto-fit touches. The snapshot
// goes through the REAL useFleetSnapshot over a fake axios answering per zone.
const mockMapApi = { fitBounds: jest.fn(), flyTo: jest.fn() };
jest.mock("react-map-gl/maplibre", () => {
  const R = require("react");
  const FakeMap = R.forwardRef(
    ({ children }: { children: React.ReactNode }, ref: React.Ref<unknown>) => {
      R.useImperativeHandle(ref, () => ({ getMap: () => mockMapApi }));
      return <div data-testid="fake-map">{children}</div>;
    }
  );
  return {
    __esModule: true,
    default: FakeMap,
    Marker: ({ children }: { children: React.ReactNode }) => (
      <div data-testid="fleet-marker">{children}</div>
    ),
    NavigationControl: () => null,
  };
});
jest.mock("next-themes", () => ({
  __esModule: true,
  useTheme: () => ({ resolvedTheme: "light" }),
}));
/** zone key ("all" | zoneId) → riders; a zone not in the map stays loading forever. */
const mockFleetByZone = new Map<string, unknown[]>();
const mockAxiosGet = jest.fn((_url: string, cfg?: { params?: { zoneId?: string } }) => {
  const riders = mockFleetByZone.get(cfg?.params?.zoneId ?? "all");
  if (!riders) return new Promise(() => {});
  return Promise.resolve({ data: { count: riders.length, riders } });
});
jest.mock("@/lib/axios/axios-instance", () => ({
  __esModule: true,
  axiosInstance: {
    get: (url: string, cfg?: { params?: { zoneId?: string } }) => mockAxiosGet(url, cfg),
  },
}));

// Radix Popper measures its anchor.
class RO {
  observe() {}
  unobserve() {}
  disconnect() {}
}
(globalThis as unknown as { ResizeObserver: typeof RO }).ResizeObserver = RO;
// jsdom has no PointerEvent, so fireEvent.pointerEnter(..., { pointerType })
// would arrive WITHOUT pointerType and the mouse-vs-touch split would be
// untestable (a touch "hover" would look identical to a mouse one).
if (typeof window.PointerEvent === "undefined") {
  class PointerEventPolyfill extends MouseEvent {
    pointerType: string;
    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init);
      this.pointerType = init.pointerType ?? "";
    }
  }
  (window as unknown as { PointerEvent: unknown }).PointerEvent = PointerEventPolyfill;
}

import { useFleetSocket } from "@/hooks/use-fleet-socket";
import type { FleetActiveOrder, FleetRider } from "@/hooks/use-fleet-tracking";
import {
  FLEET_LEGEND_STAGES,
  ORDER_STAGE_MAP_COLORS,
  ORDER_STAGE_MAP_FALLBACK_COLOR,
  orderStageMapColor,
} from "@/lib/orders/order-display";
import { FleetRiderMarker, StageRing } from "@/components/shared/fleet-rider-marker";
import { FleetRiderCard } from "@/components/shared/fleet-rider-card";
import { FleetStageLegend } from "@/components/shared/fleet-stage-legend";
import { FleetMap } from "@/components/shared/fleet-map";
import {
  ALL_STAGES,
  FLEET_STAGE_FILTERS,
  riderMatchesSearch,
  riderMatchesStage,
  type FleetStageFilter,
} from "@/lib/map/fleet-stage-filter";

const RIDER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const SERVER_T0 = Date.parse("2026-10-24T12:00:00.000Z");
const iso = (ms: number) => new Date(ms).toISOString();

function makeClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false, refetchInterval: false, gcTime: Infinity } },
  });
}
function wrapperFor(client: QueryClient) {
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };
}
const fire = (event: string, payload: unknown) => {
  const h = socketHandlers.get(event);
  expect(h).toBeDefined();
  act(() => h!(payload));
};
const fireAny = (event: string, payload: unknown = {}) =>
  act(() => anyHandlers.forEach((h) => h(event, payload)));

const ORDERS: FleetActiveOrder[] = [
  {
    orderId: "o-1",
    orderNumber: "FG-100",
    displayStatus: "on_the_way",
    displayStatusSince: iso(SERVER_T0 - 4 * 60_000),
  },
  {
    orderId: "o-2",
    orderNumber: "FG-101",
    displayStatus: "assigned",
    displayStatusSince: iso(SERVER_T0 - 60_000),
  },
];
const rider = (over: Partial<FleetRider> = {}): FleetRider => ({
  riderId: RIDER_ID,
  fullName: "Asad Ali",
  code: "RDR-1",
  vehicleType: "bike",
  lat: 24.86,
  lng: 67.0,
  zoneIds: ["z-1"],
  ts: iso(SERVER_T0),
  activeOrders: ORDERS,
  ...over,
});
/** A bare socket fix, exactly what rider:location:update carries (no identity, no orders). */
const socketFix = (tsMs: number, over: Record<string, unknown> = {}) => ({
  riderId: RIDER_ID,
  tenantId: "foodgo",
  lat: 24.9,
  lng: 67.1,
  heading: null,
  speed: null,
  zoneIds: ["z-1"],
  ts: tsMs,
  ...over,
});

beforeEach(() => {
  jest.clearAllMocks();
  socketHandlers.clear();
  anyHandlers.clear();
});
afterEach(() => {
  jest.useRealTimers();
});

// ─── 1. useFleetSocket ────────────────────────────────────────────────────────

describe("useFleetSocket — the go-online rider appears and stays", () => {
  it("⭐ browser clock 10 s FAST: a just-received fix survives a snapshot that does not list the rider yet", () => {
    jest.useFakeTimers();
    jest.setSystemTime(SERVER_T0 + 10_000); // admin PC runs ahead of the server
    const client = makeClient();
    const EMPTY_A: FleetRider[] = [];
    const EMPTY_B: FleetRider[] = []; // the refetch, taken just before the fix landed
    const { result, rerender } = renderHook(({ snap }) => useFleetSocket(undefined, snap), {
      wrapper: wrapperFor(client),
      initialProps: { snap: EMPTY_A },
    });

    fire("rider:location:update", socketFix(SERVER_T0)); // server ts is 10 s "old" to the browser
    expect(result.current.positions.has(RIDER_ID)).toBe(true);

    rerender({ snap: EMPTY_B });
    expect(result.current.positions.has(RIDER_ID)).toBe(true);
  });

  it("…but the grace is bounded: a snapshot 5 s after the last RECEIVED fix that still lacks the rider removes it", () => {
    jest.useFakeTimers();
    jest.setSystemTime(SERVER_T0);
    const { result, rerender } = renderHook(({ snap }) => useFleetSocket(undefined, snap), {
      wrapper: wrapperFor(makeClient()),
      initialProps: { snap: [] as FleetRider[] },
    });
    fire("rider:location:update", socketFix(SERVER_T0));
    act(() => {
      jest.advanceTimersByTime(5_001);
    });
    rerender({ snap: [] as FleetRider[] });
    expect(result.current.positions.has(RIDER_ID)).toBe(false);
  });

  it("⭐ once the snapshot lists the rider, identity + activeOrders arrive and the newer socket position is kept", () => {
    jest.useFakeTimers();
    jest.setSystemTime(SERVER_T0 + 10_000);
    const { result, rerender } = renderHook(({ snap }) => useFleetSocket(undefined, snap), {
      wrapper: wrapperFor(makeClient()),
      initialProps: { snap: [] as FleetRider[] },
    });
    fire("rider:location:update", socketFix(SERVER_T0 + 2_000, { lat: 25.5 })); // newer than the snapshot copy

    rerender({ snap: [rider({ ts: iso(SERVER_T0), lat: 24.0 })] });
    const r = result.current.positions.get(RIDER_ID)!;
    expect(r).toMatchObject({
      fullName: "Asad Ali",
      code: "RDR-1",
      activeOrders: ORDERS,
      lat: 25.5,
    });
  });

  it("a snapshot copy NEWER than the socket entry wins outright", () => {
    const { result, rerender } = renderHook(({ snap }) => useFleetSocket(undefined, snap), {
      wrapper: wrapperFor(makeClient()),
      initialProps: { snap: [] as FleetRider[] },
    });
    fire("rider:location:update", socketFix(SERVER_T0 - 5_000, { lat: 20 }));
    rerender({ snap: [rider({ ts: iso(SERVER_T0), lat: 24.0 })] });
    expect(result.current.positions.get(RIDER_ID)).toMatchObject({
      lat: 24.0,
      activeOrders: ORDERS,
    });
  });

  it("⭐ a socket fix moves the pin but KEEPS fullName / code / vehicleType / activeOrders", () => {
    const SNAP = [rider()];
    const { result } = renderHook(() => useFleetSocket(undefined, SNAP), {
      wrapper: wrapperFor(makeClient()),
    });

    fire(
      "rider:location:update",
      socketFix(SERVER_T0 + 3_000, { lat: 24.95, lng: 67.2, heading: 45 })
    );

    expect(result.current.positions.get(RIDER_ID)).toEqual(
      expect.objectContaining({
        fullName: "Asad Ali",
        code: "RDR-1",
        vehicleType: "bike",
        activeOrders: ORDERS,
        lat: 24.95,
        lng: 67.2,
        heading: 45,
        ts: SERVER_T0 + 3_000,
      })
    );
  });

  it("an OLDER socket fix does not move the pin back", () => {
    const SNAP = [rider({ lat: 24.86 })];
    const { result } = renderHook(() => useFleetSocket(undefined, SNAP), {
      wrapper: wrapperFor(makeClient()),
    });
    fire("rider:location:update", socketFix(SERVER_T0 - 1_000, { lat: 10 }));
    expect(result.current.positions.get(RIDER_ID)!.lat).toBe(24.86);
  });

  it("⭐ offline → online → a fix stamped at/before the offline stamp (another API node's clock) still shows the marker", () => {
    const SNAP = [rider()];
    const { result } = renderHook(() => useFleetSocket(undefined, SNAP), {
      wrapper: wrapperFor(makeClient()),
    });

    fire("rider:availability", {
      available: false,
      rider: { id: RIDER_ID },
      ts: SERVER_T0 + 60_000,
    });
    expect(result.current.positions.has(RIDER_ID)).toBe(false);

    fire("rider:availability", {
      available: true,
      rider: { id: RIDER_ID },
      ts: SERVER_T0 + 120_000,
    });
    fire("rider:location:update", socketFix(SERVER_T0 + 50_000)); // server ts from a node whose clock trails the one that emitted 'offline'
    expect(result.current.positions.has(RIDER_ID)).toBe(true);
  });

  it("rider:connection online:true and a mock 'cleared' clear the offline stamp too", () => {
    const STABLE: FleetRider[] = [];
    const { result } = renderHook(() => useFleetSocket(undefined, STABLE), {
      wrapper: wrapperFor(makeClient()),
    });
    fire("rider:connection", { online: false, rider: { id: RIDER_ID }, ts: SERVER_T0 + 60_000 });
    fire("rider:location:update", socketFix(SERVER_T0 + 50_000));
    expect(result.current.positions.has(RIDER_ID)).toBe(false); // in-flight pre-offline fix: still blocked

    fire("rider:connection", { online: true, rider: { id: RIDER_ID }, ts: SERVER_T0 + 70_000 });
    fire("rider:location:update", socketFix(SERVER_T0 + 50_000));
    expect(result.current.positions.has(RIDER_ID)).toBe(true);

    fire("rider:location_integrity", {
      mocked: true,
      rider: { id: RIDER_ID },
      ts: SERVER_T0 + 80_000,
    });
    expect(result.current.positions.has(RIDER_ID)).toBe(false);
    fire("rider:location_integrity", {
      mocked: false,
      rider: { id: RIDER_ID },
      ts: SERVER_T0 + 90_000,
    });
    fire("rider:location:update", socketFix(SERVER_T0 + 75_000));
    expect(result.current.positions.has(RIDER_ID)).toBe(true);
  });
});

describe("useFleetSocket — order.* events refresh the stage ring", () => {
  it("⭐ a burst of order.* events → ONE fleet-snapshot invalidation, 400 ms after the last", () => {
    jest.useFakeTimers();
    const client = makeClient();
    const spy = jest.spyOn(client, "invalidateQueries");
    const STABLE: FleetRider[] = [];
    renderHook(() => useFleetSocket(undefined, STABLE), { wrapper: wrapperFor(client) });

    fireAny("order.delivered");
    act(() => {
      jest.advanceTimersByTime(100);
    });
    fireAny("order.cod_settled");
    fireAny("order.assigned");
    act(() => {
      jest.advanceTimersByTime(399);
    });
    expect(spy).not.toHaveBeenCalled();
    act(() => {
      jest.advanceTimersByTime(1);
    });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith({ queryKey: ["fleet-snapshot"] });
  });

  it("the invalidation is a PREFIX key: it reaches both the zoned and the all-zones snapshot queries", async () => {
    jest.useFakeTimers();
    const client = makeClient();
    client.setQueryData(["fleet-snapshot", "all"], { count: 0, riders: [] });
    client.setQueryData(["fleet-snapshot", "z-1"], { count: 0, riders: [] });
    const STABLE: FleetRider[] = [];
    renderHook(() => useFleetSocket(undefined, STABLE), { wrapper: wrapperFor(client) });
    fireAny("order.reassigned");
    await act(async () => {
      jest.advanceTimersByTime(400);
    });
    expect(client.getQueryState(["fleet-snapshot", "all"])!.isInvalidated).toBe(true);
    expect(client.getQueryState(["fleet-snapshot", "z-1"])!.isInvalidated).toBe(true);
  });

  it("non-order events (rider:*, settlement.*, chat) never invalidate", () => {
    jest.useFakeTimers();
    const client = makeClient();
    const spy = jest.spyOn(client, "invalidateQueries");
    const STABLE: FleetRider[] = [];
    renderHook(() => useFleetSocket(undefined, STABLE), { wrapper: wrapperFor(client) });
    fireAny("rider:location:update");
    fireAny("settlement.completed");
    fireAny("chat:message");
    fireAny("orders"); // not the `order.` prefix
    act(() => {
      jest.advanceTimersByTime(2_000);
    });
    expect(spy).not.toHaveBeenCalled();
  });

  it("unmount removes the onAny listener and cancels a pending invalidation", () => {
    jest.useFakeTimers();
    const client = makeClient();
    const spy = jest.spyOn(client, "invalidateQueries");
    const STABLE: FleetRider[] = [];
    const { unmount } = renderHook(() => useFleetSocket(undefined, STABLE), {
      wrapper: wrapperFor(client),
    });
    expect(anyHandlers.size).toBe(1);
    fireAny("order.delivered");
    unmount();
    expect(fakeSocket.offAny).toHaveBeenCalledTimes(1);
    expect(anyHandlers.size).toBe(0);
    act(() => {
      jest.advanceTimersByTime(1_000);
    });
    expect(spy).not.toHaveBeenCalled();
  });
});

describe("useFleetSocket — rooms and the zone filter", () => {
  it("⭐ a zoned map still subscribes ONLY to the fleet room (never the zone room)", () => {
    const STABLE: FleetRider[] = [];
    renderHook(() => useFleetSocket("z-1", STABLE), { wrapper: wrapperFor(makeClient()) });
    const subs = fakeSocket.emit.mock.calls.filter((c) => c[0] === "subscribe").map((c) => c[1]);
    expect(subs.length).toBeGreaterThan(0);
    for (const s of subs) expect(s).toEqual({ channel: "fleet" });
  });

  it("⭐ fixes are filtered by zoneIds client-side: out-of-zone and zone-less fixes never flicker on", () => {
    const STABLE: FleetRider[] = [];
    const { result } = renderHook(() => useFleetSocket("z-1", STABLE), {
      wrapper: wrapperFor(makeClient()),
    });

    fire("rider:location:update", socketFix(SERVER_T0, { riderId: "r-out", zoneIds: ["z-2"] }));
    fire("rider:location:update", socketFix(SERVER_T0, { riderId: "r-none", zoneIds: [] }));
    fire("rider:location:update", socketFix(SERVER_T0, { riderId: "r-undef", zoneIds: undefined }));
    fire(
      "rider:location:update",
      socketFix(SERVER_T0, { riderId: "r-in", zoneIds: ["z-2", "z-1"] })
    );

    expect([...result.current.positions.keys()]).toEqual(["r-in"]);
  });

  it("the all-zones map shows every fix", () => {
    const STABLE: FleetRider[] = [];
    const { result } = renderHook(() => useFleetSocket(undefined, STABLE), {
      wrapper: wrapperFor(makeClient()),
    });
    fire("rider:location:update", socketFix(SERVER_T0, { riderId: "r-x", zoneIds: [] }));
    expect(result.current.positions.has("r-x")).toBe(true);
  });
});

describe("useFleetSocket — no re-seed loop", () => {
  it("⭐ called with NO snapshot argument it renders a bounded number of times (module-level EMPTY default)", () => {
    const errors = jest.spyOn(console, "error").mockImplementation(() => {});
    let renders = 0;
    renderHook(
      () => {
        renders += 1;
        return useFleetSocket();
      },
      { wrapper: wrapperFor(makeClient()) }
    );
    expect(renders).toBeLessThan(6);
    expect(errors.mock.calls.flat().join(" ")).not.toMatch(/Maximum update depth/);
    errors.mockRestore();
  });
});

// The ZONE FILTER semantics (by design): a zone shows online riders whose
// ASSIGNED zoneIds include it; "All zones" shows every online rider, zone-less
// ones included. Every online rider pings every few seconds, so at the moment
// an admin picks a zone nearly everyone on the All map has a fix "received
// < 5 s ago" — the go-online grace used to carry ALL of them into the new view.
describe("useFleetSocket — switching the zone filter", () => {
  type P = { zone?: string; snap: FleetRider[] };
  const at = (riderId: string, zoneIds: string[]) =>
    rider({ riderId, zoneIds, activeOrders: [], ts: iso(SERVER_T0) });
  const ping = (riderId: string, zoneIds: string[], tsMs = SERVER_T0 + 1_000) =>
    fire("rider:location:update", socketFix(tsMs, { riderId, zoneIds }));
  const mount = (initialProps: P) =>
    renderHook(({ zone, snap }: P) => useFleetSocket(zone, snap), {
      wrapper: wrapperFor(makeClient()),
      initialProps,
    });
  const ids = (r: { current: { positions: LivePositionsLike } }) =>
    [...r.current.positions.keys()].sort();
  type LivePositionsLike = Map<string, FleetRider>;

  const ALL = [at("r-1", ["z-1"]), at("r-2", ["z-2"]), at("r-0", [])];

  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(SERVER_T0 + 2_000);
  });

  it("⭐ All → zone z-1: out-of-zone and zone-less riders drop at once, even though they pinged < 5 s ago", () => {
    const { result, rerender } = mount({ zone: undefined, snap: ALL });
    ping("r-1", ["z-1"]);
    ping("r-2", ["z-2"]);
    ping("r-0", []);

    const LOADING: FleetRider[] = []; // useFleetSnapshot(z-1) has no data yet
    rerender({ zone: "z-1", snap: LOADING });

    expect(result.current.positions.has("r-2")).toBe(false);
    expect(result.current.positions.has("r-0")).toBe(false);
  });

  it("…and once z-1's snapshot lands the map shows exactly z-1's riders", () => {
    const { result, rerender } = mount({ zone: undefined, snap: ALL });
    ping("r-1", ["z-1"]);
    ping("r-2", ["z-2"]);
    rerender({ zone: "z-1", snap: [] as FleetRider[] });
    rerender({ zone: "z-1", snap: [at("r-1", ["z-1"])] });
    expect(ids(result)).toEqual(["r-1"]);
  });

  it("⭐ zone z-1 → zone z-2: z-1's riders that pinged < 5 s ago drop at once", () => {
    const { result, rerender } = mount({ zone: "z-1", snap: [at("r-1", ["z-1"])] });
    ping("r-1", ["z-1"]);
    expect(result.current.positions.has("r-1")).toBe(true);

    rerender({ zone: "z-2", snap: [] as FleetRider[] });

    expect(result.current.positions.has("r-1")).toBe(false);
  });

  it("⭐ in a zone view, a just-online rider whose fix serves the zone survives a snapshot that lacks them", () => {
    const S1: FleetRider[] = [];
    const { result, rerender } = mount({ zone: "z-1", snap: S1 });
    ping("r-new", ["z-2", "z-1"]);
    rerender({ zone: "z-1", snap: [] as FleetRider[] }); // taken before r-new went online
    expect(result.current.positions.has("r-new")).toBe(true);
  });

  it("⭐ in a zone view, a rider carried over from the previous view whose fix does NOT serve the zone gets no grace", () => {
    // z-1 ⊂ the rider's zones on the All map; the admin picks z-3.
    const { result, rerender } = mount({ zone: undefined, snap: ALL });
    ping("r-1", ["z-1"]);
    rerender({ zone: "z-3", snap: [] as FleetRider[] });
    rerender({ zone: "z-3", snap: [] as FleetRider[] }); // z-3's (empty) snapshot lands
    expect(result.current.positions.size).toBe(0);
  });

  it("⭐ All zones grace is unchanged: just-online riders survive, zone-less ones included", () => {
    const { result, rerender } = mount({ zone: undefined, snap: [] as FleetRider[] });
    ping("r-0", []);
    ping("r-2", ["z-2"]);
    rerender({ zone: undefined, snap: [] as FleetRider[] });
    expect(ids(result)).toEqual(["r-0", "r-2"]);
  });

  it("⭐ zone → back to All: everyone online returns, zone-less riders included", () => {
    const { result, rerender } = mount({ zone: "z-1", snap: [at("r-1", ["z-1"])] });
    ping("r-2", ["z-2"]); // filtered on the z-1 map
    expect(ids(result)).toEqual(["r-1"]);

    rerender({ zone: undefined, snap: ALL });

    expect(ids(result)).toEqual(["r-0", "r-1", "r-2"]);
  });

  it("after the switch, a live fix of a rider who serves the new zone appears; one who does not, never flickers on", () => {
    const { result, rerender } = mount({ zone: undefined, snap: ALL });
    rerender({ zone: "z-2", snap: [] as FleetRider[] });
    ping("r-1", ["z-1"], SERVER_T0 + 3_000);
    ping("r-2", ["z-2"], SERVER_T0 + 3_000);
    expect(ids(result)).toEqual(["r-2"]);
  });

  // Journey: admin edits a rider's zone A→B while they are online. The backend
  // re-stamps their fixes with [B] on the next ping (rider:zonesAt) and the
  // snapshot filters on DB zones at once.
  it("⭐ zone edit A→B, B view: the rider appears on the next ping carrying [B]", () => {
    const { result } = mount({ zone: "z-2", snap: [] as FleetRider[] });
    ping("r-1", ["z-1"], SERVER_T0 + 1_000); // before the edit: ignored
    expect(result.current.positions.has("r-1")).toBe(false);
    ping("r-1", ["z-2"], SERVER_T0 + 4_000); // after the edit
    expect(result.current.positions.has("r-1")).toBe(true);
  });

  it("⭐ zone edit A→B, A view: the rider is gone by the first snapshot ≥ 5 s after their last in-zone fix, and never re-appears", () => {
    const { result, rerender } = mount({ zone: "z-1", snap: [at("r-1", ["z-1"])] });
    ping("r-1", ["z-1"], SERVER_T0 + 1_000); // last in-zone fix
    // edit lands; every later fix says [z-2] and is filtered out on this map
    ping("r-1", ["z-2"], SERVER_T0 + 4_000);
    act(() => {
      jest.advanceTimersByTime(5_000);
    });
    rerender({ zone: "z-1", snap: [] as FleetRider[] }); // DB-zone snapshot no longer lists r-1
    expect(result.current.positions.has("r-1")).toBe(false);
    ping("r-1", ["z-2"], SERVER_T0 + 8_000);
    expect(result.current.positions.has("r-1")).toBe(false);
  });
});

// ─── 2. Palette ───────────────────────────────────────────────────────────────

describe("live-map stage palette (lib/orders/order-display)", () => {
  // Copied from backend helpers/orderDisplay RIDER_ACTIVE_DISPLAY_STATUSES — the
  // stages the server can put on a ring (plus the afterglow end states).
  const BACKEND_RIDER_ACTIVE_DISPLAY = [
    "assigned",
    "arrived_at_vendor",
    "on_the_way",
    "arrived_at_customer",
  ];

  it("⭐ the exact Okabe–Ito assignment", () => {
    expect(ORDER_STAGE_MAP_COLORS).toEqual({
      assigned: "#0072B2",
      arrived_at_vendor: "#E69F00",
      on_the_way: "#56B4E9",
      arrived_at_customer: "#CC79A7",
      delivered: "#009E73",
      completed: "#009E73",
      settled: "#009E73",
    });
  });

  it("⭐ every stage the server can put on a ring has its OWN colour, distinct from the brand pin and from 'done'", () => {
    const active = BACKEND_RIDER_ACTIVE_DISPLAY.map(orderStageMapColor);
    expect(new Set(active).size).toBe(active.length);
    for (const c of active) {
      expect(c).not.toBe(ORDER_STAGE_MAP_FALLBACK_COLOR);
      expect(c.toUpperCase()).not.toBe("#F15922");
      expect(c).not.toBe(orderStageMapColor("delivered"));
    }
  });

  it("the afterglow end states share one green; an unknown value gets the neutral fallback", () => {
    expect(orderStageMapColor("completed")).toBe(orderStageMapColor("delivered"));
    expect(orderStageMapColor("settled")).toBe(orderStageMapColor("delivered"));
    expect(orderStageMapColor("some_future_stage")).toBe("#9CA3AF");
    expect(ORDER_STAGE_MAP_FALLBACK_COLOR).toBe("#9CA3AF");
  });

  it("the legend lists exactly the in-hand stages, in lifecycle order", () => {
    expect([...FLEET_LEGEND_STAGES]).toEqual(BACKEND_RIDER_ACTIVE_DISPLAY);
  });
});

// ─── 3. Marker ────────────────────────────────────────────────────────────────

const arcs = (container: HTMLElement) => [...container.querySelectorAll("[data-arc]")];
const arcColors = (container: HTMLElement) => arcs(container).map((a) => a.getAttribute("stroke"));

function Controlled({ r, stale = false }: { r: FleetRider; stale?: boolean }) {
  const [open, setOpen] = React.useState(false);
  return (
    <FleetRiderMarker
      rider={r}
      isFocused={false}
      stale={stale}
      open={open}
      onOpenChange={setOpen}
    />
  );
}
const orders = (...stages: string[]): FleetActiveOrder[] =>
  stages.map((s, i) => ({
    orderId: `o-${i}`,
    orderNumber: `FG-${i}`,
    displayStatus: s,
    displayStatusSince: null,
  }));

describe("FleetRiderMarker — the stage ring", () => {
  it("⭐ one order → one FULL circle in that stage's colour, no count badge", () => {
    const { container } = render(
      <Controlled r={rider({ activeOrders: orders("arrived_at_vendor") })} />
    );
    expect(arcs(container)).toHaveLength(1);
    expect(arcs(container)[0].tagName.toLowerCase()).toBe("circle");
    expect(arcColors(container)).toEqual(["#E69F00"]);
    expect(screen.queryByTestId("order-count-badge")).toBeNull();
  });

  it("⭐ three orders → three arcs in SERVER order with their colours, badge '3'", () => {
    const { container } = render(
      <Controlled
        r={rider({ activeOrders: orders("on_the_way", "assigned", "arrived_at_customer") })}
      />
    );
    expect(arcs(container)).toHaveLength(3);
    expect(arcs(container).every((a) => a.tagName.toLowerCase() === "path")).toBe(true);
    expect(arcColors(container)).toEqual(["#56B4E9", "#0072B2", "#CC79A7"]);
    expect(screen.getByTestId("order-count-badge")).toHaveTextContent("3");
  });

  it("two orders → badge '2'", () => {
    render(<Controlled r={rider({ activeOrders: orders("assigned", "assigned") })} />);
    expect(screen.getByTestId("order-count-badge")).toHaveTextContent("2");
  });

  it("⭐ arcs run clockwise from 12 o'clock: the first starts at the top, right of centre", () => {
    const { container } = render(<StageRing colors={["#0072B2", "#E69F00"]} />);
    const svg = container.querySelector("svg")!;
    const c = Number(svg.getAttribute("width")) / 2;
    const d = arcs(container)[0].getAttribute("d")!;
    const [, x, y] = /^M ([\d.-]+) ([\d.-]+)/.exec(d)!.map(Number);
    expect(y).toBeLessThan(c); // upper half
    expect(x).toBeGreaterThan(c); // just right of 12
    expect(d).toMatch(/ 0 [01] 1 /); // sweep-flag 1 = clockwise
  });

  it("⭐ idle ([]), failed (null) and missing (undefined) draw NO ring and NO badge", () => {
    for (const activeOrders of [[], null, undefined]) {
      const { container, unmount } = render(<Controlled r={rider({ activeOrders })} />);
      expect(container.querySelector("[data-testid='stage-ring']")).toBeNull();
      expect(screen.queryByTestId("order-count-badge")).toBeNull();
      unmount();
    }
  });

  it("⭐ a STALE rider shows no ring and no badge even while carrying orders", () => {
    const { container } = render(
      <Controlled r={rider({ activeOrders: orders("assigned", "on_the_way") })} stale />
    );
    expect(container.querySelector("[data-testid='stage-ring']")).toBeNull();
    expect(screen.queryByTestId("order-count-badge")).toBeNull();
  });

  it("an unknown stage still gets an arc, in the neutral fallback", () => {
    const { container } = render(<Controlled r={rider({ activeOrders: orders("teleporting") })} />);
    expect(arcColors(container)).toEqual(["#9CA3AF"]);
  });

  it("the pin is a labelled button naming the rider and the order count", () => {
    render(<Controlled r={rider()} />);
    expect(screen.getByRole("button", { name: "Asad Ali, 2 active orders" })).toBeInTheDocument();
  });

  // Direction of travel: a chevron driven by the enclosing AnimatedMarker's CSS
  // vars (components/shared/animated-marker.tsx), not a rotate on the disc.
  it("⭐ a live rider carries the heading chevron, gated on the marker's 'bearing known' var", () => {
    render(<Controlled r={rider({ heading: 90 })} />);
    const arrow = screen.getByTestId("marker-heading-arrow");
    expect(arrow).toHaveAttribute("aria-hidden", "true");
    expect(arrow.style.transform).toBe("rotate(var(--marker-bearing, 0deg))");
    // jsdom cannot parse var() in `opacity` (it reads back "NaN"; browsers take
    // it), so the live case can only be pinned as "not forced to 0".
    expect(arrow.style.opacity).not.toBe("0");
  });

  it("⭐ a STALE rider's chevron is hidden — a frozen arrow would claim a direction", () => {
    render(<Controlled r={rider({ heading: 90 })} stale />);
    expect(screen.getByTestId("marker-heading-arrow").style.opacity).toBe("0");
  });

  it("the disc no longer rotates with heading (the old counter-rotated icon showed nothing)", () => {
    const { container } = render(<Controlled r={rider({ heading: 135 })} />);
    const rotated = [...container.querySelectorAll<HTMLElement>("[style]")].filter((n) =>
      /rotate\(\s*-?135deg\)/.test(n.style.transform)
    );
    expect(rotated).toHaveLength(0);
  });
});

describe("FleetRiderMarker — opening the card", () => {
  const pin = () => screen.getByRole("button", { name: /active orders/ });
  const cardShown = () => screen.queryByText("Open rider") !== null;

  it("⭐ mouse hover opens; leaving closes after the 150 ms grace (not before)", () => {
    jest.useFakeTimers();
    render(<Controlled r={rider()} />);
    fireEvent.pointerEnter(pin(), { pointerType: "mouse" });
    expect(cardShown()).toBe(true);
    expect(pin()).toHaveAttribute("aria-expanded", "true");

    fireEvent.pointerLeave(pin(), { pointerType: "mouse" });
    act(() => {
      jest.advanceTimersByTime(149);
    });
    expect(cardShown()).toBe(true);
    act(() => {
      jest.advanceTimersByTime(1);
    });
    expect(cardShown()).toBe(false);
  });

  it("re-entering within the grace keeps it open", () => {
    jest.useFakeTimers();
    render(<Controlled r={rider()} />);
    fireEvent.pointerEnter(pin(), { pointerType: "mouse" });
    fireEvent.pointerLeave(pin(), { pointerType: "mouse" });
    act(() => {
      jest.advanceTimersByTime(100);
    });
    fireEvent.pointerEnter(pin(), { pointerType: "mouse" });
    act(() => {
      jest.advanceTimersByTime(500);
    });
    expect(cardShown()).toBe(true);
  });

  it("⭐ touch: pointerEnter does NOT open (no hover on touch); a tap (click) does", () => {
    render(<Controlled r={rider()} />);
    fireEvent.pointerEnter(pin(), { pointerType: "touch" });
    expect(cardShown()).toBe(false);
    fireEvent.click(pin());
    expect(cardShown()).toBe(true);
  });

  it("⭐ touch, real event sequence: tap opens, a second tap closes, a tap elsewhere leaves it closed", async () => {
    const user = userEvent.setup();
    render(
      <div>
        <button>elsewhere</button>
        <Controlled r={rider()} />
      </div>
    );
    await user.pointer([{ keys: "[TouchA]", target: pin() }]);
    expect(cardShown()).toBe(true);
    await user.pointer([{ keys: "[TouchA]", target: pin() }]);
    expect(cardShown()).toBe(false);
    await user.pointer([{ keys: "[TouchA]", target: screen.getByText("elsewhere") }]);
    expect(cardShown()).toBe(false);
  });

  it("desktop, real event sequence: hover opens; clicking elsewhere on the map closes it", async () => {
    const user = userEvent.setup();
    render(
      <div>
        <button>elsewhere</button>
        <Controlled r={rider()} />
      </div>
    );
    await user.hover(pin());
    expect(cardShown()).toBe(true);
    await user.click(screen.getByText("elsewhere"));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 200));
    });
    expect(cardShown()).toBe(false);
  });

  it("⭐ keyboard: Enter opens, Space closes", () => {
    render(<Controlled r={rider()} />);
    fireEvent.keyDown(pin(), { key: "Enter" });
    expect(cardShown()).toBe(true);
    fireEvent.keyDown(pin(), { key: " " });
    expect(cardShown()).toBe(false);
  });
});

// ─── 4. Card ──────────────────────────────────────────────────────────────────

describe("FleetRiderCard", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(SERVER_T0);
  });

  it("⭐ one row per order: colour dot, order-number link, the shared status label, the stage clock", () => {
    render(<FleetRiderCard rider={rider()} />);
    const rows = screen.getAllByRole("listitem");
    expect(rows).toHaveLength(2);

    const link = screen.getByRole("link", { name: "FG-100" });
    expect(link).toHaveAttribute("href", "/en/admin/orders/o-1");
    expect(rows[0]).toHaveTextContent("On the Way");
    expect(rows[1]).toHaveTextContent("Assigned");
    expect(
      (rows[0].querySelector("span[aria-hidden='true']") as HTMLElement).style.backgroundColor
    ).toBe("rgb(86, 180, 233)"); // #56B4E9
    // The clock is the board's OrderStageClock: an open stage, so not the "—" placeholder.
    expect(rows[0].textContent).not.toMatch(/—/);
    expect(rows[0].textContent).toMatch(/\d+m|<1m/);
  });

  it("an order without a number links by a short id; a null stage start shows the clock's dash", () => {
    render(
      <FleetRiderCard
        rider={rider({
          activeOrders: [
            {
              orderId: "abcdef12-3456-4789-8abc-def012345678",
              orderNumber: null,
              displayStatus: "assigned",
              displayStatusSince: null,
            },
          ],
        })}
      />
    );
    expect(screen.getByRole("link", { name: "abcdef12" })).toHaveAttribute(
      "href",
      "/en/admin/orders/abcdef12-3456-4789-8abc-def012345678"
    );
    expect(screen.getByRole("listitem")).toHaveTextContent("—");
  });

  it("the afterglow labels say Delivered vs Completed — the same words as the order board", () => {
    render(<FleetRiderCard rider={rider({ activeOrders: orders("delivered", "completed") })} />);
    const rows = screen.getAllByRole("listitem");
    expect(rows[0]).toHaveTextContent("Delivered");
    expect(rows[1]).toHaveTextContent("Completed");
  });

  it("⭐ undefined → 'Loading orders…', null → 'Order stage unavailable', [] → 'No active order'", () => {
    const { rerender } = render(<FleetRiderCard rider={rider({ activeOrders: undefined })} />);
    expect(screen.getByText("Loading orders…")).toBeInTheDocument();
    rerender(<FleetRiderCard rider={rider({ activeOrders: null })} />);
    expect(screen.getByText("Order stage unavailable")).toBeInTheDocument();
    rerender(<FleetRiderCard rider={rider({ activeOrders: [] })} />);
    expect(screen.getByText("No active order")).toBeInTheDocument();
    expect(screen.queryByRole("listitem")).toBeNull();
  });

  it("identity: name, code · vehicle, and a link to the rider page", () => {
    render(<FleetRiderCard rider={rider()} />);
    expect(screen.getByText("Asad Ali")).toBeInTheDocument();
    expect(screen.getByText("RDR-1")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open rider" })).toHaveAttribute(
      "href",
      `/en/admin/riders/${RIDER_ID}`
    );
  });

  it("falls back to the code when the name is missing", () => {
    render(<FleetRiderCard rider={rider({ fullName: undefined })} />);
    expect(screen.getAllByText("RDR-1").length).toBeGreaterThan(0);
  });
});

// ─── 5. Legend ────────────────────────────────────────────────────────────────

describe("FleetStageLegend", () => {
  it("⭐ open: the four stages with the shared labels and ring colours, then done / idle / multi", () => {
    render(<FleetStageLegend />);
    const items = screen.getAllByRole("listitem");
    expect(items.map((i) => i.textContent)).toEqual([
      "Assigned",
      "Arrived at Vendor",
      "On the Way",
      "Arrived at Customer",
      "Delivered / Completed (last 2 min)",
      "Available (no order)",
      "Split ring = several orders",
    ]);
    const swatch = items[0].querySelector("span") as HTMLElement;
    expect(swatch.style.border).toContain("rgb(0, 114, 178)"); // #0072B2
  });

  it("collapsed (the 320 px dashboard widget): only the 'Legend' toggle, which expands it", () => {
    render(<FleetStageLegend defaultOpen={false} />);
    expect(screen.queryByTestId("fleet-stage-legend")).toBeNull();
    const toggle = screen.getByRole("button", { name: "Legend" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(toggle);
    expect(screen.getByTestId("fleet-stage-legend")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Order stage" })).toHaveAttribute(
      "aria-expanded",
      "true"
    );
  });
});

// ─── 6. FleetMap — the zone filter on the map itself ─────────────────────────
//
// The map auto-fitted only on FIRST load, so after picking a zone its riders
// could be entirely off-screen; it now re-fits once per zone change. A zone
// with nobody online says so ("admin.map.noRiders") — but only once that zone's
// snapshot has loaded, never while loading, and never on All zones.
describe("FleetMap — zone switch: re-fit and the empty-zone overlay", () => {
  type MapProps = { zoneId?: string };
  const NO_RIDERS = "No active riders in this zone.";
  const live = (riderId: string, zoneIds: string[], lat: number, lng: number): FleetRider => ({
    riderId,
    fullName: riderId,
    lat,
    lng,
    zoneIds,
    ts: new Date().toISOString(), // not stale
    activeOrders: [],
  });
  // Two Karachi riders in z-1, one Lahore rider in z-2, one zone-less.
  const Z1 = [live("r-1a", ["z-1"], 24.8, 67.0), live("r-1b", ["z-1"], 24.9, 67.1)];
  const Z2 = [live("r-2", ["z-2"], 31.5, 74.3)];
  const NONE = [live("r-0", [], 33.6, 73.0)];

  function mountMap(initial: MapProps) {
    const client = makeClient();
    const view = render(<FleetMap {...initial} />, { wrapper: wrapperFor(client) });
    return {
      ...view,
      setZone: (zoneId?: string) => view.rerender(<FleetMap zoneId={zoneId} />),
    };
  }
  const markerCount = () => screen.queryAllByTestId("fleet-marker").length;

  beforeEach(() => {
    mockFleetByZone.clear();
    mockMapApi.fitBounds.mockClear();
    mockMapApi.flyTo.mockClear();
    mockFleetByZone.set("all", [...Z1, ...Z2, ...NONE]);
    mockFleetByZone.set("z-1", Z1);
    mockFleetByZone.set("z-2", Z2);
    mockFleetByZone.set("z-empty", []);
  });

  it("first load fits once to every rider on the All map", async () => {
    mountMap({});
    expect(await screen.findAllByTestId("fleet-marker")).toHaveLength(4);
    expect(mockMapApi.fitBounds).toHaveBeenCalledTimes(1);
    expect(mockMapApi.fitBounds).toHaveBeenLastCalledWith(
      [
        [67.0, 24.8],
        [74.3, 33.6],
      ],
      { padding: 60, maxZoom: 15 }
    );
  });

  it("⭐ All → z-1: the map re-fits to z-1's riders only", async () => {
    const { setZone } = mountMap({});
    await screen.findAllByTestId("fleet-marker");
    mockMapApi.fitBounds.mockClear();

    setZone("z-1");
    await waitForMarkers(2);

    expect(mockMapApi.fitBounds).toHaveBeenLastCalledWith(
      [
        [67.0, 24.8],
        [67.1, 24.9],
      ],
      { padding: 60, maxZoom: 15 }
    );
  });

  it("⭐ z-1 → z-2 (one rider): flies to that rider", async () => {
    const { setZone } = mountMap({ zoneId: "z-1" });
    await waitForMarkers(2);
    setZone("z-2");
    await waitForMarkers(1);
    expect(mockMapApi.flyTo).toHaveBeenLastCalledWith({ center: [74.3, 31.5], zoom: 15 });
  });

  it("a later snapshot / live fix in the SAME zone does not re-fit (the admin's pan is kept)", async () => {
    const client = makeClient();
    render(<FleetMap zoneId="z-1" />, { wrapper: wrapperFor(client) });
    await waitForMarkers(2);
    const fits = mockMapApi.fitBounds.mock.calls.length;
    fire(
      "rider:location:update",
      socketFix(Date.now(), { riderId: "r-1a", zoneIds: ["z-1"], lat: 24.7 })
    );
    await act(async () => {
      await client.refetchQueries({ queryKey: ["fleet-snapshot"] });
    });
    expect(mockMapApi.fitBounds.mock.calls.length).toBe(fits);
    expect(mockMapApi.flyTo).not.toHaveBeenCalled();
  });

  it("⭐ a zone whose snapshot loaded with nobody online shows the empty-zone overlay", async () => {
    mountMap({ zoneId: "z-empty" });
    expect(await screen.findByText(NO_RIDERS)).toBeInTheDocument();
    expect(markerCount()).toBe(0);
  });

  it("⭐ no overlay while the zone's snapshot is still loading", async () => {
    mockFleetByZone.delete("z-1"); // never resolves
    mountMap({ zoneId: "z-1" });
    await act(async () => {
      await Promise.resolve();
    });
    expect(mockAxiosGet).toHaveBeenCalled();
    expect(screen.queryByText(NO_RIDERS)).toBeNull();
  });

  it("⭐ no overlay on All zones, even with nobody online", async () => {
    mockFleetByZone.set("all", []);
    mountMap({});
    await act(async () => {
      await Promise.resolve();
    });
    await waitFor(() => expect(mockAxiosGet).toHaveBeenCalled());
    expect(screen.queryByText(NO_RIDERS)).toBeNull();
  });

  it("no overlay when the zone has riders; it appears on switching to an empty zone and goes on switching back", async () => {
    const { setZone } = mountMap({ zoneId: "z-1" });
    await waitForMarkers(2);
    expect(screen.queryByText(NO_RIDERS)).toBeNull();

    setZone("z-empty");
    expect(await screen.findByText(NO_RIDERS)).toBeInTheDocument();

    setZone(undefined);
    await waitForMarkers(4);
    expect(screen.queryByText(NO_RIDERS)).toBeNull();
  });

  // On the All map every online rider pings every few seconds, so at the moment
  // a zone is picked SOME of its riders have a fix < 5 s old and survive the
  // re-seed (correctly — no flicker). The fit must still wait for the zone's
  // snapshot: fitting to those early survivors (often one → flyTo zoom 15)
  // spends the once-per-zone fit, and the rest of the zone lands off-screen —
  // the very bug the re-fit was meant to fix.
  it("⭐ All → z-1 while only ONE of z-1's riders pinged < 5 s ago: the fit covers z-1's whole snapshot", async () => {
    let releaseZ1: (v: unknown) => void = () => {};
    const { setZone } = mountMap({});
    await waitForMarkers(4);
    fire(
      "rider:location:update",
      socketFix(Date.now(), { riderId: "r-1a", zoneIds: ["z-1"], lat: 24.8, lng: 67.0 })
    );
    mockAxiosGet.mockImplementationOnce(
      () =>
        new Promise((r) => {
          releaseZ1 = r;
        })
    );
    mockMapApi.fitBounds.mockClear();
    mockMapApi.flyTo.mockClear();

    setZone("z-1");
    await act(async () => {
      releaseZ1({ data: { count: 2, riders: Z1 } });
    });
    await waitForMarkers(2);

    expect(mockMapApi.fitBounds).toHaveBeenLastCalledWith(
      [
        [67.0, 24.8],
        [67.1, 24.9],
      ],
      { padding: 60, maxZoom: 15 }
    );
  });

  async function waitForMarkers(n: number) {
    await waitFor(() => expect(markerCount()).toBe(n));
  }
});

// ─── 7. Order-stage filter (dashboard widget + Live Map tab) ─────────────────
describe("FleetMap — order-stage filter", () => {
  const NO_STAGE_RIDERS = "No riders in this order stage.";
  const at = (riderId: string, lat: number, active: FleetRider["activeOrders"]): FleetRider => ({
    riderId,
    fullName: riderId,
    lat,
    lng: 67.0,
    zoneIds: ["z-1"],
    ts: new Date().toISOString(),
    activeOrders: active,
  });
  const ASSIGNED = at("r-assigned", 24.8, orders("assigned"));
  const SPLIT = at("r-split", 24.81, orders("on_the_way", "assigned"));
  const VENDOR = at("r-vendor", 24.82, orders("arrived_at_vendor"));
  const IDLE = at("r-idle", 24.83, []);
  const UNKNOWN = at("r-unknown", 24.84, null);

  const markerIds = () =>
    screen
      .queryAllByTestId("fleet-marker")
      // The marker's accessible name starts with the rider's name (= id here).
      .map((m) => m.querySelector("[aria-label]")?.getAttribute("aria-label") ?? "");
  const markerCount = () => screen.queryAllByTestId("fleet-marker").length;
  async function waitForMarkers(n: number) {
    await waitFor(() => expect(markerCount()).toBe(n));
  }

  function mountMap(stage?: FleetStageFilter, zoneId?: string) {
    const client = makeClient();
    const view = render(<FleetMap stage={stage} zoneId={zoneId} />, {
      wrapper: wrapperFor(client),
    });
    return {
      ...view,
      setStage: (s?: FleetStageFilter) => view.rerender(<FleetMap stage={s} zoneId={zoneId} />),
    };
  }

  beforeEach(() => {
    mockFleetByZone.clear();
    mockMapApi.fitBounds.mockClear();
    mockMapApi.flyTo.mockClear();
    mockFleetByZone.set("all", [ASSIGNED, SPLIT, VENDOR, IDLE, UNKNOWN]);
  });

  it("no stage (All Stages) shows every online rider", async () => {
    mountMap();
    await waitForMarkers(5);
  });

  it("⭐ 'Assigned' shows only riders holding an assigned order — a split-ring rider included", async () => {
    mountMap("assigned");
    await waitForMarkers(2);
    expect(markerIds().join(" ")).toMatch(/r-assigned/);
    expect(markerIds().join(" ")).toMatch(/r-split/);
  });

  it("'Arrived at Vendor' → only that rider; 'Available' → only the idle rider", async () => {
    const { setStage } = mountMap("arrived_at_vendor");
    await waitForMarkers(1);
    setStage("idle");
    await waitForMarkers(1);
    expect(markerIds().join(" ")).toMatch(/r-idle/);
  });

  it("⭐ a rider whose stages are unknown (null) is hidden under any specific stage", async () => {
    const { setStage } = mountMap("idle");
    await waitForMarkers(1);
    expect(markerIds().join(" ")).not.toMatch(/r-unknown/);
    setStage(ALL_STAGES);
    await waitForMarkers(5);
  });

  it("⭐ a stage nobody is in shows the stage overlay (even on All zones)", async () => {
    mountMap("arrived_at_customer");
    expect(await screen.findByText(NO_STAGE_RIDERS)).toBeInTheDocument();
    expect(markerCount()).toBe(0);
  });

  it("⭐ changing the stage re-fits the map to the riders left in view", async () => {
    const { setStage } = mountMap();
    await waitForMarkers(5);
    mockMapApi.fitBounds.mockClear();
    mockMapApi.flyTo.mockClear();

    setStage("assigned");
    await waitForMarkers(2);
    expect(mockMapApi.fitBounds).toHaveBeenLastCalledWith(
      [
        [67.0, 24.8],
        [67.0, 24.81],
      ],
      { padding: 60, maxZoom: 15 }
    );

    setStage("arrived_at_vendor");
    await waitForMarkers(1);
    expect(mockMapApi.flyTo).toHaveBeenLastCalledWith({ center: [67.0, 24.82], zoom: 15 });
  });
});

describe("riderMatchesStage", () => {
  const r = (active: FleetRider["activeOrders"]): FleetRider => ({
    riderId: "r",
    lat: 0,
    lng: 0,
    zoneIds: [],
    ts: new Date().toISOString(),
    activeOrders: active,
  });
  it("All / undefined matches everyone, unknown stages included", () => {
    for (const a of [orders("assigned"), [], null, undefined]) {
      expect(riderMatchesStage(r(a), ALL_STAGES)).toBe(true);
      expect(riderMatchesStage(r(a), undefined)).toBe(true);
    }
  });
  it("a specific stage matches when ANY order is in it", () => {
    expect(riderMatchesStage(r(orders("on_the_way", "assigned")), "assigned")).toBe(true);
    expect(riderMatchesStage(r(orders("on_the_way")), "assigned")).toBe(false);
    expect(riderMatchesStage(r([]), "assigned")).toBe(false);
  });
  it("idle = online with no order; null / undefined (unknown) never match a specific stage", () => {
    expect(riderMatchesStage(r([]), "idle")).toBe(true);
    expect(riderMatchesStage(r(orders("assigned")), "idle")).toBe(false);
    expect(riderMatchesStage(r(null), "idle")).toBe(false);
    expect(riderMatchesStage(r(undefined), "assigned")).toBe(false);
  });
  it("offers the legend's stages in lifecycle order, then Available", () => {
    expect(FLEET_STAGE_FILTERS).toEqual([
      "assigned",
      "arrived_at_vendor",
      "on_the_way",
      "arrived_at_customer",
      "idle",
    ]);
  });
});

describe("FleetMap — rider name search", () => {
  const NO_MATCH = "No online rider matches this search.";
  const rider = (
    riderId: string,
    fullName: string | undefined,
    lat: number,
    active: FleetRider["activeOrders"] = []
  ): FleetRider => ({
    riderId,
    fullName,
    code: `RDR-${riderId}`,
    lat,
    lng: 73.0,
    zoneIds: ["z-1"],
    ts: new Date().toISOString(),
    activeOrders: active,
  });
  const markerCount = () => screen.queryAllByTestId("fleet-marker").length;
  async function waitForMarkers(n: number) {
    await waitFor(() => expect(markerCount()).toBe(n));
  }
  function mountMap(search: string, stage?: FleetStageFilter) {
    const view = render(<FleetMap search={search} stage={stage} />, {
      wrapper: wrapperFor(makeClient()),
    });
    return {
      setSearch: (q: string) => view.rerender(<FleetMap search={q} stage={stage} />),
    };
  }

  beforeEach(() => {
    mockFleetByZone.clear();
    mockMapApi.fitBounds.mockClear();
    mockMapApi.flyTo.mockClear();
    mockFleetByZone.set("all", [
      rider("a", "Muhammad Ahmed", 33.6, orders("assigned")),
      rider("b", "Ahmed Raza", 33.7),
      rider("c", "Bilal Khan", 33.8, orders("assigned")),
    ]);
  });

  it("⭐ typing a name narrows the map, case-insensitively, and flies to a single match", async () => {
    const { setSearch } = mountMap("");
    await waitForMarkers(3);
    setSearch("  AHMED ");
    await waitForMarkers(2);
    setSearch("bilal");
    await waitForMarkers(1);
    expect(mockMapApi.flyTo).toHaveBeenLastCalledWith({ center: [73.0, 33.8], zoom: 15 });
  });

  it("matches the rider code too", async () => {
    mountMap("rdr-b");
    await waitForMarkers(1);
  });

  it("⭐ combines with the stage filter", async () => {
    mountMap("ahmed", "assigned");
    await waitForMarkers(1);
  });

  it("no match → the search overlay, not an empty map", async () => {
    mountMap("zzz");
    expect(await screen.findByText(NO_MATCH)).toBeInTheDocument();
    expect(markerCount()).toBe(0);
  });
});

describe("riderMatchesSearch", () => {
  const r = (fullName?: string, code?: string): FleetRider => ({
    riderId: "r",
    fullName,
    code,
    lat: 0,
    lng: 0,
    zoneIds: [],
    ts: new Date().toISOString(),
  });
  it("empty / whitespace search matches everyone, unnamed riders included", () => {
    expect(riderMatchesSearch(r(), "")).toBe(true);
    expect(riderMatchesSearch(r(), "   ")).toBe(true);
    expect(riderMatchesSearch(r(), undefined)).toBe(true);
  });
  it("name or code, case-insensitive, partial", () => {
    expect(riderMatchesSearch(r("Muhammad Ahmed"), "mmad ah")).toBe(true);
    expect(riderMatchesSearch(r("X", "RDR-0042"), "0042")).toBe(true);
    expect(riderMatchesSearch(r("X", "RDR-0042"), "bilal")).toBe(false);
  });
  it("a rider with no name yet does not match a real search", () => {
    expect(riderMatchesSearch(r(undefined, undefined), "ahmed")).toBe(false);
  });
});
