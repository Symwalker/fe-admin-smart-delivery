// ─── wallet-issues #7: the money decisions invalidated the WRONG cache key ───
//
// `useApproveTopup` and `useMarkWithdrawalDone` both did:
//
//     onSuccess: (_data, { id }) => {
//       queryClient.invalidateQueries({ queryKey: ["rider", id] });   // ← BUG
//     }
//
// `id` is the TOP-UP / WITHDRAWAL REQUEST id. The rider-detail page is cached
// under `["rider", riderId]`. Those never match, so the invalidation hit
// nothing while the comment above it claimed the balance would "reflect
// immediately". The riders LIST key was correct, so after one approval the list
// and the detail page showed different balances — the exact symptom reported.
//
// The bug is invisible to a type checker (both ids are strings) and to any test
// that only asserts "something was invalidated". So this file pins the ONE
// property that matters: WHICH key. It runs the real hooks against a real
// QueryClient with a spy on invalidateQueries, stubbing only the network.
//
// The vendor case is pinned too: a vendor payout used to invalidate
// `["rider", …]`, so neither the vendor nor any rider ever refreshed.

import React from "react";
import { renderHook, act, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useApproveTopup, useMarkWithdrawalDone, useRejectWithdrawal } from "@/hooks/use-foodgo";

const patch = jest.fn();
jest.mock("@/lib/axios/axios-instance", () => ({
  __esModule: true,
  axiosInstance: {
    get: jest.fn(),
    post: jest.fn(),
    patch: (...args: unknown[]) => patch(...args),
  },
}));

const REQUEST_ID = "11111111-1111-1111-1111-111111111111";
const RIDER_ID = "22222222-2222-2222-2222-222222222222";
const VENDOR_ID = "33333333-3333-3333-3333-333333333333";

function makeClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, refetchInterval: false, gcTime: Infinity },
      mutations: { retry: false },
    },
  });
}

function wrapperFor(client: QueryClient) {
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };
}

/** Every queryKey passed to invalidateQueries during the mutation. */
function invalidatedKeys(spy: jest.SpyInstance): unknown[][] {
  return spy.mock.calls
    .map((call) => (call[0] as { queryKey?: unknown[] } | undefined)?.queryKey)
    .filter((k): k is unknown[] => Array.isArray(k));
}

const hasKey = (keys: unknown[][], expected: unknown[]) =>
  keys.some((k) => JSON.stringify(k) === JSON.stringify(expected));

beforeEach(() => jest.clearAllMocks());

