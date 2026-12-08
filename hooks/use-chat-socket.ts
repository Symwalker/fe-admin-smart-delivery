// hooks/use-chat-socket.ts
// Subscribes to a chat conversation via the Socket.io singleton.
// Reuses getSocketIO() — does NOT create a new connection.
//
// Server-side contract:
//   emit  → 'subscribe' { channel: 'chat', filters: { conversationId } }
//   emit  → 'chat:send' { conversationId, clientMsgId, body } + ACK callback
//   on    ← 'chat:message' { conversationId, message: Message, conversation: Conversation }
//   on    ← 'chat:notify'  { conversationId, message: Message, conversation: Conversation }
//   on    ← 'chat:read'    { conversationId, userId, ts }

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getSocketIO } from "@/socket/socket.io";
import { getUserFromCookies } from "@/lib/cookie/cookie";
import { useCurrentUser } from "./use-current-user";
import { useSendMessage } from "./use-chat";
import type { Message, Conversation, MessageType, SendMessagePayload } from "./use-chat";

// ─── Types ────────────────────────────────────────────────────────────────────

type SocketChatPayload = {
  conversationId: string;
  message: Message;
  conversation: Conversation;
};

// Retained for documentation — not consumed client-side yet; backend emits on chat:read
// eslint-disable-next-line @typescript-eslint/no-unused-vars
type SocketReadPayload = {
  conversationId: string;
  userId: string;
  ts: string;
};

type SocketAck = { ok: true; message: Message; created: boolean } | { ok: false; error: string };

const ACK_TIMEOUT_MS = 4_000;

// ─── Hook ─────────────────────────────────────────────────────────────────────

/**
 * Subscribes to a conversation room and exposes a `send()` function with
 * socket-ACK-then-REST fallback.
 *
 * - If the socket ACK returns within ~4 s, the REST call is skipped.
 * - If the ACK times out or returns `ok: false`, the REST mutation fires with
 *   the same `clientMsgId` so the backend deduplicates.
 * - Optimistic messages are reconciled by `clientMsgId` when the server echo arrives.
 *
 * @param conversationId - The conversation to subscribe to. Pass `undefined`
 *                         when no thread is selected — the hook no-ops cleanly.
 * @param initialMessages - REST-fetched messages to seed state before the socket
 *                          stream catches up.
 */
// Optional media fields that can be passed alongside (or instead of) a text body.
type MediaSendOptions = {
  type?: MessageType;
  mediaUrl?: string;
  mediaMime?: string;
  mediaSize?: number;
  mediaName?: string;
  mediaDurationMs?: number;
  mediaWidth?: number;
  mediaHeight?: number;
  thumbnailUrl?: string;
  /** Local object URL for an optimistic image preview. Swapped by server URL on reconcile. */
  localPreviewUrl?: string;
};

