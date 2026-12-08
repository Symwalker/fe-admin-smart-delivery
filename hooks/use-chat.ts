// hooks/use-chat.ts
// React Query hooks for the /api/v1/chat backend module.
// All requests go through axiosInstance (auth-attached + subdomain header).

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { axiosInstance } from "@/lib/axios/axios-instance";
import { localDayRangeParams } from "@/lib/dates/local-day-range";
import { tenantDayEndMs, tenantDayStartMs } from "@/lib/dates/tenant-time";

// ─── Types ────────────────────────────────────────────────────────────────────

export type ConversationType = "order" | "support" | "conflict";
export type ConversationStatus = "open" | "closed";
export type SenderRole = "rider" | "vendor" | "admin" | "system";
export type MessageType = "text" | "system" | "image" | "audio" | "video" | "file";

export type Conversation = {
  id: string;
  type: ConversationType;
  orderId: string | null;
  orderNumber: string | null;
  vendorName: string | null;
  /**
   * WS2b — the vendor OWNER's name (Vendor.ownerName), beside the brand in
   * vendorName, so titles compose "[Brand] - [Owner]" without a client join.
   * Optional: absent until the backend serializer ships it.
   */
  vendorOwnerName?: string | null;
  zoneName: string | null;
  riderName: string | null;
  subject: string | null;
  status: ConversationStatus;
  participantIds: string[];
  lastMessageAt: string | null;
  lastMessageText: string | null;
  metadata?: {
    openedByRole?: string;
    [key: string]: any;
  };
  updatedAt: string;
};

export type Message = {
  id: string;
  conversationId: string;
  senderId: string;
  senderRole: SenderRole;
  senderName: string;
  /**
   * WS2a — the vendor BRAND (Vendor.name) for vendor-side senders (incl.
   * sub-users); null for rider/admin/system and on legacy rows. Composed into
   * "[Brand] - [Name]" by lib/chat/chat-display.ts — never render it raw.
   */
  senderBrand?: string | null;
  type: MessageType;
  body: string;
  clientMsgId: string;
  readBy: string[];
  createdAt: string;
  // Media fields — present when type is image | audio | video | file
  mediaUrl?: string;
  mediaType?: string;
  mediaMime?: string;
  mediaName?: string;
  thumbnailUrl?: string;
  mediaSize?: number;
  mediaDurationMs?: number;
  mediaWidth?: number;
  mediaHeight?: number;
};

// ─── Response envelopes ───────────────────────────────────────────────────────

type ConversationsResponse = {
  success: boolean;
  count: number;
  items: Conversation[];
};

type ConversationResponse = {
  success: boolean;
  data: Conversation;
};

type MessagesResponse = {
  success: boolean;
  items: Message[];
};

type SendMessageResponse = {
  success: boolean;
  data: Message;
  created: boolean;
};

type UploadMediaResponse = {
  success: boolean;
  data: {
    mediaUrl: string;
    mediaType: "image" | "video" | "audio" | "file";
    mediaMime: string;
    mediaSize: number;
    mediaName: string;
    mediaDurationMs: number | null;
    thumbnailUrl: null;
  };
};

type MarkReadResponse = {
  success: boolean;
  data: { updated: number };
};

// ─── Queries ──────────────────────────────────────────────────────────────────

/**
 * VB#3 — search / date filters for every chat surface.
 *
 * `q` matches the Trip ID (the city-prefixed order number, e.g. `KHI-1042`) and
 * the thread's participant names. `dateFrom` / `dateTo` are inclusive `YYYY-MM-DD`
 * days filtered on the thread's last-message time.
 */
export type ConversationFilters = {
  q?: string;
  dateFrom?: string;
  dateTo?: string;
  page?: number;
  limit?: number;
};

/** Strip blanks so the backend's additionalProperties:false schema never sees them. */
function cleanConversationFilters(
  filters: ConversationFilters = {}
): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  for (const [key, value] of Object.entries(filters)) {
    if (value === undefined || value === null) continue;
    if (typeof value === "string" && value.trim() === "") continue;
    if (typeof value === "number" && Number.isNaN(value)) continue;
    out[key] = typeof value === "string" ? value.trim() : value;
  }
  return out;
}

/**
 * List conversations, optionally filtered by type, free text and date range.
 * Polls every 30 s as a background freshness mechanism; socket handles live updates.
 *
 * The filters are sent to the server AND re-applied client-side by
 * `filterConversations` at the call sites. That is deliberate: the server-side
 * half of VB#3 is landing in parallel, and until it does the query params are
 * simply ignored — the client pass keeps the UI correct either way.
 *
 * dateFrom/dateTo go over the wire as the LOCAL day's boundary INSTANTS, not the
 * bare YYYY-MM-DD strings the filter bar holds: the server applies them with
 * `new Date(param)` (chat.service.js listConversations), so a bare day string
 * meant midnight UTC — `dateTo=today` excluded today's threads after 05:00 PKT,
 * and a single-day window matched nothing at all. `filterConversations` keeps
 * reading the bare strings, so both passes describe the same local day.
 */
export function useConversations(type?: ConversationType, params?: ConversationFilters) {
  const cleaned = cleanConversationFilters({
    ...params,
    ...localDayRangeParams(params?.dateFrom, params?.dateTo),
  });
  return useQuery<ConversationsResponse>({
    queryKey: ["chat-conversations", type ?? "all", cleaned],
    queryFn: async () => {
      const r = await axiosInstance.get<ConversationsResponse>("/api/v1/chat/conversations", {
        params: { ...(type ? { type } : {}), ...cleaned },
      });
      return r.data;
    },
    refetchInterval: 30_000,
  });
}

