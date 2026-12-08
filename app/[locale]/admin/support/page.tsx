"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Send, Wifi, WifiOff, MessagesSquare } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button/button";
import { Textarea } from "@/components/ui/textarea";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/tailwindUtils/utils";
import { useDebounce } from "@/hooks/use-debounce";
import { TruncatedTooltip } from "@/components/ui/truncated-tooltip";
import {
  ChatFilterBar,
  EMPTY_CHAT_FILTER,
  hasActiveChatFilter,
  type ChatFilterValue,
} from "@/components/shared/chat-filter-bar";
import { filterConversations, useConversations, useMessages, useMarkRead } from "@/hooks/use-chat";
import { setActiveChatConversation } from "@/hooks/use-chat-unread";
import { useChatSocket } from "@/hooks/use-chat-socket";
import { conversationTitle } from "@/lib/chat/chat-display";
import type { Conversation, ConversationType, MessageType } from "@/hooks/use-chat";
import { useAppSelector } from "@/redux/store";
import { getUserFromCookies } from "@/lib/cookie/cookie";
import { useCurrentUser } from "@/hooks/use-current-user";
import { ChatMessageBubble } from "@/components/shared/chat-message-bubble";
import { ChatAttachButton } from "@/components/shared/chat-attach-button";

// ─── Helpers ──────────────────────────────────────────────────────────────────

function typeBadgeClass(type: ConversationType): string {
  if (type === "order") return "bg-warning/10 text-warning border-warning/20";
  if (type === "conflict") return "bg-[#CF2121]/10 text-[#CF2121] border-[#CF2121]/20";
  return "bg-muted text-muted-foreground border-border";
}

function typeLabel(type: ConversationType, t: ReturnType<typeof useTranslations>): string {
  if (type === "order") return t("type.order");
  if (type === "conflict") return t("type.conflict");
  return t("type.support");
}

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

function roleBadgeClass(role?: string | null): string {
  if (role === "vendor")
    return "bg-blue-500/10 text-blue-600 border-blue-500/20 dark:text-blue-400";
  if (role === "rider")
    return "bg-emerald-500/10 text-emerald-600 border-emerald-500/20 dark:text-emerald-400";
  return "bg-primary/10 text-primary border-primary/20";
}

// ─── Thread list item ─────────────────────────────────────────────────────────

