"use client";

import { useMemo, useState, useCallback, useEffect, useRef } from "react";
import { useTranslations } from "next-intl";
import {
  ShieldAlert,
  MessagesSquare,
  Wifi,
  WifiOff,
  Send,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  ChevronLeft,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipTrigger, TooltipContent } from "@/components/ui/tooltip";
import { TruncatedTooltip } from "@/components/ui/truncated-tooltip";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/tailwindUtils/utils";
import {
  useConflictsList,
  useConflictsLive,
  type Conflict,
  type ConflictStatus,
} from "@/hooks/use-conflicts";
import { useChatUnread, setActiveChatConversation } from "@/hooks/use-chat-unread";
import { useCurrentLocale } from "@/hooks/use-current-locale";
import { useDebounce } from "@/hooks/use-debounce";
import {
  ChatFilterBar,
  EMPTY_CHAT_FILTER,
  type ChatFilterValue,
  hasActiveChatFilter,
} from "@/components/shared/chat-filter-bar";
import { formatTenantDateTime, tenantDayEndMs, tenantDayStartMs } from "@/lib/dates/tenant-time";
import { useMessages, useMarkRead, type MessageType } from "@/hooks/use-chat";
import { useChatSocket } from "@/hooks/use-chat-socket";
import { useCurrentUser } from "@/hooks/use-current-user";
import { ChatMessageBubble } from "@/components/shared/chat-message-bubble";
import { ChatAttachButton } from "@/components/shared/chat-attach-button";
import { conversationTitle } from "@/lib/chat/chat-display";
import {
  ConflictStatusControl,
  conflictStatusBadgeClass,
} from "@/components/shared/conflict-status-control";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Button } from "@/components/ui/button/button";
import { Textarea } from "@/components/ui/textarea";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import Link from "next/link";
import { CodSettlementPanel } from "./components/cod-settlement-panel";
import { isCodSettlementClaim } from "@/lib/conflicts/cod-settlement";
import { formatMoneyWithCurrency, isolateLtr } from "@/lib/money/money";

const STATUS_TABS = ["all", "open", "pending", "in_process", "closed"] as const;
type StatusTab = (typeof STATUS_TABS)[number];

function categoryBadgeClass(category: string): string {
  switch (category) {
    case "payment":
      return "bg-warning/10 text-warning border-warning/20";
    case "damaged_item":
    case "wrong_item":
      return "bg-[#F15922]/10 text-[#F15922] border-[#F15922]/20";
    case "rider_behavior":
    case "vendor_behavior":
      return "bg-[#CF2121]/10 text-[#CF2121] border-[#CF2121]/20";
    default:
      return "bg-muted text-muted-foreground border-border";
  }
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

// ─── Conflict List Item ─────────────────────────────────────────────────────────

function ConflictItem({
  conflict,
  isActive,
  onClick,
  unreadCount,
  statusLabelText,
  claimLabelText,
}: {
  conflict: Conflict;
  isActive: boolean;
  onClick: () => void;
  unreadCount: number;
  statusLabelText: string;
  /** Set on a COD settlement claim, which has no Trip ID to title the row with. */
  claimLabelText: string | null;
}) {
  const displayName = claimLabelText ?? (conflict.orderNumber ? `#${conflict.orderNumber}` : "—");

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
        <AvatarFallback className="text-xs font-semibold bg-[#CF2121]/10 text-[#CF2121]">
          <ShieldAlert className="h-4 w-4" />
        </AvatarFallback>
      </Avatar>

      <div className="flex-1 min-w-0 overflow-hidden">
        <div className="flex items-center justify-between gap-2 min-w-0 w-full">
          <TruncatedTooltip
            text={displayName}
            className="text-sm font-semibold text-foreground truncate flex-1 min-w-0"
          />
          <span className="text-[10px] text-muted-foreground shrink-0 whitespace-nowrap">
            {formatRelativeTime(conflict.createdAt)}
          </span>
        </div>
        <TruncatedTooltip
          text={conflict.description ?? "—"}
          className="text-xs text-muted-foreground truncate mt-0.5 block w-full"
        />
        <div className="mt-1 flex flex-wrap items-center gap-1">
          <Badge
            className={cn(
              "text-[10px] border font-normal",
              conflictStatusBadgeClass(conflict.status)
            )}
          >
            {statusLabelText}
          </Badge>
        </div>
      </div>

      {unreadCount > 0 && (
        <span className="mt-0.5 h-4 min-w-4 rounded-full bg-primary text-primary-foreground text-[10px] font-bold flex items-center justify-center px-1 shrink-0">
          {unreadCount}
        </span>
      )}
    </div>
  );
}