/**
 * Client-side twin of the server filter (see `useConversations`). Matching the
 * Trip ID means matching `orderNumber` — in this system the city-prefixed order
 * number IS the trip identifier (see field-contracts.md, "Order / trip
 * identifiers"), so there is no separate field to search.
 */
export function filterConversations(
  conversations: Conversation[],
  filters: ConversationFilters
): Conversation[] {
  const q = filters.q?.trim().toLowerCase() ?? "";
  // The SAME PKT bounds `useConversations` puts on the wire above. Written as
  // `new Date(`${ymd}T00:00:00`)` this resolved in the BROWSER's zone while the
  // wire params were already PKT, so on a non-PKT machine the client pass and
  // the server pass described two windows five hours apart and this re-filter
  // hid rows the server had legitimately returned. `dateTo` is an inclusive
  // DAY, hence the end-of-day bound.
  const from = tenantDayStartMs(filters.dateFrom);
  const to = tenantDayEndMs(filters.dateTo);

  if (!q && from === null && to === null) return conversations;

  return conversations.filter((c) => {
    if (q) {
      const haystack = [c.orderNumber, c.subject, c.vendorName, c.riderName, c.zoneName]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    if (from !== null || to !== null) {
      // Fall back to updatedAt so a thread with no messages yet is still datable.
      const stamp = new Date(c.lastMessageAt ?? c.updatedAt).getTime();
      if (Number.isNaN(stamp)) return false;
      if (from !== null && stamp < from) return false;
      if (to !== null && stamp > to) return false;
    }
    return true;
  });
}

/**
 * Get-or-create the conversation for an order. Enabled only when orderId is provided.
 */
export function useOrderConversation(orderId?: string) {
  return useQuery<ConversationResponse>({
    queryKey: ["chat-order-conversation", orderId],
    queryFn: async () => {
      const r = await axiosInstance.post<ConversationResponse>(
        `/api/v1/chat/conversations/order/${orderId!}`
      );
      return r.data;
    },
    enabled: !!orderId,
    // Don't auto-refetch — the conversation is stable after first fetch.
    staleTime: 60_000,
  });
}

export function useCreateSupportConversation() {
  const queryClient = useQueryClient();
  return useMutation({
    // No payload = the CALLER's own thread (vendor/rider ↔ platform) — the
    // backend get-or-creates it from the JWT. Admins pass a target user.
    mutationFn: async (payload?: {
      targetUserId: string;
      targetUserName: string;
      targetUserRole: string;
    }) => {
      const r = await axiosInstance.post<ConversationResponse>(
        "/api/v1/chat/conversations/support",
        payload ?? {}
      );
      return r.data.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["chat-conversations"] });
    },
  });
}

/**
 * Messages for a conversation, returned oldest-to-newest.
 * Enabled only when conversationId is present.
 */
export function useMessages(conversationId?: string, params?: { before?: string; limit?: number }) {
  return useQuery<MessagesResponse>({
    queryKey: ["chat-messages", conversationId, params],
    queryFn: async () => {
      const r = await axiosInstance.get<MessagesResponse>(
        `/api/v1/chat/conversations/${conversationId!}/messages`,
        { params }
      );
      return r.data;
    },
    enabled: !!conversationId,
    staleTime: 5_000,
  });
}

// ─── Mutations ────────────────────────────────────────────────────────────────

// Shared payload for both socket sends and the REST fallback.
export type SendMessagePayload = {
  body: string;
  clientMsgId: string;
  type?: MessageType;
  // Media fields — required when type is image | audio | video | file
  mediaUrl?: string;
  mediaMime?: string;
  mediaSize?: number;
  mediaName?: string;
  mediaDurationMs?: number;
  mediaWidth?: number;
  mediaHeight?: number;
  thumbnailUrl?: string;
};

/**
 * REST fallback for sending a message. The primary path is the socket ACK in
 * `use-chat-socket.ts`. This mutation is triggered only when the ACK times out.
 * The same `clientMsgId` is passed so the backend deduplicates.
 */
export function useSendMessage(conversationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: SendMessagePayload) => {
      const r = await axiosInstance.post<SendMessageResponse>(
        `/api/v1/chat/conversations/${conversationId}/messages`,
        payload
      );
      return r.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["chat-messages", conversationId] });
      void queryClient.invalidateQueries({ queryKey: ["chat-conversations"] });
      // Reading a thread clears its unread tally — refresh the global badge count.
      void queryClient.invalidateQueries({ queryKey: ["chat-unread"] });
    },
  });
}

/**
 * Upload a file attachment to the chat media endpoint.
 * Returns the media descriptor from the server (mediaUrl, mediaType, etc.).
 * Does NOT create a message — call send() afterwards with the returned descriptor.
 */
export function useUploadChatMedia() {
  return useMutation({
    mutationFn: async ({
      file,
      kind,
    }: {
      file: File;
      kind?: "image" | "video" | "audio" | "file";
    }) => {
      const form = new FormData();
      form.append("file", file);
      if (kind) form.append("kind", kind);
      const r = await axiosInstance.post<UploadMediaResponse>("/api/v1/chat/upload", form, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      return r.data.data;
    },
  });
}

/**
 * Mark all messages in a conversation as read by the current admin.
 */
export function useMarkRead(conversationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const r = await axiosInstance.post<MarkReadResponse>(
        `/api/v1/chat/conversations/${conversationId}/read`
      );
      return r.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["chat-messages", conversationId] });
      void queryClient.invalidateQueries({ queryKey: ["chat-conversations"] });
      // Marking a thread read clears its unread tally — refresh the global badge count.
      void queryClient.invalidateQueries({ queryKey: ["chat-unread"] });
    },
  });
}
