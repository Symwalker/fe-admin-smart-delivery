"use client";

// "New chat" for the admin's Order Chats: every order, by status tab (All /
// Pending / …), newest first. The optional search (Trip ID / vendor / rider)
// runs server-side over ALL orders and "Load more" walks the rest, so nothing
// stops at the first page. Picking an order get-or-creates its ONE thread. Admin only — vendors start a chat from
// the order itself (Chat on the Orders list → ?order=<id>).

import { useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Loader2, MessageSquarePlus, Search } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Badge } from "@/components/ui/badge";
import { useDebounce } from "@/hooks/use-debounce";
import { useRawStatusLabel } from "@/components/shared/order-badges";
import { LoadMore } from "@/components/shared/load-more";
import { flattenPages } from "@/lib/query/paged";
import { OrderStatusTabs, type OrderStatusTab } from "./order-status-tabs";
import { serverErrorMessage } from "@/lib/axios/server-error";
import {
  useOrderChatSearch,
  useStartOrderChat,
  type OrderChatConversation,
} from "@/hooks/use-order-chats";

interface NewOrderChatDialogProps {
  onChatStarted: (conv: OrderChatConversation) => void;
}

export function NewOrderChatDialog({ onChatStarted }: NewOrderChatDialogProps) {
  const t = useTranslations("admin.orderChats.dialog");
  const statusLabel = useRawStatusLabel();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<OrderStatusTab>("all");
  const [search, setSearch] = useState("");
  const debounced = useDebounce(search, 300);

  // Every order, searched server-side and paged — "Load more" walks the rest.
  const { data, isLoading, isError, hasNextPage, fetchNextPage, isFetchingNextPage } =
    useOrderChatSearch(
      { q: debounced, status: tab === "all" ? undefined : tab },
      { enabled: open }
    );
  const results = flattenPages(data?.pages, (o) => o.orderId);
  const total = data?.pages[0]?.count ?? 0;
  const startChat = useStartOrderChat();

  async function handlePick(orderId: string) {
    try {
      const conv = await startChat.mutateAsync(orderId);
      setOpen(false);
      setSearch("");
      onChatStarted(conv);
    } catch (err) {
      toast.error(t("startError"), { description: serverErrorMessage(err) });
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" className="gap-2 shadow-sm font-semibold">
          <MessageSquarePlus className="h-4 w-4" />
          {t("trigger")}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-xl max-h-[85vh] flex flex-col p-0 gap-0">
        <DialogHeader className="px-6 py-4 border-b border-border shrink-0">
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{t("description")}</DialogDescription>
        </DialogHeader>

        <OrderStatusTabs value={tab} onChange={setTab} />

        <div className="px-6 py-3 border-b border-border shrink-0">
          <div className="relative">
            <Search className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
            <Input
              autoFocus
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("searchPlaceholder")}
              aria-label={t("searchLabel")}
              className="ps-9"
            />
          </div>
        </div>

        <ScrollArea className="flex-1 min-h-[300px]">
          {isLoading ? (
            <div className="flex items-center justify-center py-10">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : isError ? (
            <p className="text-center py-10 text-destructive text-sm">{t("error")}</p>
          ) : results.length === 0 ? (
            <p className="text-center py-10 text-muted-foreground text-sm">{t("noResults")}</p>
          ) : (
            <div className="p-2 space-y-1">
              {results.map((o) => (
                <button
                  key={o.orderId}
                  type="button"
                  onClick={() => handlePick(o.orderId)}
                  disabled={startChat.isPending}
                  className="w-full flex items-center gap-3 px-4 py-3 rounded-[var(--radius)] hover:bg-muted/50 transition-colors text-start disabled:opacity-60"
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono text-sm font-semibold truncate" dir="ltr">
                        #{o.orderNumber}
                      </span>
                      <Badge className="text-[10px] border font-normal bg-muted text-muted-foreground border-border shrink-0">
                        {statusLabel(o.status)}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground truncate mt-0.5">
                      {[o.vendorName, o.riderName ?? t("noRider")].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                  <span className="text-xs font-medium text-primary shrink-0">
                    {o.conversationId && o.lastMessageAt ? t("openExisting") : t("start")}
                  </span>
                </button>
              ))}
              <LoadMore
                shown={results.length}
                total={total}
                hasMore={!!hasNextPage}
                isLoading={isFetchingNextPage}
                onLoadMore={() => void fetchNextPage()}
              />
            </div>
          )}
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}