// ─── Conflict Chat Panel ───────────────────────────────────────────────────────

function ConflictChatPanel({
  conflict,
  t,
  tChatRole,
  locale,
}: {
  conflict: Conflict;
  t: ReturnType<typeof useTranslations>;
  tChatRole: ReturnType<typeof useTranslations>;
  locale: string;
}) {
  const conversationId = conflict.conversationId;
  const [replyText, setReplyText] = useState("");
  const [isRecording, setIsRecording] = useState(false);
  const [isDetailsOpen, setIsDetailsOpen] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  const { isOwn } = useCurrentUser();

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
    setActiveChatConversation(conversationId);
    return () => setActiveChatConversation(null);
  }, [conversationId]);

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

  const title = conversationTitle(
    {
      id: conflict.conversationId,
      vendorName: conflict.vendorName,
      riderName: conflict.riderName,
      orderNumber: conflict.orderNumber,
    },
    (role) => (tChatRole.has(`role.${role}`) ? tChatRole(`role.${role}`) : role),
    { includeBrand: true, noTruncate: true }
  );

  const categoryLabel = (category: string) =>
    t.has(`category.${category}`) ? t(`category.${category}`) : category.replace(/_/g, " ");
  const roleLabel = (role: string) =>
    t.has(`raisedByRole.${role}`) ? t(`raisedByRole.${role}`) : role;
  const statusLabel = (status: string) =>
    t.has(`status.${status}`) ? t(`status.${status}`) : status.replace(/_/g, " ");

  return (
    <div className="flex flex-col h-full min-h-0 bg-card">
      {/* Header with Collapsible Details */}
      <Collapsible
        open={isDetailsOpen}
        onOpenChange={setIsDetailsOpen}
        className="border-b border-border bg-muted/30"
      >
        <div
          className="flex items-center justify-between px-5 py-3 shrink-0 cursor-pointer"
          onClick={() => setIsDetailsOpen(!isDetailsOpen)}
        >
          <div className="flex items-center gap-3 min-w-0">
            <Avatar className="h-8 w-8">
              <AvatarFallback className="text-xs font-semibold bg-[#CF2121]/10 text-[#CF2121]">
                <ShieldAlert className="h-4 w-4" />
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0 flex-1">
              <TruncatedTooltip
                text={title}
                className="text-sm font-semibold text-foreground truncate"
              />
              <div className="flex items-center gap-2 mt-0.5">
                <Badge
                  className={cn(
                    "text-[10px] border font-normal",
                    conflictStatusBadgeClass(conflict.status)
                  )}
                >
                  {statusLabel(conflict.status)}
                </Badge>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-4 shrink-0">
            <span className="text-xs font-medium text-primary hidden sm:inline-block">
              See details
            </span>
            {isDetailsOpen ? (
              <ChevronUp className="h-4 w-4 text-muted-foreground" />
            ) : (
              <ChevronDown className="h-4 w-4 text-muted-foreground" />
            )}
          </div>
        </div>

        <CollapsibleContent>
          {/* The pane is a fixed-height overflow-hidden box, so a tall detail block
              (a COD claim's settlement panel) was clipped with no way to reach the
              approve button. Cap it and scroll it on its own; the chat keeps the rest. */}
          <div className="p-5 border-t border-border bg-background space-y-4 max-h-[60vh] overflow-y-auto overscroll-contain">
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div className="space-y-2">
                {/* No Trip ID on a COD claim (orderId NULL) — see the claim panel. */}
                {conflict.orderId && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">{t("detail.tripId")}</span>
                    <Link
                      href={`/${locale}/admin/orders/${conflict.orderId}`}
                      className="font-mono font-semibold text-primary underline"
                      dir="ltr"
                    >
                      #{conflict.orderNumber}
                    </Link>
                  </div>
                )}
                {conflict.vendorName && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">{t("detail.vendor")}</span>
                    <span className="font-medium text-end">{conflict.vendorName}</span>
                  </div>
                )}
                {conflict.riderName && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">{t("detail.rider")}</span>
                    <span className="font-medium text-end">{conflict.riderName}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-muted-foreground">{t("detail.raisedBy")}</span>
                  <span className="font-medium capitalize">{roleLabel(conflict.raisedByRole)}</span>
                </div>
              </div>
              <div className="space-y-2">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">{t("detail.category")}</span>
                  <span className="font-medium">{categoryLabel(conflict.category)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">{t("detail.createdAt")}</span>
                  <span className="text-muted-foreground tabular-nums" dir="ltr">
                    {formatTenantDateTime(conflict.createdAt)}
                  </span>
                </div>
              </div>
            </div>

            <div className="space-y-1">
              <span className="text-xs text-muted-foreground">{t("detail.description")}</span>
              <p className="text-sm bg-muted/20 rounded-[var(--radius)] border border-border p-3">
                {conflict.description}
              </p>
            </div>

            <CodSettlementPanel conflict={conflict} />

            <div className="pt-2">
              <ConflictStatusControl conflict={conflict} />
            </div>
          </div>
        </CollapsibleContent>
      </Collapsible>

      {/* Messages */}
      {isLoading ? (
        <div className="flex-1 min-h-0 flex items-center justify-center">
          <p className="text-sm text-muted-foreground">{tChatRole("loadingMessages")}</p>
        </div>
      ) : messages.length === 0 ? (
        <div className="flex-1 min-h-0 flex flex-col items-center justify-center gap-2 px-6 text-center">
          <MessagesSquare className="h-8 w-8 text-muted-foreground/40" />
          <p className="text-sm text-muted-foreground">{tChatRole("noMessages")}</p>
        </div>
      ) : (
        <ScrollArea className="flex-1 min-h-0">
          <div className="px-5 py-4 space-y-3 w-full">
            {messages.map((msg) => (
              <ChatMessageBubble
                key={msg.id}
                message={msg}
                isOwn={isOwn(msg.senderId)}
                youLabel={tChatRole("you")}
              />
            ))}
            <div ref={bottomRef} />
          </div>
        </ScrollArea>
      )}

      {/* Reply box */}
      <div className="border-t border-border px-4 py-3 flex items-end gap-3 shrink-0 bg-background">
        <div className="flex-1 flex items-end gap-2">
          <ChatAttachButton
            onSend={handleMediaSend}
            t={tChatRole}
            disabled={isSending}
            onRecordingChange={setIsRecording}
          />
          {!isRecording && (
            <Textarea
              placeholder={tChatRole("replyPlaceholder")}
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
            aria-label={isSending ? tChatRole("sending") : tChatRole("send")}
          >
            <Send className="h-4 w-4 rtl:rotate-180" />
          </Button>
        )}
      </div>
    </div>
  );
}

