"use client";

// app/[locale]/admin/conflicts/[id]/page.tsx
// Conflict ticket detail (Feature #8): meta header + ConflictStatusControl +
// the embedded conflict chat thread (a conversation of type:'conflict' whose id
// is the conflict's conversationId — reuses the SAME useChatSocket the Queries
// page uses, so there is exactly one socket and one message pipeline).

import { use, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { ArrowLeft, Send, ShieldAlert, Wifi, WifiOff } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Breadcrumbs } from "@/components/shared/breadcrumbs";
import { cn } from "@/lib/tailwindUtils/utils";
import {
  ConflictStatusControl,
  conflictStatusBadgeClass,
} from "@/components/shared/conflict-status-control";
import { ChatMessageBubble } from "@/components/shared/chat-message-bubble";
import { ChatAttachButton } from "@/components/shared/chat-attach-button";
import { conversationTitle } from "@/lib/chat/chat-display";
import { useConflictById, useConflictsLive } from "@/hooks/use-conflicts";
import { useMessages, useMarkRead, type MessageType } from "@/hooks/use-chat";
import { useChatSocket } from "@/hooks/use-chat-socket";
import { useCurrentUser } from "@/hooks/use-current-user";
import { setActiveChatConversation } from "@/hooks/use-chat-unread";
import { useCurrentLocale } from "@/hooks/use-current-locale";
import { formatTenantDateTime } from "@/lib/dates/tenant-time";
import { CodSettlementPanel } from "../components/cod-settlement-panel";

// ─── Embedded conflict chat ──────────────────────────────────────────────────────
// Mirrors the Queries-page ConversationPanel but is fed a conversationId directly
// (the conflict's conversationId) instead of get-or-create-by-order.