export function useChatSocket(
  conversationId: string | undefined,
  initialMessages: Message[] = []
): {
  messages: Message[];
  connected: boolean;
  send: (body: string, media?: MediaSendOptions) => void;
  isSending: boolean;
} {
  const [messages, setMessages] = useState<Message[]>(initialMessages);
  const [connected, setConnected] = useState(false);
  const [isSending, setIsSending] = useState(false);

  // Re-seed from the REST snapshot ONLY when the actual set of messages changes.
  // The parent commonly passes a fresh array each render (e.g. `data?.items ?? []`),
  // so we key the effect on a content signature, not the array reference — a
  // reference check here caused an infinite setState→render loop while loading.
  const initialMessagesRef = useRef<Message[]>(initialMessages);
  initialMessagesRef.current = initialMessages;
  const initialSig = initialMessages.map((m) => m.id).join(",");

  useEffect(() => {
    const init = initialMessagesRef.current;
    if (init.length === 0) return; // nothing to seed yet (still loading / empty thread)
    setMessages((prev) => {
      // Merge: server snapshot + any optimistic copies not yet echoed back.
      const byId = new Map<string, Message>();
      for (const m of init) byId.set(m.id, m);
      for (const m of prev) {
        if (!byId.has(m.id)) byId.set(m.id, m);
      }
      return Array.from(byId.values()).sort(
        (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
      );
    });
  }, [initialSig]);

  // Current user identity — via unified useCurrentUser hook
  const { userId: currentUserId, role: derivedRole, name: derivedName } = useCurrentUser();

  // REST fallback mutation
  const sendMutation = useSendMessage(conversationId ?? "");

  // Socket subscription + event listeners
  useEffect(() => {
    if (!conversationId) return;

    const socket = getSocketIO();
    if (!socket.connected) {
      socket.connect();
    }

    function onConnect() {
      setConnected(true);
      socket.emit("subscribe", { channel: "chat", filters: { conversationId } });
    }

    function onDisconnect() {
      setConnected(false);
    }

    function onChatMessage(payload: SocketChatPayload) {
      if (payload.conversationId !== conversationId) return;
      const incoming = payload.message;
      setMessages((prev) => {
        // Deduplicate: replace optimistic copy matched by clientMsgId, or append
        const existsByClientId = prev.findIndex(
          (m) => m.clientMsgId === incoming.clientMsgId && m.clientMsgId !== ""
        );
        if (existsByClientId !== -1) {
          // Reconcile: swap optimistic record with server-confirmed record
          const next = [...prev];
          next[existsByClientId] = incoming;
          return next;
        }
        // Check by server id (handles duplicate socket deliveries)
        if (prev.some((m) => m.id === incoming.id)) return prev;
        return [...prev, incoming].sort(
          (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
        );
      });
    }

    // chat:notify arrives when admin is NOT subscribed to the thread —
    // since we ARE subscribed here, we mostly care about badge resets upstream.
    // Still merge the message so there's no gap if both fire.
    function onChatNotify(payload: SocketChatPayload) {
      if (payload.conversationId !== conversationId) return;
      onChatMessage(payload);
    }

    if (socket.connected) {
      onConnect();
      setConnected(true);
    }

    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    socket.on("chat:message", onChatMessage);
    socket.on("chat:notify", onChatNotify);

    return () => {
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      socket.off("chat:message", onChatMessage);
      socket.off("chat:notify", onChatNotify);
    };
  }, [conversationId]);

  /**
   * Send a message: socket-ACK-then-REST fallback.
   *
   * 1. Generate a UUID clientMsgId.
   * 2. Append an optimistic message immediately (for media, use localPreviewUrl
   *    as a temporary preview until the server echo replaces it).
   * 3. Emit `chat:send` and wait up to ACK_TIMEOUT_MS for the ACK.
   * 4. If ACK ok → done (server echo via `chat:message` will reconcile).
   * 5. If ACK times out or ok===false → fire REST POST with same clientMsgId.
   */
  const send = useCallback(
    (body: string, media?: MediaSendOptions) => {
      const isMediaMessage = !!media?.type && media.type !== "text";
      // For text messages, body must be non-empty. For media, body is an optional caption.
      if (!conversationId) return;
      if (!isMediaMessage && !body.trim()) return;

      const clientMsgId = crypto.randomUUID();
      const now = new Date().toISOString();
      const msgType = media?.type ?? "text";

      const roleNormalized: Message["senderRole"] =
        derivedRole === "vendor" || derivedRole === "vendor_sub"
          ? "vendor"
          : derivedRole === "rider"
            ? "rider"
            : derivedRole === "system"
              ? "system"
              : "admin";

      // Optimistic record — id is temporary, will be replaced when server echo arrives.
      // For images, use localPreviewUrl so the user sees an instant preview.
      const optimistic: Message = {
        id: `optimistic-${clientMsgId}`,
        conversationId,
        senderId: currentUserId ?? "unknown",
        senderRole: roleNormalized,
        senderName: derivedName ?? (roleNormalized === "vendor" ? "Vendor" : "Admin"),
        type: msgType,
        body,
        clientMsgId,
        readBy: [],
        createdAt: now,
        mediaUrl: media?.localPreviewUrl ?? media?.mediaUrl,
        mediaType: media?.type,
        mediaMime: media?.mediaMime,
        mediaName: media?.mediaName,
        mediaSize: media?.mediaSize,
        mediaDurationMs: media?.mediaDurationMs,
        mediaWidth: media?.mediaWidth,
        thumbnailUrl: media?.thumbnailUrl,
      };

      setMessages((prev) => [...prev, optimistic]);
      setIsSending(true);

      const socket = getSocketIO();
      let ackReceived = false;

      // Payload for both socket and REST — include all media fields if present
      const sendPayload: SendMessagePayload = {
        body,
        clientMsgId,
        type: msgType,
        ...(media
          ? {
              mediaUrl: media.mediaUrl,
              mediaMime: media.mediaMime,
              mediaSize: media.mediaSize,
              mediaName: media.mediaName,
              mediaDurationMs: media.mediaDurationMs,
              mediaWidth: media.mediaWidth,
              mediaHeight: media.mediaHeight,
              thumbnailUrl: media.thumbnailUrl,
            }
          : {}),
      };

      const timer = setTimeout(() => {
        if (ackReceived) return;
        // ACK timed out — fall back to REST
        sendMutation.mutate(sendPayload, {
          onSettled: () => setIsSending(false),
        });
      }, ACK_TIMEOUT_MS);

      socket.emit("chat:send", { conversationId, ...sendPayload }, (ack: SocketAck) => {
        ackReceived = true;
        clearTimeout(timer);

        if (ack.ok) {
          // Server will echo via `chat:message`; optimistic record reconciles there.
          setIsSending(false);
        } else {
          // ack.ok === false — explicit failure, fall back to REST
          sendMutation.mutate(sendPayload, {
            onSettled: () => setIsSending(false),
          });
        }
      });
    },
    [conversationId, currentUserId, derivedRole, derivedName, sendMutation]
  );

  return { messages, connected, send, isSending };
}
