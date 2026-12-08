// ─── Rider mock location: the admin side of the contract ─────────────────────
//
// The backend owns the verdict (riderService.reportMockLocation): EDGES only,
// one `rider:location_integrity` to tenant:<id>:fleet + watch:rider:<id>, the
// rider's live position dropped on detection, and riders with a live marker
// excluded from nearby-riders with a `mockLocationCount`. What the portal owns,
// and what this file pins:
//
//   1. useRiderAvailabilityLive: a WARNING toast + chime on mocked, a quiet
//      SUCCESS on cleared, ONE toast id per rider so cleared replaces detected,
//      every rider-status view refreshed either way, listener removed on unmount;
//   2. useFleetSocket: the marker is dropped on mocked (not left frozen on the
//      last pre-mock fix), kept on cleared, and a fix stamped before the
//      detection cannot resurrect it while a later genuine fix does;
//   3. the payload type matches what realtime.service.emitRiderLocationIntegrity
//      sends (fixture copied from it).
//
// i18n parity for liveAlerts.riderMockLocation* / orderDetail.mockLocationHidden
// lives in rider-admin-i18n-parity.test.ts.

import React from "react";
import { renderHook, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

type Handler = (payload: unknown) => void;
const socketHandlers = new Map<string, Handler>();
const fakeSocket = {
  connected: true,
  connect: jest.fn(),
  emit: jest.fn(),
  on: (event: string, fn: Handler) => socketHandlers.set(event, fn),
  off: (event: string) => socketHandlers.delete(event),
};
jest.mock("@/socket/socket.io", () => ({
  __esModule: true,
  getSocketIO: () => fakeSocket,
}));
const playAlertSound = jest.fn();
jest.mock("@/lib/sound/play-alert", () => ({
  __esModule: true,
  playAlertSound: () => playAlertSound(),
}));
const toastWarning = jest.fn();
const toastSuccess = jest.fn();
jest.mock("sonner", () => ({
  __esModule: true,
  toast: {
    warning: (...a: unknown[]) => toastWarning(...a),
    success: (...a: unknown[]) => toastSuccess(...a),
  },
}));
jest.mock("next-intl", () => ({
  __esModule: true,
  useTranslations: (ns: string) => {
    const t = (key: string, args?: Record<string, unknown>) =>
      `${ns}.${key}${args ? ` ${JSON.stringify(args)}` : ""}`;
    t.has = () => true;
    return t;
  },
}));

// Imported AFTER the mocks so the hooks bind to the stubs.
import {
  useRiderAvailabilityLive,
  type RiderLocationIntegrityPayload,
} from "@/hooks/use-rider-availability-live";
import { useFleetSocket } from "@/hooks/use-fleet-socket";
import type { FleetRider } from "@/hooks/use-fleet-tracking";

const RIDER_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

// Shape copied from backend realtime.service.emitRiderLocationIntegrity.
const integrity = (
  mocked: boolean,
  ts = 2_000,
  via: RiderLocationIntegrityPayload["via"] = "socket"
): RiderLocationIntegrityPayload => ({
  event: "rider:location_integrity",
  tenantId: "foodgo",
  mocked,
  via,
  rider: { id: RIDER_ID, code: "RDR-9", name: "Bilal Spoof", availabilityStatus: "available" },
  ts,
});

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
const invalidatedKeys = (spy: jest.SpyInstance): string[] =>
  spy.mock.calls
    .map((c) => (c[0] as { queryKey?: unknown[] } | undefined)?.queryKey)
    .filter((k): k is unknown[] => Array.isArray(k))
    .map((k) => JSON.stringify(k));

const fire = (event: string, payload: unknown) => {
  const h = socketHandlers.get(event);
  expect(h).toBeDefined();
  act(() => h!(payload));
};

beforeEach(() => {
  jest.clearAllMocks();
  socketHandlers.clear();
});

// ─── 1. Live alert ────────────────────────────────────────────────────────────

describe("useRiderAvailabilityLive — rider:location_integrity", () => {
  it("⭐ mocked → warning toast with the chime, naming the rider", () => {
    renderHook(() => useRiderAvailabilityLive(), { wrapper: wrapperFor(makeClient()) });
    fire("rider:location_integrity", integrity(true));

    expect(playAlertSound).toHaveBeenCalledTimes(1);
    expect(toastWarning).toHaveBeenCalledTimes(1);
    const [message, opts] = toastWarning.mock.calls[0];
    expect(message).toBe(
      'admin.liveAlerts.riderMockLocation {"name":"Bilal Spoof","code":"RDR-9"}'
    );
    expect(opts).toMatchObject({ id: `rider-mock-${RIDER_ID}` });
    expect(toastSuccess).not.toHaveBeenCalled();
  });

  it("⭐ cleared → a quiet success toast that REPLACES the warning (same id, no chime)", () => {
    renderHook(() => useRiderAvailabilityLive(), { wrapper: wrapperFor(makeClient()) });
    fire("rider:location_integrity", integrity(true));
    fire("rider:location_integrity", integrity(false, 3_000));

    expect(playAlertSound).toHaveBeenCalledTimes(1);
    expect(toastSuccess).toHaveBeenCalledTimes(1);
    const [message, opts] = toastSuccess.mock.calls[0];
    expect(message).toBe(
      'admin.liveAlerts.riderMockLocationCleared {"name":"Bilal Spoof","code":"RDR-9"}'
    );
    expect(opts.id).toBe(toastWarning.mock.calls[0][1].id);
  });

  it("falls back to the rider code when the name is blank", () => {
    renderHook(() => useRiderAvailabilityLive(), { wrapper: wrapperFor(makeClient()) });
    const p = integrity(true);
    p.rider.name = "  ";
    fire("rider:location_integrity", p);
    expect(toastWarning.mock.calls[0][0]).toContain('"name":"RDR-9"');
  });

  it("⭐ refreshes every rider-status view either way (nearby-riders included — the count changes)", () => {
    const client = makeClient();
    const spy = jest.spyOn(client, "invalidateQueries");
    renderHook(() => useRiderAvailabilityLive(), { wrapper: wrapperFor(client) });

    for (const mocked of [true, false]) {
      spy.mockClear();
      fire("rider:location_integrity", integrity(mocked));
      const keys = invalidatedKeys(spy);
      for (const k of [
        ["admin-riders"],
        ["fleet-snapshot"],
        ["nearby-riders"],
        ["dashboard-stats"],
        ["rider", RIDER_ID],
      ]) {
        expect({ mocked, key: k, invalidated: keys.includes(JSON.stringify(k)) }).toEqual({
          mocked,
          key: k,
          invalidated: true,
        });
      }
    }
  });

  it("a malformed payload never throws (socket input is untrusted)", () => {
    renderHook(() => useRiderAvailabilityLive(), { wrapper: wrapperFor(makeClient()) });
    expect(() => fire("rider:location_integrity", undefined)).not.toThrow();
    expect(() => fire("rider:location_integrity", { mocked: true })).not.toThrow();
  });

  it("disabled (non-operator) → never subscribes", () => {
    renderHook(() => useRiderAvailabilityLive({ enabled: false }), {
      wrapper: wrapperFor(makeClient()),
    });
    expect(socketHandlers.has("rider:location_integrity")).toBe(false);
  });

  it("unsubscribes on unmount (no leaked listener)", () => {
    const { unmount } = renderHook(() => useRiderAvailabilityLive(), {
      wrapper: wrapperFor(makeClient()),
    });
    expect(socketHandlers.has("rider:location_integrity")).toBe(true);
    unmount();
    expect(socketHandlers.has("rider:location_integrity")).toBe(false);
  });
});

// ─── 2. Fleet map ─────────────────────────────────────────────────────────────

describe("useFleetSocket — the marker of a mock-located rider", () => {
  const fix = (ts: number, lat = 24.86): FleetRider =>
    ({
      riderId: RIDER_ID,
      lat,
      lng: 67.0,
      heading: null,
      speed: null,
      zoneIds: [],
      ts,
    }) as unknown as FleetRider;
  const tsOf = (iso: number) => new Date(iso).toISOString();
  // STABLE snapshot arrays: the hook re-seeds whenever the array identity
  // changes, so a fresh `[]` per render (inline literal or the parameter
  // default) re-renders forever. Real callers pass a memoised query result.
  const EMPTY: FleetRider[] = [];
  const ONE: FleetRider[] = [fix(1_000)];

  it("⭐ mocked → the marker is removed at once", () => {
    const { result } = renderHook(() => useFleetSocket(undefined, ONE), {
      wrapper: wrapperFor(makeClient()),
    });
    expect(result.current.positions.has(RIDER_ID)).toBe(true);

    fire("rider:location_integrity", integrity(true, 2_000));

    expect(result.current.positions.has(RIDER_ID)).toBe(false);
  });

  it("cleared → nothing removed (the marker comes back with the next genuine fix)", () => {
    const { result } = renderHook(() => useFleetSocket(undefined, ONE), {
      wrapper: wrapperFor(makeClient()),
    });
    fire("rider:location_integrity", integrity(false, 2_000));
    expect(result.current.positions.has(RIDER_ID)).toBe(true);
  });

  it("⭐ a fix stamped BEFORE the detection cannot resurrect the marker; a later genuine fix does", () => {
    const { result } = renderHook(() => useFleetSocket(undefined, EMPTY), {
      wrapper: wrapperFor(makeClient()),
    });
    fire("rider:location:update", { ...fix(1_000), ts: tsOf(1_000) });
    fire("rider:location_integrity", integrity(true, 2_000));
    expect(result.current.positions.has(RIDER_ID)).toBe(false);

    fire("rider:location:update", { ...fix(1_500), ts: tsOf(1_500) }); // in flight before the verdict
    expect(result.current.positions.has(RIDER_ID)).toBe(false);

    fire("rider:location:update", { ...fix(3_000), ts: tsOf(3_000) }); // genuine, after mock turned off
    expect(result.current.positions.has(RIDER_ID)).toBe(true);
  });

  it("unsubscribes on unmount", () => {
    const { unmount } = renderHook(() => useFleetSocket(undefined, EMPTY), {
      wrapper: wrapperFor(makeClient()),
    });
    expect(socketHandlers.has("rider:location_integrity")).toBe(true);
    unmount();
    expect(socketHandlers.has("rider:location_integrity")).toBe(false);
  });
});
