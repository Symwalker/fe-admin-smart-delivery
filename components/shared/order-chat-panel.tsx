"use client";

// components/shared/order-chat-panel.tsx
// Slide-in chat panel for the order detail page.
// Calls useOrderConversation to get-or-create the thread, then renders
// the live message list + composer via useChatSocket.

import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { MessageSquare, Send, Wifi, WifiOff, X } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/tailwindUtils/utils";
import { useOrderConversation, useMessages, useMarkRead } from "@/hooks/use-chat";
import { useChatSocket } from "@/hooks/use-chat-socket";
import { conversationTitle } from "@/lib/chat/chat-display";
import type { Conversation, MessageType } from "@/hooks/use-chat";
import { useCurrentUser } from "@/hooks/use-current-user";
import { ChatMessageBubble } from "@/components/shared/chat-message-bubble";
import { ChatAttachButton } from "@/components/shared/chat-attach-button";

// ─── Helpers ──────────────────────────────────────────────────────────────────

function getInitials(name: string): string {
  return name
    .split(" ")
    .slice(0, 2)
    .map((n) => n[0] ?? "")
    .join("")
    .toUpperCase();
}

// ─── Inner panel (rendered once conversation is resolved) ─────────────────────

function ChatInner({
  conversation,
  t,
  onClose,
}: {
  conversation: Conversation;
  t: ReturnType<typeof useTranslations>;
  onClose: () => void;
}) {
  const { isOwn } = useCurrentUser();
  const conversationId = conversation.id;
  const [replyText, setReplyText] = useState("");
  const [isRecording, setIsRecording] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  const { data: messagesData, isLoading } = useMessages(conversationId);
  const markRead = useMarkRead(conversationId);
  const { messages, connected, send, isSending } = useChatSocket(
    conversationId,
    messagesData?.items ?? []
  );

  useEffect(() => {
    markRead.mutate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversationId]);

  useEffect(() => {
    // Use setTimeout to ensure DOM is updated
    const timer = setTimeout(() => {
      bottomRef.current?.scrollIntoView({ behavior: "instant", block: "end" });
    }, 0);
    return () => clearTimeout(timer);
  }, [messages]);

  const handleSend = useCallback(() => {
    const trimmed = replyText.trim();
    if (!trimmed || isSending) return;
    send(trimmed);
    setReplyText("");
  }, [replyText, isSending, send]);

  // Handler for media sends from ChatAttachButton
  const handleMediaSend = useCallback(
    (
      body: string,
      media: {
        type: MessageType;
        mediaUrl: string;
        mediaMime: string;
        mediaSize: number;
        mediaName: string;
        mediaDurationMs?: number;
        thumbnailUrl?: string;
      }
    ) => {
      send(body, media);
      setIsRecording(false);
    },
    [send]
  );

  // WS2b — "[Brand] - [Owner] · Rider - [Name]" via the shared composer; the
  // order-number form stays as the fallback for threads with no names yet.
  const composed = conversationTitle(conversation, (role) =>
    t.has(`role.${role}`) ? t(`role.${role}`) : role
  );
  const orderNumber = conversation.orderNumber;
  const headerTitle =
    composed !== (orderNumber ? `#${orderNumber}` : conversation.id.slice(0, 8))
      ? composed
      : orderNumber
        ? t("orderConversation", { orderNumber })
        : t("orderThread");

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Header */}
      <div className="flex items-center gap-3 px-4 py-3 border-b border-border shrink-0">
        <Avatar className="h-7 w-7 shrink-0">
          <AvatarFallback className="text-xs font-semibold bg-primary/10 text-primary">
            {getInitials(headerTitle)}
          </AvatarFallback>
        </Avatar>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-foreground truncate">{headerTitle}</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {connected ? (
            <Wifi className="h-3 w-3 text-success" aria-label={t("connected")} />
          ) : (
            <WifiOff className="h-3 w-3 text-muted-foreground" aria-label={t("disconnected")} />
          )}
          <Button
            variant="ghost"
            size="icon"
            onClick={onClose}
            className="h-6 w-6 rounded-full"
            aria-label={t("closeChat")}
          >
            <X className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {/* Messages */}
      <ScrollArea className="flex-1 min-h-0">
        <div className="px-4 py-3 space-y-3 w-full">
          {isLoading ? (
            <p className="text-xs text-muted-foreground text-center py-8">{t("loadingMessages")}</p>
          ) : messages.length === 0 ? (
            <p className="text-xs text-muted-foreground text-center py-8">{t("noMessages")}</p>
          ) : (
            <>
              {messages.map((msg) => (
                <ChatMessageBubble
                  key={msg.id}
                  message={msg}
                  isOwn={isOwn(msg.senderId)}
                  youLabel={t("you")}
                />
              ))}
              <div ref={bottomRef} />
            </>
          )}
        </div>
      </ScrollArea>

      {/* Composer — rounded pill (matches Figma) */}
      <div className="border-t border-border px-3 py-3 shrink-0">
        <div className="flex items-center gap-2 rounded-[var(--radius-pill)] border border-border bg-background px-3 py-1.5">
          <ChatAttachButton
            onSend={handleMediaSend}
            t={t}
            disabled={isSending}
            onRecordingChange={setIsRecording}
          />
          {!isRecording && (
            <>
              <input
                type="text"
                placeholder={t("replyPlaceholder")}
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    handleSend();
                  }
                }}
                className="flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground disabled:opacity-60"
                disabled={isSending}
              />
              <button
                type="button"
                onClick={handleSend}
                disabled={!replyText.trim() || isSending}
                aria-label={isSending ? t("sending") : t("send")}
                className="shrink-0 text-primary transition-colors disabled:text-muted-foreground/40"
              >
                <Send className="h-4 w-4 rtl:rotate-180" />
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Public component ─────────────────────────────────────────────────────────

/**
 * OrderChatPanel — renders a collapsible chat panel for an order.
 *
 * @param orderId    The order ID used to get-or-create the chat conversation.
 * @param className  Extra class names to pass to the container.
 */
export function OrderChatPanel({ orderId, className }: { orderId: string; className?: string }) {
  const t = useTranslations("admin.chat");
  const [open, setOpen] = useState(false);

  const {
    data: convData,
    isLoading: convLoading,
    isError: convError,
  } = useOrderConversation(open ? orderId : undefined);

  const conversation = convData?.data ?? null;

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          "w-full rounded-[var(--radius)] border border-border bg-muted/20 p-5",
          "flex items-center justify-center gap-2 text-muted-foreground",
          "hover:bg-muted/40 transition-colors cursor-pointer",
          className
        )}
        aria-label={t("openChat")}
      >
        <MessageSquare className="h-5 w-5 opacity-50" />
        <span className="text-sm font-medium">{t("openChat")}</span>
      </button>
    );
  }

  return (
    <div
      className={cn(
        "rounded-[var(--radius)] border border-border bg-card overflow-hidden",
        "flex flex-col",
        "h-[560px]",
        className
      )}
    >
      {convLoading && (
        <div className="flex-1 flex items-center justify-center text-sm text-muted-foreground">
          {t("loading")}
        </div>
      )}

      {convError && (
        <div className="flex-1 flex items-center justify-center text-sm text-destructive">
          {t("error")}
        </div>
      )}

      {conversation && (
        <ChatInner conversation={conversation} t={t} onClose={() => setOpen(false)} />
      )}
    </div>
  );
}
