// hooks/use-order-chats.ts
// React Query hooks for Order Chats — the admin inbox for ORDER threads.
//
// A WhatsApp-style list: only threads someone has written in appear, newest
// message on top, so a thread jumps up whenever anyone writes in it. Two tabs —
// open and closed. With thousands of live orders this stays small, because most
// orders never get a message.
//
// The sidebar badge counts this admin's UNREAD messages in order chats — the
// same rule as the per-row bubbles, so it drops when the admin reads a chat and
// never because someone replied. Per admin, like WhatsApp.
//
// Also the VENDOR portal's order inbox: list and detail are scoped to the
// caller server-side; search, counts and status are admin-only (a vendor opens
// a chat from its Orders list → /vendor/order-chats?order=<id>).
//
// Fixed cross-stack contract (/api/v1/chat, admin-only unless noted):
//   GET   /conversations?type=order&queue=open|closed&q&dateFrom&dateTo&page   (admin + vendor)
//   GET   /conversations/:id                                            (admin + vendor)
//   GET   /order-queue/counts           → { success, data: { unreadMessages } }
//   GET   /order-search?q&status&page   → { success, count, items: OrderChatSearchResult[] }
//   POST  /conversations/order/:orderId → get-or-create the order thread (any participant)
//   PATCH /conversations/:id/status { status: "open" | "closed" }
//
// Live: the admin subscribes to channel "chat-queue" and receives `chat:queue`
// on any change; useOrderChatsLive() invalidates on it. It reuses the
// getSocketIO() singleton — never a second connection.

"use client";

import { useEffect } from "react";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { axiosInstance } from "@/lib/axios/axios-instance";
import { getSocketIO } from "@/socket/socket.io";
import { localDayRangeParams } from "@/lib/dates/local-day-range";
import { nextPageOf } from "@/lib/query/paged";
import type { Conversation } from "@/hooks/use-chat";
import { CHAT_UNREAD_QUERY_KEY } from "@/hooks/use-chat-unread";

// ─── Types ────────────────────────────────────────────────────────────────────

export type OrderChatQueue = "open" | "closed";

export const ORDER_CHAT_QUEUES: OrderChatQueue[] = ["open", "closed"];

/** The Conversation fields Order Chats adds (see backend conversation.model.js). */
export type OrderChatConversation = Conversation & {
  lastSenderRole?: string | null;
  awaitingAdminSince?: string | null;
  closedAt?: string | null;
};

/** The admin sidebar badge: messages in order chats this admin has not read. */
export type OrderQueueCounts = { unreadMessages: number };

export type OrderChatSearchResult = {
  orderId: string;
  orderNumber: string;
  /** Raw lifecycle status — render through useRawStatusLabel. */
  status: string;
  vendorName: string | null;
  riderName: string | null;
  createdAt: string;
  /** Set when the order already has a thread — the picker says "open" instead of "start". */
  conversationId: string | null;
  lastMessageAt: string | null;
};

export type OrderChatFilters = { q?: string; dateFrom?: string; dateTo?: string };

// ─── Query keys ───────────────────────────────────────────────────────────────

export const ORDER_CHATS_KEY = "order-chats" as const;
export const ORDER_CHATS_COUNTS_KEY = "order-chats-counts" as const;
export const ORDER_CHATS_SEARCH_KEY = "order-chats-search" as const;

/** Strip blanks so the backend's additionalProperties:false schema never sees them. */
function cleanFilters(filters: OrderChatFilters = {}): Record<string, string> {
  const out: Record<string, string> = {};
  // dateFrom/dateTo go over the wire as the local day's boundary INSTANTS — same
  // reason as useConversations in use-chat.ts (the server does `new Date(param)`).
  const merged = { ...filters, ...localDayRangeParams(filters.dateFrom, filters.dateTo) };
  for (const [key, value] of Object.entries(merged)) {
    if (typeof value !== "string" || value.trim() === "") continue;
    out[key] = value.trim();
  }
  return out;
}

// A 403 is a legitimate answer (employee without chat access), not a transient failure.
const noRetryOnAuth = (failureCount: number, error: unknown) => {
  const status = (error as { response?: { status?: number } })?.response?.status;
  if (status === 401 || status === 403 || status === 404) return false;
  return failureCount < 2;
};

// ─── Queries ──────────────────────────────────────────────────────────────────

// Page sizes for the paged lists. Nothing here caps what a user can reach:
// "Load more" walks every page, and search runs server-side over everything.
export const ORDER_CHATS_PAGE_SIZE = 30;
export const ORDER_SEARCH_PAGE_SIZE = 20;

/**
 * One tab (open / closed), newest message first, paged. Invalidation refetches
 * every loaded page, so a thread that jumps to the top on a new message moves
 * without the user losing the pages they scrolled into.
 */
export function useOrderChatQueue(queue: OrderChatQueue, filters: OrderChatFilters = {}) {
  const cleaned = cleanFilters(filters);
  return useInfiniteQuery({
    queryKey: [ORDER_CHATS_KEY, queue, cleaned],
    initialPageParam: 1,
    queryFn: async ({ pageParam }) => {
      const r = await axiosInstance.get<{
        success: boolean;
        count: number;
        items: OrderChatConversation[];
      }>("/api/v1/chat/conversations", {
        params: { type: "order", queue, page: pageParam, limit: ORDER_CHATS_PAGE_SIZE, ...cleaned },
      });
      return { count: r.data.count, items: r.data.items };
    },
    getNextPageParam: nextPageOf,
    refetchInterval: 30_000,
    retry: noRetryOnAuth,
  });
}

