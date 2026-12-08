// ─── COD settlement claim + rider wallet lock: the admin side of the contract ──
//
// The backend owns the money (conflict.service.approveCodSettlement moves it in
// one transaction). What the portal owns, and what this file pins:
//
//   1. the Zod schemas are the SAME shape as the Ajv schemas in
//      foodgo-backend conflict.routes.js — no amount or orderIds on raise,
//      expectedAmount a ≤2dp decimal string, additionalProperties:false;
//   2. who may raise (vendor owner only) and who may approve/reject (admin,
//      super_admin, employee with `settlements`);
//   3. the status control never offers Reopen / Reject on a CLEARED claim
//      (the server would 409 cod_settlement_already_cleared);
//   4. approve invalidates every cache the clearance touches — claim list,
//      detail, preview, nearby-riders, rider list + detail + wallet — and an
//      amount change refetches the preview;
//   5. raise invalidates the list, the candidates strip and the pending rows;
//   6. the 422/403 rider_wallet_negative body is read once, defensively;
//   7. `rider:wallet_lock` on the socket refreshes the rider + nearby views.
//
// Fixture shapes below are copied from the plan's API contract section, so a
// drift on either side shows up here first.

import React from "react";
import { renderHook, act, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { approveCodSettlementSchema, raiseCodSettlementSchema } from "@/validations/cod-settlement";
import {
  canApproveCodSettlement,
  canRaiseCodSettlement,
  codClaimOutcome,
  isCodSettlementClaim,
} from "@/lib/conflicts/cod-settlement";
import { allowedConflictTransitions } from "@/lib/conflicts/transitions";
import { riderWalletNegativeFromError } from "@/lib/axios/server-error";
import type { Conflict, ConflictCodSettlement } from "@/hooks/use-conflicts";

// ─── Network + socket stubs (hooks run for real against a real QueryClient) ──

const post = jest.fn();
const get = jest.fn();
jest.mock("@/lib/axios/axios-instance", () => ({
  __esModule: true,
  axiosInstance: {
    get: (...args: unknown[]) => get(...args),
    post: (...args: unknown[]) => post(...args),
    patch: jest.fn(),
  },
}));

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
jest.mock("@/lib/sound/play-alert", () => ({ __esModule: true, playAlertSound: jest.fn() }));
jest.mock("next-intl", () => ({
  __esModule: true,
  useTranslations: () => {
    const t = (key: string) => key;
    t.has = () => true;
    return t;
  },
}));

// Imported AFTER the mocks so the hooks bind to the stubs.
import { useApproveCodSettlement, useRaiseCodSettlement } from "@/hooks/use-conflicts";
import { useRiderAvailabilityLive } from "@/hooks/use-rider-availability-live";

const CONFLICT_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const RIDER_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const VENDOR_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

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

beforeEach(() => {
  jest.clearAllMocks();
  socketHandlers.clear();
});

// ─── 1. The one shared shape (Ajv = Zod) ──────────────────────────────────────

describe("raiseCodSettlementSchema mirrors the Ajv raise body", () => {
  const valid = { riderId: RIDER_ID, description: "Rider has not settled in 3 days" };

  it("accepts the minimal body and the optional clientRequestId", () => {
    expect(raiseCodSettlementSchema.safeParse(valid).success).toBe(true);
    expect(
      raiseCodSettlementSchema.safeParse({ ...valid, clientRequestId: "x".repeat(200) }).success
    ).toBe(true);
  });

  it("accepts any uuid Ajv accepts — not only RFC v4 (z.guid, not z.uuid)", () => {
    const legacy = "11111111-1111-1111-1111-111111111111";
    expect(raiseCodSettlementSchema.safeParse({ ...valid, riderId: legacy }).success).toBe(true);
    expect(raiseCodSettlementSchema.safeParse({ ...valid, riderId: "rider-1" }).success).toBe(
      false
    );
  });

  it("REFUSES an amount or orderIds — the server snapshots both", () => {
    expect(raiseCodSettlementSchema.safeParse({ ...valid, amount: "1500.00" }).success).toBe(false);
    expect(raiseCodSettlementSchema.safeParse({ ...valid, orderIds: [CONFLICT_ID] }).success).toBe(
      false
    );
  });

  it("bounds description to 3..2000 and clientRequestId to 200", () => {
    expect(raiseCodSettlementSchema.safeParse({ ...valid, description: "ab" }).success).toBe(false);
    expect(
      raiseCodSettlementSchema.safeParse({ ...valid, description: "x".repeat(2001) }).success
    ).toBe(false);
    expect(
      raiseCodSettlementSchema.safeParse({ ...valid, clientRequestId: "x".repeat(201) }).success
    ).toBe(false);
  });

  it("requires riderId and description", () => {
    expect(raiseCodSettlementSchema.safeParse({ description: "abc" }).success).toBe(false);
    expect(raiseCodSettlementSchema.safeParse({ riderId: RIDER_ID }).success).toBe(false);
  });
});

describe("approveCodSettlementSchema mirrors the Ajv approve body", () => {
  it.each(["0", "1500", "1500.5", "1500.50"])("accepts %s", (expectedAmount) => {
    expect(approveCodSettlementSchema.safeParse({ expectedAmount }).success).toBe(true);
  });

  it.each(["1500.505", "-10", "1,500.00", "PKR 1500", "", " 1500"])("refuses %p", (amount) => {
    expect(approveCodSettlementSchema.safeParse({ expectedAmount: amount }).success).toBe(false);
  });

  it("refuses a NUMBER — money is a 2dp string on the wire", () => {
    expect(approveCodSettlementSchema.safeParse({ expectedAmount: 1500 }).success).toBe(false);
  });

  it("bounds the note to 2000 and refuses unknown keys", () => {
    expect(
      approveCodSettlementSchema.safeParse({
        expectedAmount: "1",
        resolutionNote: "x".repeat(2001),
      }).success
    ).toBe(false);
    expect(
      approveCodSettlementSchema.safeParse({ expectedAmount: "1", orderIds: [] }).success
    ).toBe(false);
  });
});

// ─── 2. Who may raise / approve ───────────────────────────────────────────────

describe("canRaiseCodSettlement — the vendor OWNER only", () => {
  it("lets the owner raise", () => {
    expect(canRaiseCodSettlement({ role: "vendor", vendorId: VENDOR_ID, isSubUser: false })).toBe(
      true
    );
  });

  it("hides the CTA for a sub-user, by role or by flag", () => {
    expect(
      canRaiseCodSettlement({ role: "vendor_sub", vendorId: VENDOR_ID, isSubUser: true })
    ).toBe(false);
    expect(canRaiseCodSettlement({ role: "vendor", vendorId: VENDOR_ID, isSubUser: true })).toBe(
      false
    );
  });

  it("refuses an actor with no vendorId (the server requires one)", () => {
    expect(canRaiseCodSettlement({ role: "admin", vendorId: null, isSubUser: false })).toBe(false);
  });
});

describe("canApproveCodSettlement — admin, super_admin, employee+settlements", () => {
  it.each([
    ["admin", [], true],
    ["super_admin", [], true],
    ["employee", ["settlements"], true],
    ["employee", ["*"], true],
    // The disputes page is under `orders` — seeing a claim is not paying it.
    ["employee", ["orders"], false],
    ["employee", [], false],
    ["supervisor", ["settlements"], false],
    ["vendor", ["settlements"], false],
    [undefined, [], false],
  ] as const)("%s with %j → %s", (role, perms, expected) => {
    expect(canApproveCodSettlement(role, perms)).toBe(expected);
  });
});

// ─── 3. Status control rules on a claim ───────────────────────────────────────

function claim(outcome: ConflictCodSettlement["outcome"], status: Conflict["status"]) {
  return {
    status,
    category: "cod_settlement" as const,
    codSettlement: {
      outcome,
      claimAmount: "4500.00",
      orderCount: 3,
      snapshotAt: "2026-10-20T10:00:00.000Z",
      orderIds: [],
      clearedAmount: outcome === "cleared" ? "4500.00" : null,
      clearedOrderCount: outcome === "cleared" ? 3 : null,
      clearedAt: outcome === "cleared" ? "2026-10-21T10:00:00.000Z" : null,
      clearedBy: null,
    },
  };
}

const ADMIN = { isAdmin: true, isRaiser: false, canApprove: true };
const RAISER = { isAdmin: false, isRaiser: true, canApprove: false };

describe("allowedConflictTransitions on a COD settlement claim", () => {
  it("hides Reopen on a CLEARED claim — for admin and for the raising vendor", () => {
    expect(allowedConflictTransitions(claim("cleared", "closed"), ADMIN)).toEqual([]);
    expect(allowedConflictTransitions(claim("cleared", "closed"), RAISER)).toEqual([]);
  });

  it("still lets the raiser reopen a REJECTED claim (the existing rule)", () => {
    expect(allowedConflictTransitions(claim("rejected", "closed"), RAISER)).toEqual(["reopened"]);
  });

  it("offers Reject (closed) on a pending claim only to an approver", () => {
    expect(allowedConflictTransitions(claim("pending", "open"), ADMIN)).toContain("closed");
    const viewer = { isAdmin: true, isRaiser: false, canApprove: false };
    const moves = allowedConflictTransitions(claim("pending", "open"), viewer);
    expect(moves).not.toContain("closed");
    expect(moves).toEqual(expect.arrayContaining(["pending", "in_process"]));
  });

  it("leaves every other category exactly as before", () => {
    const ticket = { status: "closed" as const, category: "payment" as const, codSettlement: null };
    expect(allowedConflictTransitions(ticket, ADMIN)).toEqual(["reopened"]);
    expect(allowedConflictTransitions({ ...ticket, status: "open" }, ADMIN)).toEqual([
      "pending",
      "in_process",
      "closed",
    ]);
  });
});

describe("codClaimOutcome reads the server's field and never derives it", () => {
  it("returns the server outcome", () => {
    expect(codClaimOutcome(claim("rejected", "closed"))).toBe("rejected");
    expect(isCodSettlementClaim(claim("pending", "open"))).toBe(true);
  });

  it("is null (not 'cleared') for a closed claim with no read model", () => {
    expect(
      codClaimOutcome({ category: "cod_settlement", codSettlement: null } as Pick<
        Conflict,
        "category" | "codSettlement"
      >)
    ).toBeNull();
  });
});

// ─── 4 / 5. Cache invalidation ────────────────────────────────────────────────

describe("useApproveCodSettlement invalidates everything the clearance touches", () => {
  it("claim list + detail + preview, nearby-riders, rider list/detail/wallet, vendor wallet", async () => {
    post.mockResolvedValue({
      data: {
        success: true,
        conflict: { id: CONFLICT_ID, riderId: RIDER_ID, vendorId: VENDOR_ID },
        clearance: { clearedAmount: "4500.00", alreadyApproved: false },
      },
    });
    const client = makeClient();
    const spy = jest.spyOn(client, "invalidateQueries");
    const { result } = renderHook(() => useApproveCodSettlement(), {
      wrapper: wrapperFor(client),
    });

    await act(async () => {
      result.current.mutate({ id: CONFLICT_ID, expectedAmount: "4500.00" });
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    // The body is exactly the contract: no riderId/vendorId leaks onto the wire.
    expect(post).toHaveBeenCalledWith(`/api/v1/conflict/${CONFLICT_ID}/approve-cod-settlement`, {
      expectedAmount: "4500.00",
    });

    const keys = invalidatedKeys(spy);
    expect(hasKey(keys, ["conflicts"])).toBe(true);
    expect(hasKey(keys, ["conflict", CONFLICT_ID])).toBe(true);
    expect(hasKey(keys, ["cod-settlement-preview", CONFLICT_ID])).toBe(true);
    // Prefix — every order's panel, since a locked rider leaves all of them.
    expect(hasKey(keys, ["nearby-riders"])).toBe(true);
    expect(hasKey(keys, ["admin-riders"])).toBe(true);
    expect(hasKey(keys, ["rider", RIDER_ID])).toBe(true);
    expect(hasKey(keys, ["admin-rider-wallet", RIDER_ID])).toBe(true);
    expect(hasKey(keys, ["vendor", VENDOR_ID])).toBe(true);
  });

  it("refetches the preview on 409 cod_settlement_amount_changed", async () => {
    post.mockRejectedValue({
      response: {
        status: 409,
        data: {
          code: "cod_settlement_amount_changed",
          details: { currentAmount: "3000.00", orderCount: 2 },
        },
      },
    });
    const client = makeClient();
    const spy = jest.spyOn(client, "invalidateQueries");
    const { result } = renderHook(() => useApproveCodSettlement(), {
      wrapper: wrapperFor(client),
    });

    await act(async () => {
      result.current.mutate({ id: CONFLICT_ID, expectedAmount: "4500.00" });
    });
    await waitFor(() => expect(result.current.isError).toBe(true));

    const keys = invalidatedKeys(spy);
    expect(hasKey(keys, ["cod-settlement-preview", CONFLICT_ID])).toBe(true);
    // Nothing moved — the rider's money keys must NOT be busted on a refusal.
    expect(hasKey(keys, ["rider", RIDER_ID])).toBe(false);
  });

  it("sends the optional resolution note only when present", async () => {
    post.mockResolvedValue({ data: { success: true, conflict: {}, clearance: {} } });
    const client = makeClient();
    const { result } = renderHook(() => useApproveCodSettlement(), {
      wrapper: wrapperFor(client),
    });
    await act(async () => {
      result.current.mutate({ id: CONFLICT_ID, expectedAmount: "10", resolutionNote: "ok" });
    });
    expect(post).toHaveBeenCalledWith(expect.any(String), {
      expectedAmount: "10",
      resolutionNote: "ok",
    });
  });
});

describe("useRaiseCodSettlement", () => {
  it("posts rider + reason only, and invalidates list, candidates and pending rows", async () => {
    post.mockResolvedValue({
      data: { success: true, conflict: { id: CONFLICT_ID }, conversation: null, deduped: false },
    });
    const client = makeClient();
    const spy = jest.spyOn(client, "invalidateQueries");
    const { result } = renderHook(() => useRaiseCodSettlement(), { wrapper: wrapperFor(client) });

    const body = { riderId: RIDER_ID, description: "Not settled", clientRequestId: "req-1" };
    await act(async () => {
      result.current.mutate(body);
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(post).toHaveBeenCalledWith("/api/v1/conflict/cod-settlement", body);
    const keys = invalidatedKeys(spy);
    expect(hasKey(keys, ["conflicts"])).toBe(true);
    expect(hasKey(keys, ["cod-settlement-candidates"])).toBe(true);
    expect(hasKey(keys, ["vendor-pending-cods"])).toBe(true);
  });
});

// ─── 6. The lock refusal body ─────────────────────────────────────────────────

describe("riderWalletNegativeFromError", () => {
  const refusal = (details: unknown, code = "rider_wallet_negative") => ({
    response: { status: 422, data: { code, message: "Rider wallet is negative", details } },
  });

  it("reads numeric and 2dp-string figures alike", () => {
    expect(riderWalletNegativeFromError(refusal({ balance: -1500, shortfall: 1500 }))).toEqual({
      balance: -1500,
      shortfall: 1500,
      currency: undefined,
    });
    expect(
      riderWalletNegativeFromError(
        refusal({ balance: "-0.01", shortfall: "0.01", currency: "PKR" })
      )
    ).toEqual({ balance: -0.01, shortfall: 0.01, currency: "PKR" });
  });

  it("is null for another code, or for unusable details (caller falls back to the server text)", () => {
    expect(
      riderWalletNegativeFromError(refusal({ balance: -1, shortfall: 1 }, "rider_inactive"))
    ).toBeNull();
    expect(riderWalletNegativeFromError(refusal(undefined))).toBeNull();
    expect(riderWalletNegativeFromError(refusal({ balance: "abc", shortfall: 1 }))).toBeNull();
    expect(riderWalletNegativeFromError(new Error("network"))).toBeNull();
  });
});

// ─── 7. Socket ────────────────────────────────────────────────────────────────

describe("rider:wallet_lock refreshes every rider-status view", () => {
  it("invalidates the riders list, the rider, their wallet card and nearby-riders", () => {
    const client = makeClient();
    const spy = jest.spyOn(client, "invalidateQueries");
    renderHook(() => useRiderAvailabilityLive(), { wrapper: wrapperFor(client) });

    const handler = socketHandlers.get("rider:wallet_lock");
    expect(handler).toBeDefined();
    act(() => {
      handler!({
        event: "rider:wallet_lock",
        riderId: RIDER_ID,
        locked: true,
        balance: "-4500.00",
        shortfall: "4500.00",
      });
    });

    const keys = invalidatedKeys(spy);
    expect(hasKey(keys, ["admin-riders"])).toBe(true);
    expect(hasKey(keys, ["rider", RIDER_ID])).toBe(true);
    expect(hasKey(keys, ["admin-rider-wallet", RIDER_ID])).toBe(true);
    expect(hasKey(keys, ["nearby-riders"])).toBe(true);
  });

  it("unsubscribes on unmount (one socket, no leaked listeners)", () => {
    const client = makeClient();
    const { unmount } = renderHook(() => useRiderAvailabilityLive(), {
      wrapper: wrapperFor(client),
    });
    expect(socketHandlers.has("rider:wallet_lock")).toBe(true);
    unmount();
    expect(socketHandlers.has("rider:wallet_lock")).toBe(false);
  });
});