describe("top-up approval invalidates the RIDER, not the request", () => {
  it("keys off the riderId on the decision response", async () => {
    // The endpoint answers with the full request row (topupRequestSchema).
    patch.mockResolvedValue({ data: { id: REQUEST_ID, riderId: RIDER_ID, status: "approved" } });

    const client = makeClient();
    const spy = jest.spyOn(client, "invalidateQueries");
    const { result } = renderHook(() => useApproveTopup(), { wrapper: wrapperFor(client) });

    await act(async () => {
      result.current.mutate({ id: REQUEST_ID });
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    const keys = invalidatedKeys(spy);
    expect(hasKey(keys, ["rider", RIDER_ID])).toBe(true);
    expect(hasKey(keys, ["admin-rider-wallet", RIDER_ID])).toBe(true);
    expect(hasKey(keys, ["admin-riders"])).toBe(true);

    // The regression itself: the REQUEST id must never be used as a rider key.
    expect(hasKey(keys, ["rider", REQUEST_ID])).toBe(false);
  });

  it("⭐ a VENDOR top-up busts VENDOR caches, not rider ones", async () => {
    // wallet-issues #7, one owner-type later. useApproveTopup called
    // invalidateRiderMoney unconditionally, so approving a vendor top-up
    // refreshed the riders list and left the vendor detail page and
    // GET /vendor/wallet showing the PRE-CREDIT payable — the same "two
    // screens, two numbers after one approval" this file exists for.
    patch.mockResolvedValue({
      data: {
        id: REQUEST_ID,
        ownerType: "vendor",
        ownerId: VENDOR_ID,
        riderId: null,
        status: "approved",
      },
    });

    const client = makeClient();
    const spy = jest.spyOn(client, "invalidateQueries");
    const { result } = renderHook(() => useApproveTopup(), { wrapper: wrapperFor(client) });

    await act(async () => {
      result.current.mutate({ id: REQUEST_ID });
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    const keys = invalidatedKeys(spy);
    expect(hasKey(keys, ["vendor", VENDOR_ID])).toBe(true);
    expect(hasKey(keys, ["admin-vendor-wallet", VENDOR_ID])).toBe(true);
    expect(hasKey(keys, ["admin-vendors"])).toBe(true);
    // The vendor's OWN wallet page read.
    expect(hasKey(keys, ["vendor-wallet"])).toBe(true);
    // …and it must NOT have gone down the rider path with a vendor id.
    expect(hasKey(keys, ["rider", VENDOR_ID])).toBe(false);
    expect(hasKey(keys, ["admin-rider-wallet", VENDOR_ID])).toBe(false);
  });

  it("a row with no ownerType is treated as a RIDER (legacy backend)", async () => {
    // Pre-owner-column rows and older deploys answer without ownerType. The
    // fallback has to be 'rider' + riderId, which is what the server's own
    // backfill made true for every legacy row.
    patch.mockResolvedValue({ data: { id: REQUEST_ID, riderId: RIDER_ID, status: "approved" } });

    const client = makeClient();
    const spy = jest.spyOn(client, "invalidateQueries");
    const { result } = renderHook(() => useApproveTopup(), { wrapper: wrapperFor(client) });

    await act(async () => {
      result.current.mutate({ id: REQUEST_ID });
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    const keys = invalidatedKeys(spy);
    expect(hasKey(keys, ["rider", RIDER_ID])).toBe(true);
    expect(hasKey(keys, ["vendor", RIDER_ID])).toBe(false);
  });

  it("falls back to the caller's riderId when the response omits it", async () => {
    // A deploy that answers `{ message }` must not silently stop invalidating.
    patch.mockResolvedValue({ data: { message: "ok" } });

    const client = makeClient();
    const spy = jest.spyOn(client, "invalidateQueries");
    const { result } = renderHook(() => useApproveTopup(), { wrapper: wrapperFor(client) });

    await act(async () => {
      result.current.mutate({ id: REQUEST_ID, riderId: RIDER_ID });
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    const keys = invalidatedKeys(spy);
    expect(hasKey(keys, ["rider", RIDER_ID])).toBe(true);
    expect(hasKey(keys, ["rider", REQUEST_ID])).toBe(false);
  });
});

describe("withdrawal mark-done invalidates the right KIND of owner", () => {
  it("invalidates the rider caches for a rider payout", async () => {
    patch.mockResolvedValue({
      data: { id: REQUEST_ID, ownerType: "rider", ownerId: RIDER_ID, status: "done" },
    });

    const client = makeClient();
    const spy = jest.spyOn(client, "invalidateQueries");
    const { result } = renderHook(() => useMarkWithdrawalDone(), { wrapper: wrapperFor(client) });

    await act(async () => {
      result.current.mutate({ id: REQUEST_ID });
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    const keys = invalidatedKeys(spy);
    expect(hasKey(keys, ["rider", RIDER_ID])).toBe(true);
    expect(hasKey(keys, ["admin-rider-wallet", RIDER_ID])).toBe(true);
    expect(hasKey(keys, ["rider", REQUEST_ID])).toBe(false);
  });

  it("invalidates the VENDOR caches for a vendor payout — never a rider key", async () => {
    patch.mockResolvedValue({
      data: { id: REQUEST_ID, ownerType: "vendor", ownerId: VENDOR_ID, status: "done" },
    });

    const client = makeClient();
    const spy = jest.spyOn(client, "invalidateQueries");
    const { result } = renderHook(() => useMarkWithdrawalDone(), { wrapper: wrapperFor(client) });

    await act(async () => {
      result.current.mutate({ id: REQUEST_ID });
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    const keys = invalidatedKeys(spy);
    expect(hasKey(keys, ["vendor", VENDOR_ID])).toBe(true);
    expect(hasKey(keys, ["admin-vendor-wallet", VENDOR_ID])).toBe(true);
    expect(hasKey(keys, ["vendor-wallet"])).toBe(true);
    expect(hasKey(keys, ["rider", VENDOR_ID])).toBe(false);
  });

  it("releases the reserve on REJECT too — the owner's balance moves", async () => {
    // Creating a request reserves the amount out of available balance, so a
    // rejection changes the number on screen even though no ledger row is cut.
    patch.mockResolvedValue({
      data: { id: REQUEST_ID, ownerType: "vendor", ownerId: VENDOR_ID, status: "rejected" },
    });

    const client = makeClient();
    const spy = jest.spyOn(client, "invalidateQueries");
    const { result } = renderHook(() => useRejectWithdrawal(), { wrapper: wrapperFor(client) });

    await act(async () => {
      result.current.mutate({ id: REQUEST_ID });
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    const keys = invalidatedKeys(spy);
    expect(hasKey(keys, ["withdrawal-requests"])).toBe(true);
    expect(hasKey(keys, ["admin-vendor-wallet", VENDOR_ID])).toBe(true);
  });
});
