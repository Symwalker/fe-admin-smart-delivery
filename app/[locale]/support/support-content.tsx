"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Send, Wifi, WifiOff, LifeBuoy } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button/button";
import { Textarea } from "@/components/ui/textarea";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/tailwindUtils/utils";
import {
  filterConversations,
  useConversations,
  useCreateSupportConversation,
  useMessages,
  useMarkRead,
} from "@/hooks/use-chat";
import { toast } from "sonner";
import { serverErrorMessage } from "@/lib/axios/server-error";
import { useDebounce } from "@/hooks/use-debounce";
import {
  ChatFilterBar,
  EMPTY_CHAT_FILTER,
  hasActiveChatFilter,
  type ChatFilterValue,
} from "@/components/shared/chat-filter-bar";
import { useChatSocket } from "@/hooks/use-chat-socket";
import type { Conversation, ConversationType, MessageType } from "@/hooks/use-chat";
import { useAppSelector } from "@/redux/store";
import { getUserFromCookies } from "@/lib/cookie/cookie";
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

function formatRelativeTime(iso: string | null): string {
  if (!iso) return "";
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

// ─── Thread list item ─────────────────────────────────────────────────────────

function ThreadItem({
  conv,
  isActive,
  onClick,
}: {
  conv: Conversation;
  isActive: boolean;
  onClick: () => void;
}) {
  const displayName =
    conv.subject ?? (conv.orderNumber ? `#${conv.orderNumber}` : conv.id.slice(0, 8));

  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "w-full flex items-start gap-3 px-4 py-3 text-start transition-colors",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        isActive ? "bg-primary/8 border-s-2 border-primary" : "hover:bg-muted/40"
      )}
    >
      <Avatar className="h-9 w-9 shrink-0">
        <AvatarFallback className="text-xs font-semibold bg-muted text-muted-foreground">
          {getInitials(displayName)}
        </AvatarFallback>
      </Avatar>

      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-semibold text-foreground truncate">{displayName}</p>
          <span className="text-[10px] text-muted-foreground shrink-0">
            {formatRelativeTime(conv.lastMessageAt)}
          </span>
        </div>
        <p className="text-xs text-muted-foreground truncate mt-0.5">
          {conv.lastMessageText ?? "—"}
        </p>
        <div className="mt-1">
          <Badge
            className={cn(
              "text-[10px] border font-normal",
              conv.status === "open"
                ? "bg-success/10 text-success border-success/20"
                : "bg-muted text-muted-foreground border-border"
            )}
          >
            {conv.status}
          </Badge>
        </div>
      </div>
    </button>
  );
}

// ─── Conversation panel ───────────────────────────────────────────────────────

function ConversationPanel({
  conv,
  t,
}: {
  conv: Conversation;
  t: ReturnType<typeof useTranslations>;
}) {
  const [replyText, setReplyText] = useState("");
  const [isRecording, setIsRecording] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  const { isOwn } = useCurrentUser();

  // ChatAttachButton expects keys under admin.chat (attach, attachPhoto, etc.)
  // The support page uses useTranslations("support") for panel strings, so we
  // pull admin.chat separately for the attach button only.
  const tChat = useTranslations("admin.chat");

  const { data: messagesData, isLoading } = useMessages(conv.id);
  const markRead = useMarkRead(conv.id);
  const { messages, connected, send, isSending } = useChatSocket(
    conv.id,
    messagesData?.items ?? []
  );

  useEffect(() => {
    markRead.mutate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conv.id]);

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
    },
    [send]
  );

  const displayName =
    conv.subject ?? (conv.orderNumber ? `#${conv.orderNumber}` : conv.id.slice(0, 8));

  return (
    <>
      {/* Header */}
      <div className="flex items-center gap-3 px-5 py-3 border-b border-border shrink-0">
        <Avatar className="h-8 w-8">
          <AvatarFallback className="text-xs font-semibold bg-muted text-muted-foreground">
            {getInitials(displayName)}
          </AvatarFallback>
        </Avatar>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-foreground truncate">{displayName}</p>
          <Badge
            className={cn(
              "text-[10px] border font-normal",
              conv.status === "open"
                ? "bg-success/10 text-success border-success/20"
                : "bg-muted text-muted-foreground border-border"
            )}
          >
            {conv.status}
          </Badge>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {connected ? (
            <Wifi className="h-3.5 w-3.5 text-success" aria-label={t("connected")} />
          ) : (
            <WifiOff className="h-3.5 w-3.5 text-muted-foreground" aria-label={t("disconnected")} />
          )}
          <span className="text-[10px] text-muted-foreground">
            {connected ? t("connected") : t("disconnected")}
          </span>
        </div>
      </div>

      {/* Messages */}
      <ScrollArea className="flex-1 min-h-0">
        <div className="px-5 py-4 space-y-3 w-full">
          {isLoading ? (
            <p className="text-sm text-muted-foreground text-center py-10">
              {t("loadingMessages")}
            </p>
          ) : messages.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-10">{t("noMessages")}</p>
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

      {/* Reply box */}
      <div className="border-t border-border px-4 py-3 flex items-end gap-3 shrink-0">
        <div className="flex-1 flex items-end gap-2 relative">
          {/* Pass tChat (admin.chat) — it owns all attach/voice/upload keys */}
          <ChatAttachButton
            onSend={handleMediaSend}
            t={tChat}
            disabled={isSending}
            onRecordingChange={setIsRecording}
          />
          {!isRecording && (
            <Textarea
              placeholder={t("replyPlaceholder")}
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
            aria-label={isSending ? t("sending") : t("send")}
          >
            <Send className="h-4 w-4 rtl:rotate-180" />
          </Button>
        )}
      </div>
    </>
  );
}