// ─── Filter pill ──────────────────────────────────────────────────────────────

function FilterPill({
  active,
  label,
  onClick,
}: {
  active: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "px-3 py-1 text-xs rounded-full border font-medium transition-colors",
        active
          ? "bg-primary text-primary-foreground border-primary"
          : "bg-transparent text-muted-foreground border-border hover:bg-muted/50"
      )}
    >
      {label}
    </button>
  );
}

// ─── Filter Container ─────────────────────────────────────────────────────────

function FilterPillContainer({ children }: { children: React.ReactNode }) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [showLeft, setShowLeft] = useState(false);
  const [showRight, setShowRight] = useState(true);

  const handleScroll = useCallback(() => {
    if (!scrollRef.current) return;
    const { scrollLeft, scrollWidth, clientWidth } = scrollRef.current;
    setShowLeft(scrollLeft > 0);
    setShowRight(Math.ceil(scrollLeft + clientWidth) < scrollWidth);
  }, []);

  useEffect(() => {
    handleScroll();
    window.addEventListener("resize", handleScroll);
    return () => window.removeEventListener("resize", handleScroll);
  }, [handleScroll, children]);

  return (
    <div className="relative flex items-center w-full">
      {showLeft && (
        <div className="absolute left-0 top-0 bottom-0 w-12 bg-gradient-to-r from-card via-card/90 to-transparent flex items-center justify-start z-10 pl-1">
          <button
            onClick={() => scrollRef.current?.scrollBy({ left: -150, behavior: "smooth" })}
            className="flex items-center justify-center h-7 w-7 rounded-full bg-muted shadow-md hover:bg-muted/80 transition-colors"
            aria-label="Scroll left"
          >
            <ChevronLeft className="h-4 w-4 text-foreground/70 transition-colors" />
          </button>
        </div>
      )}
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="w-full overflow-x-auto whitespace-nowrap scroll-smooth pb-1"
        style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}
      >
        <style
          dangerouslySetInnerHTML={{
            __html: `#conflict-filters-scroll::-webkit-scrollbar { display: none; }`,
          }}
        />
        <div id="conflict-filters-scroll" className="flex items-center gap-2 w-max pr-6 pl-1">
          {children}
        </div>
      </div>
      {showRight && (
        <div className="absolute right-0 top-0 bottom-0 w-12 bg-gradient-to-l from-card via-card/90 to-transparent flex items-center justify-end z-10 pr-1">
          <button
            onClick={() => scrollRef.current?.scrollBy({ left: 150, behavior: "smooth" })}
            className="flex items-center justify-center h-7 w-7 rounded-full bg-muted shadow-md hover:bg-muted/80 transition-colors"
            aria-label="Scroll right"
          >
            <ChevronRight className="h-4 w-4 text-foreground/70 transition-colors" />
          </button>
        </div>
      )}
    </div>
  );
}

