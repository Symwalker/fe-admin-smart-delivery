// ─── A 409 fee_settlement_in_flight must leave the vendor able to ACT ────────
//
// The page's error handler maps `fee_settlement_in_flight` to copy that says
// "a live code already covers these orders — use the one on screen". That
// instruction is only true if the card carrying the code is actually rendered.
//
// It often was not. The vendor's `["vendor-pending-cods"]` rows may have been
// fetched BEFORE the rider (or another tab) took the code, in which case none
// of them carry `settlementPinId` and `CollectingGroupCard` renders nothing.
// The vendor was told to use a code that was nowhere on their screen.
//
// Two properties are pinned here:
//   1. the 409 refetches the pending rows, so the collecting card appears;
//   2. no OTHER failure refetches — `mixed_riders` and friends are the
//      vendor's own input to correct, and a refetch there would wipe the
//      selection they are about to fix.
//
// It also pins the contract the whole flow rests on: the server must send a
// machine `code`. vendor.controller's `safe()` used to reply `{error, message}`
// and drop it, so this branch could never fire at all — see
// src/helpers/httpError.helper.js in the backend.

import React from "react";
import { renderHook, act, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useInitiateVendorFeeSettlement } from "@/hooks/use-vendor-fee-settlement";

const post = jest.fn();
jest.mock("@/lib/axios/axios-instance", () => ({
  __esModule: true,
  axiosInstance: {
    get: jest.fn(),
    patch: jest.fn(),
    post: (...args: unknown[]) => post(...args),
  },
}));

const ORDER_A = "7b5d0fc4-fc6c-49b6-8288-82338748fc05";
const ORDER_B = "aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa";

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

function invalidatedKeys(spy: jest.SpyInstance): unknown[][] {
  return spy.mock.calls
    .map((call) => (call[0] as { queryKey?: unknown[] } | undefined)?.queryKey)
    .filter((k): k is unknown[] => Array.isArray(k));
}

const hasKey = (keys: unknown[][], expected: unknown[]) =>
  keys.some((k) => JSON.stringify(k) === JSON.stringify(expected));

/** An axios-shaped rejection carrying the server's coded error body. */
const axiosError = (status: number, data: unknown) =>
  Object.assign(new Error("Request failed"), { response: { status, data } });

beforeEach(() => jest.clearAllMocks());

describe("fee_settlement_in_flight refetches so the live code is on screen", () => {
  it("invalidates vendor-pending-cods on the 409", async () => {
    post.mockRejectedValue(
      axiosError(409, {
        error: "Error",
        message: "A code for these delivery fees is already live",
        code: "fee_settlement_in_flight",
        pinEventId: "f62413a8-0000-4000-8000-000000000000",
        orderIds: [ORDER_A, ORDER_B],
        orderNumbers: ["KHI-202610-0007AD9CED", "KHI-202610-0007AD9CEE"],
        expiresAt: "2026-10-06T10:00:00.000Z",
        total: "350.00",
      })
    );

    const client = makeClient();
    const spy = jest.spyOn(client, "invalidateQueries");
    const { result } = renderHook(() => useInitiateVendorFeeSettlement(), {
      wrapper: wrapperFor(client),
    });

    await act(async () => {
      result.current.mutate([ORDER_A]);
    });
    await waitFor(() => expect(result.current.isError).toBe(true));

    expect(hasKey(invalidatedKeys(spy), ["vendor-pending-cods"])).toBe(true);
  });

  it.each([
    "mixed_riders",
    "fee_population_not_vendor_initiable",
    "rider_fee_already_settled",
    "vendor_direct_requires_settle_to_vendor",
  ])("does NOT refetch on %s — that would discard the vendor's selection", async (code) => {
    post.mockRejectedValue(axiosError(code === "mixed_riders" ? 400 : 422, { code }));

    const client = makeClient();
    const spy = jest.spyOn(client, "invalidateQueries");
    const { result } = renderHook(() => useInitiateVendorFeeSettlement(), {
      wrapper: wrapperFor(client),
    });

    await act(async () => {
      result.current.mutate([ORDER_A, ORDER_B]);
    });
    await waitFor(() => expect(result.current.isError).toBe(true));

    expect(hasKey(invalidatedKeys(spy), ["vendor-pending-cods"])).toBe(false);
  });

  it("does not refetch on an error with no code at all", async () => {
    // The pre-fix server shape. Pinned so a regression there is visible here
    // rather than as a vendor staring at advice about an invisible card.
    post.mockRejectedValue(axiosError(409, { error: "Error", message: "already live" }));

    const client = makeClient();
    const spy = jest.spyOn(client, "invalidateQueries");
    const { result } = renderHook(() => useInitiateVendorFeeSettlement(), {
      wrapper: wrapperFor(client),
    });

    await act(async () => {
      result.current.mutate([ORDER_A]);
    });
    await waitFor(() => expect(result.current.isError).toBe(true));

    expect(hasKey(invalidatedKeys(spy), ["vendor-pending-cods"])).toBe(false);
  });

  it("still refetches on success, and posts vendor_direct with settleTo vendor", async () => {
    post.mockResolvedValue({
      data: {
        success: true,
        data: {
          pinEventId: "p1",
          total: 350,
          orderCount: 2,
          settleTo: "vendor",
          settlementMode: "vendor_direct",
          feeReason: "online_prepaid",
          orderIds: [ORDER_A, ORDER_B],
        },
      },
    });

    const client = makeClient();
    const spy = jest.spyOn(client, "invalidateQueries");
    const { result } = renderHook(() => useInitiateVendorFeeSettlement(), {
      wrapper: wrapperFor(client),
    });

    await act(async () => {
      result.current.mutate([ORDER_A, ORDER_B]);
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(hasKey(invalidatedKeys(spy), ["vendor-pending-cods"])).toBe(true);
    // The vendor is NEVER in the body — the server resolves them from the JWT.
    expect(post).toHaveBeenCalledWith("/api/v1/vendor/cods/settle", {
      orderIds: [ORDER_A, ORDER_B],
      settleTo: "vendor",
      mode: "vendor_direct",
    });
  });
});