function ConflictChat({ conversationId, title }: { conversationId: string; title?: string }) {
  const t = useTranslations("admin.chat");
  const [replyText, setReplyText] = useState("");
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

  // Suppress the global chat:notify toast while the admin is reading this thread.
  useEffect(() => {
    setActiveChatConversation(conversationId);
    return () => setActiveChatConversation(null);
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

  return (
    <div className="flex flex-col h-[560px] rounded-[var(--radius)] border border-border bg-card overflow-hidden">
      {/* Header */}
      <div className="flex items-center gap-3 px-4 py-3 border-b border-border shrink-0">
        <div className="flex-1 min-w-0">
          {/* WS2b — participants in the new "[Brand] - [Owner] · Rider - [Name]"
              format when the conflict carries them; generic label otherwise. */}
          <p className="text-sm font-semibold text-foreground truncate">
            {title ?? t("conflictThread")}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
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
        <div className="px-4 py-3">
          {isLoading ? (
            <p className="text-xs text-muted-foreground text-center py-8">{t("loadingMessages")}</p>
          ) : messages.length === 0 ? (
            <p className="text-xs text-muted-foreground text-center py-8">{t("noMessages")}</p>
          ) : (
            <div className="space-y-3">
              {messages.map((msg) => (
                <ChatMessageBubble
                  key={msg.id}
                  message={msg}
                  // WS2c — compare against the signed-in admin instead of the
                  // hardcoded false that rendered every reply as incoming.
                  isOwn={isOwn(msg.senderId)}
                  youLabel={t("you")}
                />
              ))}
              <div ref={bottomRef} />
            </div>
          )}
        </div>
      </ScrollArea>

      {/* Composer */}
      <div className="border-t border-border px-3 py-3 shrink-0">
        <div className="flex items-center gap-2 rounded-[var(--radius-pill)] border border-border bg-background px-3 py-1.5">
          <ChatAttachButton onSend={handleMediaSend} t={t} disabled={isSending} />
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
        </div>
      </div>
    </div>
  );
}

// ─── Page ──────────────────────────────────────────────────────────────────────

export default function ConflictDetailPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { id } = use(params);
  const t = useTranslations("admin.conflicts");
  const tCommon = useTranslations("admin.common");
  // Role words for the shared thread-title composer (WS2b).
  const tChatRole = useTranslations("admin.chat");
  const locale = useCurrentLocale();
  const router = useRouter();

  useConflictsLive();

  const { data: conflict, isLoading, isError } = useConflictById(id);

  const categoryLabel = (category: string) =>
    t.has(`category.${category}`) ? t(`category.${category}`) : category.replace(/_/g, " ");
  const roleLabel = (role: string) =>
    t.has(`raisedByRole.${role}`) ? t(`raisedByRole.${role}`) : role;
  const statusLabel = (status: string) =>
    t.has(`status.${status}`) ? t(`status.${status}`) : status.replace(/_/g, " ");

  const breadcrumbItems = [
    { title: t("breadcrumb.dashboard"), link: `/${locale}/admin` },
    { title: t("breadcrumb.list"), link: `/${locale}/admin/conflicts` },
    { title: t("breadcrumb.detail"), link: `/${locale}/admin/conflicts/${id}` },
  ];

  return (
    <div className="space-y-5">
      {/* Breadcrumb + back */}
      <div className="flex items-center gap-3">
        <Button
          variant="ghost"
          size="icon"
          onClick={() => router.back()}
          className="h-8 w-8 shrink-0"
          aria-label={tCommon("back")}
        >
          <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
        </Button>
        <Breadcrumbs items={breadcrumbItems} />
      </div>

      {isLoading && (
        <div className="flex items-center justify-center py-20 text-muted-foreground">
          {tCommon("loading")}
        </div>
      )}

      {isError && (
        <div className="flex items-center justify-center py-20 text-destructive">
          {tCommon("error")}
        </div>
      )}

      {conflict && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {/* Left: meta + status control */}
          <div className="space-y-4 lg:col-span-1">
            {/* Meta header */}
            <Card className="gap-0 py-0">
              <CardHeader className="px-5 py-4 border-b border-border">
                <CardTitle className="text-sm font-semibold flex items-center gap-2">
                  <ShieldAlert className="h-4 w-4 text-[#CF2121]" />
                  {t("detail.title")}
                  <Badge
                    className={cn(
                      "ms-auto text-[10px] px-2 py-0.5 rounded-full border font-medium",
                      conflictStatusBadgeClass(conflict.status)
                    )}
                  >
                    {statusLabel(conflict.status)}
                  </Badge>
                </CardTitle>
              </CardHeader>
              <CardContent className="p-5 space-y-3 text-sm">
                {/* Trip ID (the city-prefixed order number) — links to the order.
                    A COD settlement claim has no order (orderId NULL); its
                    orders are listed in the claim panel instead. */}
                {conflict.orderId && (
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs text-muted-foreground">{t("detail.tripId")}</span>
                    <Link
                      href={`/${locale}/admin/orders/${conflict.orderId}`}
                      className="font-mono text-xs font-semibold text-primary underline underline-offset-2"
                      dir="ltr"
                    >
                      #{conflict.orderNumber}
                    </Link>
                  </div>
                )}

                {/* VB#5 — Trip ID alone left the admin with nobody to call. Each row
                    is omitted when the backend hasn't joined that name yet. */}
                {conflict.vendorName && (
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs text-muted-foreground">{t("detail.vendor")}</span>
                    <span className="text-xs font-medium text-foreground text-end">
                      {conflict.vendorName}
                    </span>
                  </div>
                )}

                {conflict.riderName && (
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs text-muted-foreground">{t("detail.rider")}</span>
                    <span className="text-xs font-medium text-foreground text-end">
                      {conflict.riderName}
                    </span>
                  </div>
                )}

                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs text-muted-foreground">{t("detail.raisedBy")}</span>
                  <span className="text-xs font-medium text-foreground capitalize">
                    {roleLabel(conflict.raisedByRole)}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs text-muted-foreground">{t("detail.category")}</span>
                  <span className="text-xs font-medium text-foreground">
                    {categoryLabel(conflict.category)}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs text-muted-foreground">{t("detail.createdAt")}</span>
                  <span className="text-xs text-muted-foreground tabular-nums" dir="ltr">
                    {formatTenantDateTime(conflict.createdAt)}
                  </span>
                </div>

                {/* Description */}
                <div className="space-y-1 pt-1">
                  <span className="text-xs text-muted-foreground">{t("detail.description")}</span>
                  <p className="text-sm text-foreground bg-muted/20 rounded-[var(--radius)] border border-border p-3">
                    {conflict.description}
                  </p>
                </div>
              </CardContent>
            </Card>

            {/* COD settlement claim: preview + approve/reject (renders nothing otherwise) */}
            <CodSettlementPanel conflict={conflict} />

            {/* Status workflow */}
            <ConflictStatusControl conflict={conflict} />
          </div>

          {/* Right: embedded conflict chat thread */}
          <div className="lg:col-span-2">
            <ConflictChat
              conversationId={conflict.conversationId}
              title={conversationTitle(
                {
                  id: conflict.conversationId,
                  vendorName: conflict.vendorName,
                  riderName: conflict.riderName,
                  orderNumber: conflict.orderNumber,
                },
                (r) => (tChatRole.has(`role.${r}`) ? tChatRole(`role.${r}`) : r)
              )}
            />
          </div>
        </div>
      )}
    </div>
  );
}