function ThreadItem({
  conv,
  isActive,
  onClick,
  unreadLabel,
  tType,
}: {
  conv: Conversation;
  isActive: boolean;
  onClick: () => void;
  unreadLabel: string;
  tType: (k: string) => string;
}) {
  const t = useTranslations("admin.chat");
  let displayName = conversationTitle(conv, (role) =>
    t.has(`role.${role}`) ? t(`role.${role}`) : role
  );

  if (conv.type === "support") {
    displayName = displayName.replace(/^Support\s*[—\-]\s*/, "");
  }

  const unreadCount = 0;
  const role =
    conv.metadata?.openedByRole || (conv.vendorName ? "vendor" : conv.riderName ? "rider" : null);

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onClick();
        }
      }}
      className={cn(
        "relative w-full flex items-start gap-3 px-4 py-3 text-start transition-colors cursor-pointer",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        isActive ? "bg-primary/8" : "hover:bg-muted/40"
      )}
    >
      {isActive && <div className="absolute left-0 top-0 bottom-0 w-0.5 bg-primary" />}
      <Avatar className="h-9 w-9 shrink-0">
        <AvatarFallback className="text-xs font-semibold bg-muted text-muted-foreground">
          {getInitials(displayName)}
        </AvatarFallback>
      </Avatar>

      <div className="flex-1 min-w-0 overflow-hidden">
        <div className="flex items-center justify-between gap-2 min-w-0 w-full">
          <TruncatedTooltip
            text={displayName}
            className="text-sm font-semibold text-foreground truncate flex-1 min-w-0"
          />
          <span className="text-[10px] text-muted-foreground shrink-0 whitespace-nowrap">
            {formatRelativeTime(conv.lastMessageAt)}
          </span>
        </div>
        <TruncatedTooltip
          text={conv.lastMessageText ?? "—"}
          className="text-xs text-muted-foreground truncate mt-0.5 block w-full"
        />
        <div className="mt-1 flex flex-wrap items-center gap-1">
          {conv.type !== "support" && (
            <Badge className={cn("text-[10px] border font-normal", typeBadgeClass(conv.type))}>
              {tType(conv.type)}
            </Badge>
          )}
          {conv.type === "support" && role && (
            <Badge
              className={cn("text-[10px] border font-normal capitalize", roleBadgeClass(role))}
            >
              {role}
            </Badge>
          )}
          {conv.zoneName?.trim() && (
            <Badge className="text-[10px] border font-normal bg-muted text-muted-foreground border-border">
              {conv.zoneName}
            </Badge>
          )}
        </div>
      </div>
    </div>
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
    },
    [send]
  );

  let displayName = conversationTitle(
    conv,
    (role) => (t.has(`role.${role}`) ? t(`role.${role}`) : role),
    { includeBrand: true, noTruncate: true }
  );

  if (conv.type === "support") {
    displayName = displayName.replace(/^Support\s*[—\-]\s*/, "");
  }

  const role =
    conv.metadata?.openedByRole || (conv.vendorName ? "vendor" : conv.riderName ? "rider" : null);

  return (
    <>
      <div className="flex items-center gap-3 px-5 py-3 border-b border-border shrink-0">
        <Avatar className="h-8 w-8">
          <AvatarFallback className="text-xs font-semibold bg-muted text-muted-foreground">
            {getInitials(displayName)}
          </AvatarFallback>
        </Avatar>
        <div className="flex-1 min-w-0">
          <TruncatedTooltip
            text={displayName}
            className="text-sm font-semibold text-foreground truncate"
          />
          <span className="flex flex-wrap items-center gap-1 mt-0.5">
            {conv.type !== "support" && (
              <Badge className={cn("text-[10px] border font-normal", typeBadgeClass(conv.type))}>
                {typeLabel(conv.type, t)}
              </Badge>
            )}
            {conv.zoneName?.trim() && (
              <Badge className="text-[10px] border font-normal bg-muted text-muted-foreground border-border">
                {conv.zoneName}
              </Badge>
            )}
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {conv.type === "support" && role && (
            <Badge
              className={cn("text-[10px] border font-normal capitalize", roleBadgeClass(role))}
            >
              {role}
            </Badge>
          )}
        </div>
      </div>

      {isLoading ? (
        <div className="flex-1 min-h-0 flex items-center justify-center">
          <p className="text-sm text-muted-foreground">{t("loadingMessages")}</p>
        </div>
      ) : messages.length === 0 ? (
        <div className="flex-1 min-h-0 flex flex-col items-center justify-center gap-2 px-6 text-center">
          <MessagesSquare className="h-8 w-8 text-muted-foreground/40" />
          <p className="text-sm text-muted-foreground">{t("noMessages")}</p>
        </div>
      ) : (
        <ScrollArea className="flex-1 min-h-0">
          <div className="px-5 py-4 space-y-3 w-full">
            {messages.map((msg) => (
              <ChatMessageBubble
                key={msg.id}
                message={msg}
                isOwn={isOwn(msg.senderId)}
                youLabel={t("you")}
              />
            ))}
            <div ref={bottomRef} />
          </div>
        </ScrollArea>
      )}

      <div className="border-t border-border px-4 py-3 flex items-end gap-3 shrink-0">
        <div className="flex-1 flex items-end gap-2">
          <ChatAttachButton
            onSend={handleMediaSend}
            t={t}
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

import { NewSupportChatDialog } from "@/components/shared/new-support-chat-dialog";

// ─── Chat View Component ─────────────────────────────────────────────────────

function ChatView({ type }: { type: ConversationType }) {
  const t = useTranslations("admin.chat");
  const [activeConvId, setActiveConvId] = useState<string | null>(null);

  const [chatFilter, setChatFilter] = useState<ChatFilterValue>(EMPTY_CHAT_FILTER);
  const debouncedChatFilter = useDebounce(chatFilter, 300);

  const { data, isLoading, isError } = useConversations(type, debouncedChatFilter);
  let conversations = filterConversations(data?.items ?? [], debouncedChatFilter);

  // Hide empty conversations (no messages) unless it's currently active
  conversations = conversations.filter((c) => c.lastMessageAt !== null || c.id === activeConvId);

  const activeConv = conversations.find((c) => c.id === activeConvId) ?? null;
  const filtersActive = hasActiveChatFilter(debouncedChatFilter);

  return (
    <div className="flex flex-col gap-3">
      {type === "support" && (
        <div className="flex justify-end">
          <NewSupportChatDialog onChatCreated={setActiveConvId} />
        </div>
      )}
      <div className="flex h-[calc(100vh-18rem)] bg-card rounded-[var(--radius)] border border-border overflow-hidden">
        <div className="w-80 shrink-0 border-e border-border flex flex-col">
          <div className="px-4 py-3 border-b border-border">
            <ChatFilterBar value={chatFilter} onChange={setChatFilter} />
          </div>

          <ScrollArea className="flex-1 min-h-0">
            {isLoading ? (
              <p className="text-sm text-muted-foreground text-center py-10 px-4">{t("loading")}</p>
            ) : isError ? (
              <p className="text-sm text-destructive text-center py-10 px-4">{t("error")}</p>
            ) : conversations.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-10 px-4">
                {filtersActive ? t("filters.noMatch") : t("noThreads")}
              </p>
            ) : (
              <div className="divide-y divide-border">
                {conversations.map((conv) => (
                  <ThreadItem
                    key={conv.id}
                    conv={conv}
                    isActive={conv.id === activeConvId}
                    onClick={() => setActiveConvId(conv.id)}
                    unreadLabel={t("unread")}
                    tType={(k) => typeLabel(k as ConversationType, t)}
                  />
                ))}
              </div>
            )}
          </ScrollArea>
        </div>

        <div className="flex-1 flex flex-col min-w-0 min-h-0 h-full">
          {!activeConv ? (
            <div className="flex-1 flex flex-col items-center justify-center gap-3 px-6 text-center">
              <div className="h-14 w-14 rounded-full bg-muted flex items-center justify-center">
                <MessagesSquare className="h-7 w-7 text-muted-foreground" />
              </div>
              <p className="text-sm font-medium text-muted-foreground">{t("selectThread")}</p>
            </div>
          ) : (
            <ConversationPanel key={activeConv.id} conv={activeConv} t={t} />
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function SupportPage() {
  const t = useTranslations("admin.chat");

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-foreground">{t("title")}</h1>
      </div>

      <ChatView type="support" />
    </div>
  );
}
