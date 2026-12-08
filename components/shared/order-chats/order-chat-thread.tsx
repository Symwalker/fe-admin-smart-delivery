"use client";

// One order thread in Order Chats: header with Close / Reopen (admin only), messages,
// composer. Messaging itself is the SAME pipeline as every other chat surface
// (useMessages + useChatSocket: socket ACK, REST fallback, clientMsgId dedupe) —
// only Close / Reopen is new.

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { ExternalLink, Lock, MessagesSquare, RotateCcw, Send, Wifi, WifiOff } from "lucide-react";
import { Button } from "@/components/ui/button/button";
import { Textarea } from "@/components/ui/textarea";
import { ScrollArea } from "@/components/ui/scroll-area";
import { ChatMessageBubble } from "@/components/shared/chat-message-bubble";
import { ChatAttachButton } from "@/components/shared/chat-attach-button";
import { useMessages, useMarkRead, type MessageType } from "@/hooks/use-chat";
import { useChatSocket } from "@/hooks/use-chat-socket";
import { setActiveChatConversation } from "@/hooks/use-chat-unread";
import { useCurrentUser } from "@/hooks/use-current-user";
import { serverErrorMessage } from "@/lib/axios/server-error";
import {
  ORDER_CHATS_COUNTS_KEY,
  useSetOrderChatStatus,
  type OrderChatConversation,
} from "@/hooks/use-order-chats";
import { useQueryClient } from "@tanstack/react-query";
import { orderHref, type OrderChatsPortal } from "./portal";

interface OrderChatThreadProps {
  conv: OrderChatConversation;
  locale: string;
  portal: OrderChatsPortal;
}

export function OrderChatThread({ conv, locale, portal }: OrderChatThreadProps) {
  const t = useTranslations("admin.orderChats");
  const tChat = useTranslations("admin.chat");
  const [replyText, setReplyText] = useState("");
  const [isRecording, setIsRecording] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const { isOwn } = useCurrentUser();

  const { data: messagesData, isLoading } = useMessages(conv.id);
  const markRead = useMarkRead(conv.id);
  const { messages, connected, send, isSending } = useChatSocket(
    conv.id,
    messagesData?.items ?? []
  );
  const setStatus = useSetOrderChatStatus();

  // Mark read on open AND whenever someone else's message lands while the chat
  // is on screen — otherwise a message you are looking at still counts as
  // unread in the sidebar badge until you leave and come back. Keyed on the
  // newest incoming message id, so our own sends and re-renders don't re-fire.
  const queryClient = useQueryClient();
  const lastIncomingId = [...messages].reverse().find((m) => !isOwn(m.senderId))?.id ?? "";
  useEffect(() => {
    markRead.mutate(undefined, {
      onSuccess: () => void queryClient.invalidateQueries({ queryKey: [ORDER_CHATS_COUNTS_KEY] }),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conv.id, lastIncomingId]);

  // Suppress the global chat:notify toast for the thread being read.
  useEffect(() => {
    setActiveChatConversation(conv.id);
    return () => setActiveChatConversation(null);
  }, [conv.id]);

  useEffect(() => {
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

  function handleStatus(status: "open" | "closed") {
    setStatus.mutate(
      { id: conv.id, status },
      {
        onSuccess: () =>
          toast.success(status === "closed" ? t("toasts.closed") : t("toasts.reopened")),
        onError: (err) => toast.error(t("toasts.error"), { description: serverErrorMessage(err) }),
      }
    );
  }

  const isClosed = conv.status === "closed";
  const parties = [conv.vendorName, conv.riderName].filter((s) => s?.trim()).join(" · ");

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* Header */}
      <div className="flex flex-wrap items-center gap-3 px-5 py-3 border-b border-border shrink-0">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-mono text-sm font-semibold text-foreground" dir="ltr">
              #{conv.orderNumber ?? conv.id.slice(0, 8)}
            </span>
            {connected ? (
              <Wifi className="h-3 w-3 text-success" aria-label={tChat("connected")} />
            ) : (
              <WifiOff
                className="h-3 w-3 text-muted-foreground"
                aria-label={tChat("disconnected")}
              />
            )}
          </div>
          {parties && <p className="text-xs text-muted-foreground truncate mt-0.5">{parties}</p>}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {portal === "admin" && isClosed && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => handleStatus("open")}
              disabled={setStatus.isPending}
              className="gap-1.5 h-8"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {t("actions.reopen")}
            </Button>
          )}
          {portal === "admin" && !isClosed && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => handleStatus("closed")}
              disabled={setStatus.isPending}
              className="gap-1.5 h-8 text-muted-foreground"
            >
              <Lock className="h-3.5 w-3.5" />
              {t("actions.close")}
            </Button>
          )}
          {conv.orderId && (
            <Button asChild size="sm" variant="ghost" className="gap-1.5 h-8 xl:hidden">
              <Link href={orderHref(portal, locale, conv.orderId)}>
                <ExternalLink className="h-3.5 w-3.5" />
                {t("actions.viewOrder")}
              </Link>
            </Button>
          )}
        </div>
      </div>

      {isClosed && (
        <div className="px-5 py-2 text-xs text-muted-foreground bg-muted/40 border-b border-border shrink-0">
          {t("closedBanner")}
        </div>
      )}

      {/* Messages */}
      {isLoading ? (
        <div className="flex-1 min-h-0 flex items-center justify-center">
          <p className="text-sm text-muted-foreground">{tChat("loadingMessages")}</p>
        </div>
      ) : messages.length === 0 ? (
        <div className="flex-1 min-h-0 flex flex-col items-center justify-center gap-2 px-6 text-center">
          <MessagesSquare className="h-8 w-8 text-muted-foreground/40" />
          <p className="text-sm text-muted-foreground">{t("emptyThread")}</p>
        </div>
      ) : (
        <ScrollArea className="flex-1 min-h-0">
          <div className="px-5 py-4 space-y-3 w-full">
            {messages.map((msg) => (
              <ChatMessageBubble
                key={msg.id}
                message={msg}
                isOwn={isOwn(msg.senderId)}
                youLabel={tChat("you")}
              />
            ))}
            <div ref={bottomRef} />
          </div>
        </ScrollArea>
      )}

      {/* Composer */}
      <div className="border-t border-border px-4 py-3 flex items-end gap-3 shrink-0">
        <div className="flex-1 flex items-end gap-2">
          <ChatAttachButton
            onSend={handleMediaSend}
            t={tChat}
            disabled={isSending}
            onRecordingChange={setIsRecording}
          />
          {!isRecording && (
            <Textarea
              placeholder={tChat("replyPlaceholder")}
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  handleSend();
                }
              }}
              rows={2}
              className="flex-1 resize-none text-sm bg-background"
              disabled={isSending}
            />
          )}
        </div>
        {!isRecording && (
          <Button
            size="icon"
            onClick={handleSend}
            disabled={!replyText.trim() || isSending}
            className="h-9 w-9 shrink-0 bg-primary text-primary-foreground hover:bg-primary/90 rounded-[var(--radius-pill)]"
            aria-label={isSending ? tChat("sending") : tChat("send")}
          >
            <Send className="h-4 w-4 rtl:rotate-180" />
          </Button>
        )}
      </div>
    </div>
  );
}
