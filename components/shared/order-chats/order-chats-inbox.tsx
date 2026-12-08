"use client";

// Order Chats — the inbox for order threads, WhatsApp-style. One component for
// both portals:
//   admin  — every order thread; can close / reopen; order links → /admin/orders
//   vendor — only the vendor's own threads (the backend scopes /chat/conversations
//            and /chat/order-search to the caller); read + reply, no close/reopen
//
// Not a directory of orders: with thousands in flight, one row per order (or per
// vendor) is unusable. Only threads someone has written in appear, newest message
// on top — a thread jumps up whenever anyone (rider, vendor or admin) writes.
//   Chats   — open threads
//   Closed  — auto-closed after the order finished + 2 h quiet, or closed by hand
// Starting a chat:
//   admin  — "New chat" searches any order (NewOrderChatDialog).
//   vendor — "New chat" is a picker of its own orders by status tab
//            (VendorNewChatDialog), or the Chat button on the Orders list, which
//            links here with ?order=<orderId>. A vendor thinks in orders, not
//            Trip IDs, so neither needs one typed.
// Either portal honours ?order=<orderId>: the thread is fetched-or-created and
// opened, even if nobody has written in it yet.

import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { useTranslations } from "next-intl";
import { MessagesSquare } from "lucide-react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/tailwindUtils/utils";
import { useDebounce } from "@/hooks/use-debounce";
import { useCurrentLocale } from "@/hooks/use-current-locale";
import { useChatUnreadByConversation } from "@/hooks/use-chat-unread";
import {
  ChatFilterBar,
  EMPTY_CHAT_FILTER,
  hasActiveChatFilter,
  type ChatFilterValue,
} from "@/components/shared/chat-filter-bar";
import {
  ORDER_CHAT_QUEUES,
  useOrderChatConversation,
  useOrderChatQueue,
  useOrderChatsLive,
  useStartOrderChat,
  type OrderChatConversation,
  type OrderChatQueue,
} from "@/hooks/use-order-chats";
import { OrderChatRow } from "./order-chat-row";
import { OrderChatThread } from "./order-chat-thread";
import { OrderContextCard } from "./order-context-card";
import { NewOrderChatDialog } from "./new-order-chat-dialog";
import { VendorNewChatDialog } from "./vendor-new-chat-dialog";
import type { OrderChatsPortal } from "./portal";
import { LoadMore } from "@/components/shared/load-more";
import { flattenPages } from "@/lib/query/paged";
import { serverErrorMessage } from "@/lib/axios/server-error";

interface OrderChatsInboxProps {
  portal: OrderChatsPortal;
}

