// hooks/use-chat-unread.ts
// Global chat unread-count for the admin, surfaced as a sidebar badge.
//
// Server-side contract (fixed, cross-stack):
//   GET /api/v1/chat/unread-count
//     → { success, data: { total, byConversation: { "<conversationId>": <int> } } }
//   socket ← 'chat:notify' { conversationId, message, conversation }
//     emitted when the admin is NOT subscribed to the thread.
//
// All HTTP goes through axiosInstance (auth + subdomain auto-attached).
// The socket reuses the getSocketIO() singleton — it never creates a connection.

"use client";

import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { axiosInstance } from "@/lib/axios/axios-instance";
import { getSocketIO } from "@/socket/socket.io";
import type { Conversation, Message } from "./use-chat";

// ─── Response envelope ─────────────────────────────────────────────────────────

export type ChatUnreadData = {
  total: number;
  byConversation: Record<string, number>;
};

type UnreadCountResponse = {
  success: boolean;
  data: ChatUnreadData;
};

type SocketNotifyPayload = {
  conversationId: string;
  message: Message;
  conversation: Conversation;
};

// ─── Active-conversation tracking ──────────────────────────────────────────────
// Module-level so the open thread is known across components without a new RTK
// slice. The Queries screen calls setActiveChatConversation(id) when a thread is
// opened and clear()s on unmount; the toast listener below suppresses toasts for
// the conversation the admin is currently reading.

let activeChatConversationId: string | null = null;

/** Record (or clear) the conversation the admin is currently viewing. */
export function setActiveChatConversation(conversationId: string | null): void {
  activeChatConversationId = conversationId;
}

/** The conversation the admin is currently viewing, if any. */
export function getActiveChatConversation(): string | null {
  return activeChatConversationId;
}

// ─── Query key ─────────────────────────────────────────────────────────────────

export const CHAT_UNREAD_QUERY_KEY = ["chat-unread"] as const;

// ─── Query ─────────────────────────────────────────────────────────────────────

function useChatUnreadQuery(enabled: boolean) {
  return useQuery<ChatUnreadData>({
    queryKey: CHAT_UNREAD_QUERY_KEY,
    queryFn: async () => {
      const r = await axiosInstance.get<UnreadCountResponse>("/api/v1/chat/unread-count");
      return r.data.data;
    },
    enabled,
    refetchInterval: 30_000,
    // The endpoint is part of a parallel backend workstream. If it isn't live
    // yet, fail quietly (no retry storm) so the admin shell stays usable and the
    // badge simply shows nothing.
    retry: (failureCount, error: unknown) => {
      const status = (error as { response?: { status?: number } })?.response?.status;
      if (status === 404 || status === 401 || status === 403) return false;
      return failureCount < 2;
    },
  });
}

/**
 * Per-conversation unread counts WITHOUT the `chat:notify` toast listener.
 * useChatUnread is mounted once by the sidebar; mounting it again on a screen
 * would register a second listener and every new message would toast twice.
 * Shares the same query (and cache) as useChatUnread.
 */
export function useChatUnreadByConversation(): Record<string, number> {
  return useChatUnreadQuery(true).data?.byConversation ?? {};
}

// ─── Hook ──────────────────────────────────────────────────────────────────────

/**
 * Polls the global unread count every 30 s and keeps it live via `chat:notify`.
 *
 * - On `chat:notify`, the badge query is invalidated so the count refreshes.
 * - A toast fires only when the incoming message belongs to a conversation the
 *   admin is NOT currently viewing (and is not the admin's own echo).
 *
 * @param options.enabled - Gate the query/socket wiring on auth-readiness so we
 *   don't poll an unauthenticated endpoint (defaults to true).
 */
export function useChatUnread(options: { enabled?: boolean } = {}) {
  const { enabled = true } = options;
  const queryClient = useQueryClient();
  const t = useTranslations("admin.chat");

  const query = useChatUnreadQuery(enabled);

  useEffect(() => {
    if (!enabled) return;

    const socket = getSocketIO();
    if (!socket.connected) socket.connect();

    function onChatNotify(payload: SocketNotifyPayload) {
      // Always refresh the badge — a new message changes the unread tally.
      void queryClient.invalidateQueries({ queryKey: CHAT_UNREAD_QUERY_KEY });

      // Suppress the toast when the admin is already reading this thread, or when
      // the event echoes the admin's own message.
      const isViewing = getActiveChatConversation() === payload.conversationId;
      const isOwnEcho = payload.message?.senderRole === "admin";
      if (isViewing || isOwnEcho) return;

      const senderName = payload.message?.senderName?.trim();
      toast.message(t("newMessageToast"), {
        description: senderName || undefined,
        icon: "💬",
      });
    }

    socket.on("chat:notify", onChatNotify);
    return () => {
      socket.off("chat:notify", onChatNotify);
    };
  }, [enabled, queryClient, t]);

  return {
    total: query.data?.total ?? 0,
    byConversation: query.data?.byConversation ?? {},
    isLoading: query.isLoading,
    isError: query.isError,
  };
}
