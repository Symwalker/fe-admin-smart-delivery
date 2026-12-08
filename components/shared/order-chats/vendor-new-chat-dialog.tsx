"use client";

// "New chat" for the VENDOR's Order Chats. A vendor thinks in orders, not Trip
// IDs, so this is a picker, not a search box: the vendor's own orders, filtered
// by status tabs (All / Pending / Assigned / …), newest first. The search box
// is optional and runs SERVER-side over every order, and "Load more" walks the
// rest — nothing stops at the first page. Tapping an order get-or-creates its
// ONE thread. Same endpoint + branch scope as the Orders page.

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
import { LoadMore } from "@/components/shared/load-more";
import { OrderStatusBadge } from "@/components/shared/order-badges";
import { useDebounce } from "@/hooks/use-debounce";
import { useVendorOrdersPaged } from "@/hooks/use-vendor";
import { useVendorBranchScope } from "@/contexts/branch-context";
import { useStartOrderChat, type OrderChatConversation } from "@/hooks/use-order-chats";
import { serverErrorMessage } from "@/lib/axios/server-error";
import { formatTenantDateTime } from "@/lib/dates/tenant-time";
import { flattenPages } from "@/lib/query/paged";
import { OrderStatusTabs, type OrderStatusTab } from "./order-status-tabs";

interface VendorNewChatDialogProps {
  onChatStarted: (conv: OrderChatConversation) => void;
}

export function VendorNewChatDialog({ onChatStarted }: VendorNewChatDialogProps) {
  const t = useTranslations("admin.orderChats.vendorDialog");
  const tDialog = useTranslations("admin.orderChats.dialog");
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<OrderStatusTab>("all");
  const [search, setSearch] = useState("");
  const debounced = useDebounce(search, 300);

  const { branchId } = useVendorBranchScope();
  // Fetched only while the dialog is open — no background polling of a closed picker.
  const { data, isLoading, isError, hasNextPage, fetchNextPage, isFetchingNextPage } =
    useVendorOrdersPaged(
      { status: tab === "all" ? undefined : tab, q: debounced, branchId },
      { enabled: open }
    );
  const orders = flattenPages(data?.pages, (o) => o.id);
  const total = data?.pages[0]?.count ?? 0;
  const startChat = useStartOrderChat();

  async function handlePick(orderId: string) {
    try {
      const conv = await startChat.mutateAsync(orderId);
      setOpen(false);
      setSearch("");
      onChatStarted(conv);
    } catch (err) {
      toast.error(tDialog("startError"), { description: serverErrorMessage(err) });
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" className="gap-2 shadow-sm font-semibold">
          <MessageSquarePlus className="h-4 w-4" />
          {tDialog("trigger")}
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
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("searchPlaceholder")}
              aria-label={t("searchPlaceholder")}
              className="ps-9"
            />
          </div>
        </div>

        <ScrollArea className="flex-1 min-h-[320px]">
          {isLoading ? (
            <div className="flex items-center justify-center py-10">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : isError ? (
            <p className="text-center py-10 text-destructive text-sm">{t("error")}</p>
          ) : orders.length === 0 ? (
            <p className="text-center py-10 text-muted-foreground text-sm">{t("empty")}</p>
          ) : (
            <div className="p-2 space-y-1">
              {orders.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => handlePick(o.id)}
                  disabled={startChat.isPending}
                  className="w-full flex items-center gap-3 px-4 py-3 rounded-[var(--radius)] hover:bg-muted/50 transition-colors text-start disabled:opacity-60"
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono text-sm font-semibold truncate" dir="ltr">
                        #{o.orderNumber}
                      </span>
                      <OrderStatusBadge order={o} />
                    </div>
                    <p className="text-xs text-muted-foreground truncate mt-0.5">
                      {o.customerName}
                      {" · "}
                      <span className="tabular-nums" dir="ltr">
                        {formatTenantDateTime(o.createdAt)}
                      </span>
                    </p>
                  </div>
                  <span className="text-xs font-medium text-primary shrink-0">
                    {tDialog("start")}
                  </span>
                </button>
              ))}
              <LoadMore
                shown={orders.length}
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