// ─── Exported content component ───────────────────────────────────────────────

export function SupportContent() {
  const t = useTranslations("support");
  const tChat = useTranslations("admin.chat");
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  // VB#3 — the support inbox had no search or date filter at all.
  const [chatFilter, setChatFilter] = useState<ChatFilterValue>(EMPTY_CHAT_FILTER);
  const debouncedChatFilter = useDebounce(chatFilter, 300);

  const { isVendor, isOwn } = useCurrentUser();

  const supportType: ConversationType = "support";
  const { data, isLoading, isError } = useConversations(supportType, debouncedChatFilter);
  const conversations = filterConversations(data?.items ?? [], debouncedChatFilter);
  // Auto-select for vendors
  const activeConv =
    conversations.find((c) => c.id === activeConvId) ??
    (isVendor && conversations.length > 0 ? conversations[0] : null);
  const filtersActive = hasActiveChatFilter(debouncedChatFilter);

  // A vendor's support thread is created lazily, and vendors get no thread
  // list — so a vendor who had never contacted support saw only "Select a
  // conversation" with nothing to select and no way to start one. The empty
  // state now offers Start chat, which get-or-creates the caller's thread.
  const startChat = useCreateSupportConversation();
  const handleStartChat = () =>
    startChat.mutate(undefined, {
      onSuccess: (conv) => setActiveConvId(conv.id),
      onError: (err) => toast.error(t("startChatError"), { description: serverErrorMessage(err) }),
    });

  return (
    <div className="space-y-4">
      {/* Page header */}
      <div className="flex items-center gap-3">
        <LifeBuoy className="h-6 w-6 text-primary" />
        <h1 className="text-xl font-bold text-foreground">{t("title")}</h1>
      </div>

      {/* Two-pane layout */}
      <div className="flex h-[calc(100vh-13rem)] bg-card rounded-[var(--radius)] border border-border overflow-hidden">
        {/* LEFT — Thread list (hidden for vendors) */}
        {!isVendor && (
          <div className="w-72 shrink-0 border-e border-border flex flex-col">
            <div className="px-4 py-3 border-b border-border space-y-3">
              <p className="text-xs text-muted-foreground">{t("inboxDescription")}</p>
              {/* VB#3 — search by Trip ID + date range */}
              <ChatFilterBar value={chatFilter} onChange={setChatFilter} />
            </div>

            <ScrollArea className="flex-1">
              {isLoading ? (
                <p className="text-sm text-muted-foreground text-center py-10 px-4">
                  {t("loading")}
                </p>
              ) : isError ? (
                <p className="text-sm text-destructive text-center py-10 px-4">{t("error")}</p>
              ) : conversations.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-10 px-4">
                  {filtersActive ? tChat("filters.noMatch") : t("noThreads")}
                </p>
              ) : (
                <div className="divide-y divide-border">
                  {conversations.map((conv) => (
                    <ThreadItem
                      key={conv.id}
                      conv={conv}
                      isActive={conv.id === (activeConvId ?? activeConv?.id)}
                      onClick={() => setActiveConvId(conv.id)}
                    />
                  ))}
                </div>
              )}
            </ScrollArea>
          </div>
        )}

        {/* RIGHT — Conversation */}
        <div className="flex-1 flex flex-col min-w-0">
          {!activeConv && isVendor ? (
            <div className="flex-1 flex flex-col items-center justify-center gap-3 px-4 text-center">
              <LifeBuoy className="h-10 w-10 text-muted-foreground/40" />
              {isLoading ? (
                <p className="text-sm text-muted-foreground">{t("loading")}</p>
              ) : isError ? (
                <p className="text-sm text-destructive">{t("error")}</p>
              ) : (
                <>
                  <p className="text-sm text-muted-foreground">{t("startChatHint")}</p>
                  <Button
                    onClick={handleStartChat}
                    disabled={startChat.isPending}
                    className="rounded-[var(--radius-pill)] bg-primary text-primary-foreground hover:bg-primary/90"
                  >
                    {startChat.isPending ? t("startingChat") : t("startChat")}
                  </Button>
                </>
              )}
            </div>
          ) : !activeConv ? (
            <div className="flex-1 flex flex-col items-center justify-center gap-2">
              <LifeBuoy className="h-10 w-10 text-muted-foreground/40" />
              <p className="text-sm text-muted-foreground">{t("selectThread")}</p>
            </div>
          ) : (
            <ConversationPanel key={activeConv.id} conv={activeConv} t={t} />
          )}
        </div>
      </div>
    </div>
  );
}