// ─── Page ──────────────────────────────────────────────────────────────────────

export default function ConflictsPage() {
  const t = useTranslations("admin.conflicts");
  const tCommon = useTranslations("admin.common");
  const tChatRole = useTranslations("admin.chat");
  const locale = useCurrentLocale();

  const [tab, setTab] = useState<StatusTab>("all");
  const [activeConflictId, setActiveConflictId] = useState<string | null>(null);

  const [chatFilter, setChatFilter] = useState<ChatFilterValue>(EMPTY_CHAT_FILTER);
  const debouncedFilter = useDebounce(chatFilter, 300);

  useConflictsLive();

  const statusParam: ConflictStatus | undefined = tab === "all" ? undefined : tab;
  const { data, isLoading, isError } = useConflictsList(statusParam ? { status: statusParam } : {});

  const { byConversation } = useChatUnread();

  const items = useMemo(() => {
    const list = data?.items ?? [];
    const q = debouncedFilter.q.trim().toLowerCase();
    const from = tenantDayStartMs(debouncedFilter.dateFrom);
    const to = tenantDayEndMs(debouncedFilter.dateTo);
    if (!q && from === null && to === null) return list;

    return list.filter((c) => {
      if (q) {
        // A COD claim has no Trip ID — find it by vendor / rider instead.
        const haystack = [c.orderNumber, c.vendorName, c.riderName, c.category, c.description]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      if (from !== null || to !== null) {
        const stamp = new Date(c.createdAt).getTime();
        if (Number.isNaN(stamp)) return false;
        if (from !== null && stamp < from) return false;
        if (to !== null && stamp > to) return false;
      }
      return true;
    });
  }, [data?.items, debouncedFilter]);

  const statusLabel = (status: string) =>
    t.has(`status.${status}`) ? t(`status.${status}`) : status.replace(/_/g, " ");

  const activeConflict = items.find((c) => c.id === activeConflictId) ?? null;
  const filtersActive = hasActiveChatFilter(debouncedFilter);

  return (
    <div className="space-y-4">
      {/* Page header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-5 w-5 text-[#CF2121]" />
          <h1 className="text-xl font-bold text-foreground">{t("title")}</h1>
          {(data?.count ?? 0) > 0 && (
            <Badge className="bg-[#CF2121]/10 text-[#CF2121] border-[#CF2121]/20 text-[10px] px-1.5 py-0 h-5 rounded-full">
              {data!.count}
            </Badge>
          )}
        </div>
      </div>

      {/* Two-pane layout */}
      <div className="flex h-[calc(100vh-13rem)] bg-card rounded-[var(--radius)] border border-border overflow-hidden">
        {/* LEFT — Thread list */}
        <div className="w-80 shrink-0 border-e border-border flex flex-col">
          {/* Filter pills */}
          <div className="px-4 py-3 border-b border-border">
            <FilterPillContainer>
              {STATUS_TABS.map((s) => (
                <FilterPill
                  key={s}
                  active={tab === s}
                  label={s === "all" ? t("tabs.all") : statusLabel(s)}
                  onClick={() => setTab(s)}
                />
              ))}
            </FilterPillContainer>
          </div>

          <div className="px-4 py-3 border-b border-border">
            <ChatFilterBar
              value={chatFilter}
              onChange={setChatFilter}
              searchPlaceholder={tCommon("search")}
            />
          </div>

          <ScrollArea className="flex-1 min-h-0">
            {isLoading ? (
              <p className="text-sm text-muted-foreground text-center py-10 px-4">
                {tCommon("loading")}
              </p>
            ) : isError ? (
              <p className="text-sm text-destructive text-center py-10 px-4">{tCommon("error")}</p>
            ) : items.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-10 px-4">
                {filtersActive ? t("empty") : t("empty")}
              </p>
            ) : (
              <div className="divide-y divide-border">
                {items.map((conflict) => (
                  <ConflictItem
                    key={conflict.id}
                    conflict={conflict}
                    isActive={conflict.id === activeConflictId}
                    onClick={() => setActiveConflictId(conflict.id)}
                    unreadCount={byConversation[conflict.conversationId] ?? 0}
                    statusLabelText={statusLabel(conflict.status)}
                    claimLabelText={
                      isCodSettlementClaim(conflict) && conflict.codSettlement
                        ? t("cod.listLabel", {
                            amount: isolateLtr(
                              formatMoneyWithCurrency(conflict.codSettlement.claimAmount, locale)
                            ),
                          })
                        : null
                    }
                  />
                ))}
              </div>
            )}
          </ScrollArea>
        </div>

        {/* RIGHT — Conversation */}
        <div className="flex-1 flex flex-col min-w-0 min-h-0 h-full bg-muted/10">
          {!activeConflict ? (
            <div className="flex-1 flex flex-col items-center justify-center gap-3 px-6 text-center">
              <div className="h-14 w-14 rounded-full bg-muted flex items-center justify-center">
                <MessagesSquare className="h-7 w-7 text-muted-foreground" />
              </div>
              <p className="text-sm font-medium text-muted-foreground">
                Select a conflict to view details and chat
              </p>
            </div>
          ) : (
            <ConflictChatPanel
              key={activeConflict.id}
              conflict={activeConflict}
              t={t}
              tChatRole={tChatRole}
              locale={locale}
            />
          )}
        </div>
      </div>
    </div>
  );
}