export function OrderChatsInbox({ portal }: OrderChatsInboxProps) {
  const t = useTranslations("admin.orderChats");
  const locale = useCurrentLocale();

  const [queue, setQueue] = useState<OrderChatQueue>("open");
  const [filter, setFilter] = useState<ChatFilterValue>(EMPTY_CHAT_FILTER);
  const debouncedFilter = useDebounce(filter, 300);
  // The selected thread is held as an OBJECT, not an id looked up in the current
  // tab: closing moves a thread to the other tab, and a lookup would slam the
  // panel shut. A freshly started (empty) thread is in no tab at all until
  // someone writes.
  const [selected, setSelected] = useState<OrderChatConversation | null>(null);

  // ?order=<orderId> deep link (vendor Orders list → Chat). The ref keeps React
  // strict mode's double effect from creating/opening it twice.
  const orderParam = useSearchParams().get("order");
  const startChat = useStartOrderChat();
  const openedOrder = useRef<string | null>(null);
  useEffect(() => {
    if (!orderParam || openedOrder.current === orderParam) return;
    openedOrder.current = orderParam;
    startChat.mutate(orderParam, {
      onSuccess: (conv) => setSelected(conv),
      onError: (err) =>
        toast.error(t("dialog.startError"), { description: serverErrorMessage(err) }),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderParam]);

  useOrderChatsLive({ portal });
  const unreadByConversation = useChatUnreadByConversation();
  const { data, isLoading, isError, hasNextPage, fetchNextPage, isFetchingNextPage } =
    useOrderChatQueue(queue, debouncedFilter);
  const items = flattenPages(data?.pages, (c) => c.id);
  const total = data?.pages[0]?.count ?? 0;

  // Status (open / closed) comes from the thread's own query, which every
  // change refetches; the row object is only the first paint.
  const { data: detail } = useOrderChatConversation(selected?.id);
  const active = detail && detail.id === selected?.id ? detail : selected;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-foreground">{t("title")}</h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            {portal === "vendor" ? t("vendorSubtitle") : t("subtitle")}
          </p>
        </div>
        {portal === "admin" ? (
          <NewOrderChatDialog onChatStarted={setSelected} />
        ) : (
          <VendorNewChatDialog onChatStarted={setSelected} />
        )}
      </div>

      <div className="flex h-[calc(100vh-14rem)] min-h-[480px] bg-card rounded-[var(--radius)] border border-border overflow-hidden">
        {/* Chat list */}
        <div className="w-80 shrink-0 border-e border-border flex flex-col">
          <div
            role="tablist"
            aria-label={t("title")}
            className="flex border-b border-border shrink-0"
          >
            {ORDER_CHAT_QUEUES.map((q) => (
              <button
                key={q}
                type="button"
                role="tab"
                aria-selected={queue === q}
                onClick={() => setQueue(q)}
                className={cn(
                  "flex-1 px-2 py-2.5 text-xs font-medium border-b-2 transition-colors",
                  queue === q
                    ? "border-primary text-foreground"
                    : "border-transparent text-muted-foreground hover:text-foreground"
                )}
              >
                {t(`tabs.${q}`)}
              </button>
            ))}
          </div>

          <div className="px-4 py-3 border-b border-border shrink-0">
            <ChatFilterBar
              value={filter}
              onChange={setFilter}
              searchPlaceholder={t("searchPlaceholder")}
            />
          </div>

          <ScrollArea className="flex-1 min-h-0">
            {isLoading ? (
              <p className="text-sm text-muted-foreground text-center py-10 px-4">{t("loading")}</p>
            ) : isError ? (
              <p className="text-sm text-destructive text-center py-10 px-4">{t("error")}</p>
            ) : items.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-10 px-4">
                {hasActiveChatFilter(debouncedFilter)
                  ? t("noMatch")
                  : portal === "vendor" && queue === "open"
                    ? t("vendorEmpty")
                    : t(`empty.${queue}`)}
              </p>
            ) : (
              <div className="divide-y divide-border">
                {items.map((conv) => (
                  <OrderChatRow
                    key={conv.id}
                    conv={conv}
                    // The open thread is being read — no bubble on it, as in WhatsApp.
                    unreadCount={conv.id === active?.id ? 0 : (unreadByConversation[conv.id] ?? 0)}
                    isActive={conv.id === active?.id}
                    hideVendor={portal === "vendor"}
                    onClick={() => setSelected(conv)}
                  />
                ))}
                <LoadMore
                  shown={items.length}
                  total={total}
                  hasMore={!!hasNextPage}
                  isLoading={isFetchingNextPage}
                  onLoadMore={() => void fetchNextPage()}
                />
              </div>
            )}
          </ScrollArea>
        </div>

        {/* Thread */}
        <div className="flex-1 flex flex-col min-w-0 min-h-0">
          {!active ? (
            <div className="flex-1 flex flex-col items-center justify-center gap-3 px-6 text-center">
              <div className="h-14 w-14 rounded-full bg-muted flex items-center justify-center">
                <MessagesSquare className="h-7 w-7 text-muted-foreground" />
              </div>
              <p className="text-sm font-medium text-muted-foreground">
                {portal === "vendor" ? t("vendorSelectThread") : t("selectThread")}
              </p>
            </div>
          ) : (
            <OrderChatThread key={active.id} conv={active} locale={locale} portal={portal} />
          )}
        </div>

        {/* Order context — wide screens only; narrower ones get a "View order" link. */}
        {active?.orderId && (
          <div className="hidden xl:block w-72 shrink-0 border-s border-border">
            <ScrollArea className="h-full">
              <OrderContextCard orderId={active.orderId} locale={locale} portal={portal} />
            </ScrollArea>
          </div>
        )}
      </div>
    </div>
  );
}
