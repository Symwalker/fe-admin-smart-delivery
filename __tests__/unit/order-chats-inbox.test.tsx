// Smoke test: the Order Chats inbox mounts in both portals against the real
// hooks + a real QueryClient (axios and the socket stubbed). Added after a
// "q.trim is not a function" crash on opening the admin tab, which came from a
// hot-reloaded dev server pairing the new dialog with a stale hook — this pins
// that the CURRENT modules render together.

import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

jest.mock("next-intl", () => {
  const messages = {
    admin: require("@/i18n/messages/en/admin").default,
    shared: require("@/i18n/messages/en/shared").default,
    foodgo: require("@/i18n/messages/en/foodgo").default,
  };
  const get = (obj: unknown, path: string): unknown =>
    path
      .split(".")
      .reduce<unknown>((o, k) => (o == null ? undefined : (o as Record<string, unknown>)[k]), obj);
  const useTranslations = (ns?: string) => {
    const base = ns ? get(messages, ns) : messages;
    const t = (key: string) => {
      const v = get(base, key);
      return typeof v === "string" ? v : key;
    };
    t.has = (key: string) => typeof get(base, key) === "string";
    return t;
  };
  return { __esModule: true, useTranslations };
});
jest.mock("next/navigation", () => ({
  __esModule: true,
  usePathname: () => "/en/admin/order-chats",
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }),
  useSearchParams: () => new URLSearchParams(""),
}));
jest.mock("sonner", () => ({
  toast: { success: jest.fn(), error: jest.fn(), message: jest.fn() },
}));
const socket = {
  connected: true,
  connect: jest.fn(),
  emit: jest.fn(),
  on: jest.fn(),
  off: jest.fn(),
};
jest.mock("@/socket/socket.io", () => ({ getSocketIO: () => socket }));
jest.mock("@/hooks/use-current-locale", () => ({ useCurrentLocale: () => "en" }));
jest.mock("@/lib/axios/axios-instance", () => ({
  axiosInstance: {
    get: jest.fn(async (url: string) => {
      if (url.includes("unread-count"))
        return { data: { success: true, data: { total: 0, byConversation: {} } } };
      return { data: { success: true, count: 0, items: [] } };
    }),
    post: jest.fn(),
    patch: jest.fn(),
  },
}));

import { OrderChatsInbox } from "@/components/shared/order-chats/order-chats-inbox";

test.each(["admin", "vendor"] as const)("the %s inbox renders its list", async (portal) => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <OrderChatsInbox portal={portal} />
    </QueryClientProvider>
  );
  await waitFor(() => expect(screen.getByText("Order Chats")).toBeInTheDocument());
  expect(screen.getByRole("tab", { name: "Chats" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /New chat/ })).toBeInTheDocument();
});
