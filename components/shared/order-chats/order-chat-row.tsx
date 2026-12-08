"use client";

// One row of the WhatsApp-style Order Chats list: Trip ID + time on the first
// line, the parties, then the last message with an unread bubble.

import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/tailwindUtils/utils";
import type { OrderChatConversation } from "@/hooks/use-order-chats";
import { useChatTime } from "./use-chat-time";

interface OrderChatRowProps {
  conv: OrderChatConversation;
  /** This admin's unread messages in the thread (from /chat/unread-count). */
  unreadCount: number;
  isActive: boolean;
  onClick: () => void;
  /** Vendor portal: every row is the vendor's own order — show only the rider. */
  hideVendor?: boolean;
}

export function OrderChatRow({
  conv,
  unreadCount,
  isActive,
  onClick,
  hideVendor = false,
}: OrderChatRowProps) {
  const tRole = useTranslations("admin.chat.role");
  const chatTime = useChatTime();

  const parties = [hideVendor ? null : conv.vendorName, conv.riderName]
    .filter((s) => s?.trim())
    .join(" · ");
  const sender = conv.lastSenderRole;
  const hasUnread = unreadCount > 0;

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
        "relative w-full px-4 py-3 text-start transition-colors cursor-pointer",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        isActive ? "bg-primary/8" : "hover:bg-muted/40"
      )}
    >
      {isActive && <div className="absolute start-0 top-0 bottom-0 w-0.5 bg-primary" />}

      <div className="flex items-center justify-between gap-2 min-w-0">
        <span className="font-mono text-sm font-semibold text-foreground truncate" dir="ltr">
          #{conv.orderNumber ?? conv.id.slice(0, 8)}
        </span>
        <span
          className={cn(
            "text-[10px] shrink-0 tabular-nums",
            hasUnread ? "text-primary font-semibold" : "text-muted-foreground"
          )}
          dir="ltr"
        >
          {chatTime(conv.lastMessageAt)}
        </span>
      </div>

      {parties && <p className="text-xs text-foreground/80 truncate mt-0.5">{parties}</p>}

      <div className="flex items-center gap-2 mt-0.5 min-w-0">
        <p
          className={cn(
            "flex-1 min-w-0 text-xs truncate",
            hasUnread ? "text-foreground font-medium" : "text-muted-foreground"
          )}
        >
          {sender && tRole.has(sender) && <span className="font-medium">{tRole(sender)}: </span>}
          {conv.lastMessageText ?? "—"}
        </p>
        {hasUnread && (
          <Badge className="h-5 min-w-5 px-1.5 rounded-full bg-primary text-primary-foreground text-[10px] tabular-nums shrink-0">
            {unreadCount > 99 ? "99+" : unreadCount}
          </Badge>
        )}
      </div>

      {conv.zoneName?.trim() && (
        <div className="mt-1">
          <Badge className="text-[10px] border font-normal bg-muted text-muted-foreground border-border">
            {conv.zoneName}
          </Badge>
        </div>
      )}
    </div>
  );
}