/**
 * The open thread, fetched on its own. Keyed under ORDER_CHATS_KEY so every
 * invalidation (socket or mutation) refreshes it too — a thread the admin just
 * started or just closed is not in the current tab's list, so the list can't be
 * the source of its state.
 */
export function useOrderChatConversation(conversationId: string | undefined) {
  return useQuery({
    queryKey: [ORDER_CHATS_KEY, "detail", conversationId],
    queryFn: async () => {
      const r = await axiosInstance.get<{ success: boolean; data: OrderChatConversation }>(
        `/api/v1/chat/conversations/${conversationId!}`
      );
      return r.data.data;
    },
    enabled: !!conversationId,
    retry: noRetryOnAuth,
  });
}

/** The admin sidebar badge (unread order-chat messages for this admin). */
export function useOrderQueueCounts(options: { enabled?: boolean } = {}) {
  const { enabled = true } = options;
  return useQuery({
    queryKey: [ORDER_CHATS_COUNTS_KEY],
    queryFn: async () => {
      const r = await axiosInstance.get<{ success: boolean; data: OrderQueueCounts }>(
        "/api/v1/chat/order-queue/counts"
      );
      return r.data.data;
    },
    enabled,
    refetchInterval: 30_000,
    retry: noRetryOnAuth,
  });
}

/**
 * Admin "New chat" picker: EVERY order (optionally one status), searched
 * server-side by Trip ID, vendor or rider name, newest first, paged.
 */
export function useOrderChatSearch(
  params: { q: string; status?: string },
  options: { enabled?: boolean } = {}
) {
  const { enabled = true } = options;
  const term = params.q.trim();
  const status = params.status || undefined;
  return useInfiniteQuery({
    queryKey: [ORDER_CHATS_SEARCH_KEY, { q: term, status: status ?? null }],
    initialPageParam: 1,
    queryFn: async ({ pageParam }) => {
      const r = await axiosInstance.get<{
        success: boolean;
        count: number;
        items: OrderChatSearchResult[];
      }>("/api/v1/chat/order-search", {
        params: {
          page: pageParam,
          limit: ORDER_SEARCH_PAGE_SIZE,
          ...(term ? { q: term } : {}),
          ...(status ? { status } : {}),
        },
      });
      return { count: r.data.count, items: r.data.items };
    },
    getNextPageParam: nextPageOf,
    enabled,
    staleTime: 10_000,
    retry: noRetryOnAuth,
  });
}

// ─── Mutations ────────────────────────────────────────────────────────────────

function useInvalidateOrderChats() {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: [ORDER_CHATS_KEY] });
    void queryClient.invalidateQueries({ queryKey: [ORDER_CHATS_COUNTS_KEY] });
  };
}

/** Get-or-create the thread for an order, then refresh the queue. */
export function useStartOrderChat() {
  const invalidate = useInvalidateOrderChats();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (orderId: string) => {
      const r = await axiosInstance.post<{ success: boolean; data: OrderChatConversation }>(
        `/api/v1/chat/conversations/order/${orderId}`
      );
      return r.data.data;
    },
    onSuccess: (_conv, orderId) => {
      invalidate();
      void queryClient.invalidateQueries({ queryKey: ["chat-order-conversation", orderId] });
    },
  });
}

/** Close or reopen a thread. */
export function useSetOrderChatStatus() {
  const invalidate = useInvalidateOrderChats();
  return useMutation({
    mutationFn: async ({ id, status }: { id: string; status: "open" | "closed" }) => {
      const r = await axiosInstance.patch<{ success: boolean; data: OrderChatConversation }>(
        `/api/v1/chat/conversations/${id}/status`,
        { status }
      );
      return r.data.data;
    },
    onSuccess: invalidate,
  });
}

// ─── Live invalidation ────────────────────────────────────────────────────────

/**
 * Keeps the Order Chats list, counts and unread bubbles live.
 *
 * admin  — subscribes to the admin-only "chat-queue" channel and refetches on
 *          every `chat:queue`. Admins are not participants of order threads, so
 *          `chat:notify` never reaches them.
 * vendor — a participant: its socket is auto-joined to `user:<id>`, which gets
 *          `chat:notify` for every new message and `chat:queue` on close/reopen.
 *          No subscribe needed (the chat-queue channel would 403 it anyway).
 *
 * The admin re-subscribes on every (re)connect: Socket.IO rooms do not survive a
 * reconnect, and without this the list would silently fall back to 30 s polling
 * after the first network blip.
 */
export function useOrderChatsLive(
  options: { enabled?: boolean; portal?: "admin" | "vendor" } = {}
): void {
  const { enabled = true, portal = "admin" } = options;
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!enabled) return;
    const socket = getSocketIO();
    if (!socket.connected) socket.connect();

    function subscribe() {
      socket.emit("subscribe", { channel: "chat-queue" });
    }
    function onChange() {
      void queryClient.invalidateQueries({ queryKey: [ORDER_CHATS_KEY] });
      void queryClient.invalidateQueries({ queryKey: [ORDER_CHATS_COUNTS_KEY] });
      void queryClient.invalidateQueries({ queryKey: CHAT_UNREAD_QUERY_KEY });
    }

    const isAdmin = portal === "admin";
    if (isAdmin) {
      if (socket.connected) subscribe();
      socket.on("connect", subscribe);
    } else {
      socket.on("chat:notify", onChange);
    }
    socket.on("chat:queue", onChange);
    return () => {
      if (isAdmin) socket.off("connect", subscribe);
      else socket.off("chat:notify", onChange);
      socket.off("chat:queue", onChange);
    };
  }, [enabled, portal, queryClient]);
}
