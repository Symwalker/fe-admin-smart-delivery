// ─── The vendor balance-limit refusal, and the admin override ───────────────
//
// The server refuses order creation with `422 vendor_balance_limit_reached`
// when a vendor's entity-level available balance is below the configured floor
// (default -500), and hands back the real numbers so the client can say how far
// under they are rather than just "limit reached".
//
// An admin — and only an admin — may place anyway with an audited reason. The
// two halves this file pins:
//
//   1. the OVERRIDE REACHES THE WIRE in the shape the server expects, and is
//      absent when not requested. A `forceOverride` that silently never got
//      sent would look to the admin like the override button does nothing.
//   2. the COPY exists in all three locales and names the figures, because the
//      whole point of the 422 payload is that the vendor can be told the
//      shortfall instead of phoning support to find it out.
//
// NOT pinned here: the dialog's own rendering. The create-order page pulls in
// a dozen data hooks and a full pump is its own harness; the gate's behaviour
// is covered server-side in vendorPlacementGate.service.test.js.
import React from "react";
import { renderHook, act, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import enAdmin from "@/i18n/messages/en/admin";
import urAdmin from "@/i18n/messages/ur/admin";
import arAdmin from "@/i18n/messages/ar/admin";

const post = jest.fn();
jest.mock("@/lib/axios/axios-instance", () => ({
  __esModule: true,
  axiosInstance: {
    get: jest.fn(),
    patch: jest.fn(),
    post: (...args: unknown[]) => post(...args),
  },
}));

import { useCreateOrder } from "@/hooks/use-foodgo";

function wrapperFor(client: QueryClient) {
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };
}

const makeClient = () =>
  new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

// Minimal valid-shaped payload. Typed loosely on purpose: this file is about
// the override fields reaching the wire, not about re-asserting the create
// schema (validations/order.ts owns that).
const baseOrder = { branchId: "b1", orderTotal: 1200 } as unknown as Parameters<
  ReturnType<typeof useCreateOrder>["mutate"]
>[0];

beforeEach(() => jest.clearAllMocks());

describe("useCreateOrder — the override on the wire", () => {
  it("⭐ sends forceOverride + reason exactly as the server reads them", async () => {
    post.mockResolvedValue({ data: { success: true, data: { id: "o1" } } });
    const { result } = renderHook(() => useCreateOrder(), { wrapper: wrapperFor(makeClient()) });

    await act(async () => {
      result.current.mutate({
        ...baseOrder,
        forceOverride: true,
        forceOverrideReason: "Urgent catering order, vendor settling by bank today",
      });
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    const [url, body] = post.mock.calls[0];
    expect(url).toBe("/api/v1/order");
    expect(body.forceOverride).toBe(true);
    expect(body.forceOverrideReason).toMatch(/Urgent catering/);
  });

  it("⭐ sends NEITHER field on an ordinary create", async () => {
    // A stray forceOverride on every order would make the floor meaningless
    // for admins without anyone choosing that.
    post.mockResolvedValue({ data: { success: true, data: { id: "o1" } } });
    const { result } = renderHook(() => useCreateOrder(), { wrapper: wrapperFor(makeClient()) });

    await act(async () => {
      result.current.mutate(baseOrder);
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    const body = post.mock.calls[0][1];
    expect(body).not.toHaveProperty("forceOverride");
    expect(body).not.toHaveProperty("forceOverrideReason");
  });

  it("surfaces the 422 payload to the caller rather than swallowing it", async () => {
    // The page branches on `code` and renders `details`; if the hook flattened
    // the error to a message the dialog could not be built at all.
    post.mockRejectedValue({
      response: {
        status: 422,
        data: {
          code: "vendor_balance_limit_reached",
          message: "Cannot create order: this vendor has reached their balance limit",
          details: { available: -640, limit: -500, shortfall: 140, currency: "PKR" },
        },
      },
    });
    const { result } = renderHook(() => useCreateOrder(), { wrapper: wrapperFor(makeClient()) });

    await act(async () => {
      result.current.mutate(baseOrder);
    });
    await waitFor(() => expect(result.current.isError).toBe(true));

    const body = (result.current.error as { response?: { data?: Record<string, unknown> } })
      ?.response?.data;
    expect(body?.code).toBe("vendor_balance_limit_reached");
    expect(body?.details).toMatchObject({ available: -640, limit: -500, shortfall: 140 });
  });
});

describe("balanceLimit copy", () => {
  const LOCALES: [string, Record<string, never>][] = [
    ["en", enAdmin as never],
    ["ur", urAdmin as never],
    ["ar", arAdmin as never],
  ];
  const KEYS = [
    "title",
    "body",
    "overrideCta",
    "overrideTitle",
    "overrideBody",
    "reasonLabel",
    "reasonHint",
    "reasonTooShort",
    "overrideConfirm",
    "cancel",
    "overrideForbidden",
  ];

  it("⭐ exists and is non-empty in all three locales", () => {
    for (const [locale, messages] of LOCALES) {
      const block = (
        messages as unknown as {
          createOrder?: { balanceLimit?: Record<string, string> };
        }
      ).createOrder?.balanceLimit;
      expect({ locale, defined: block !== undefined }).toEqual({ locale, defined: true });
      for (const k of KEYS) {
        expect({
          locale,
          k,
          ok: typeof block?.[k] === "string" && block[k].trim().length > 0,
        }).toEqual({ locale, k, ok: true });
      }
    }
  });

  it("⭐ the body names the shortfall, not just that a limit was hit", () => {
    // "Limit reached" with no figures sends the vendor to support to find out
    // how much to top up. The 422 carries available/limit/shortfall precisely
    // so the message can state them.
    for (const [locale, messages] of LOCALES) {
      const body = (
        messages as unknown as {
          createOrder: { balanceLimit: Record<string, string> };
        }
      ).createOrder.balanceLimit.body;
      for (const token of ["{available}", "{limit}", "{shortfall}", "{vendor}"]) {
        expect({ locale, token, present: body.includes(token) }).toEqual({
          locale,
          token,
          present: true,
        });
      }
    }
  });
});
