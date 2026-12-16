"use client";

// Vendor announcements feed — notices the admin broadcast to "all", "vendors" or
// this vendor by name (admin/announcements). Reads GET /api/v1/announcement/feed;
// "Mark as read" posts /:id/read, which also clears the sidebar badge.

import { useTranslations } from "next-intl";
import { AlertCircle, Megaphone } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ZoomableImage } from "@/components/shared/image-lightbox";
import { cn } from "@/lib/tailwindUtils/utils";
import { formatTenantDateTime } from "@/lib/dates/tenant-time";
import {
  useAnnouncementFeed,
  useMarkAnnouncementRead,
  type AnnouncementFeedItem,
} from "@/hooks/use-announcements";

// Same colour meaning as the mobile app's chips: promo orange, news blue, system grey.
const CATEGORY_CLASS: Record<string, string> = {
  promo: "bg-warning/10 text-warning border-warning/20",
  news: "bg-info/10 text-info border-info/20",
  system: "bg-muted text-muted-foreground border-border",
};

function AnnouncementCard({ item }: { item: AnnouncementFeedItem }) {
  const t = useTranslations("vendor.announcements");
  const markRead = useMarkAnnouncementRead();
  const unread = !item.read;

  return (
    <li
      className={cn(
        "rounded-[var(--radius)] border bg-card p-4 space-y-2",
        unread ? "border-primary/40" : "border-border"
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        <Badge className={cn("text-[10px] border font-normal", CATEGORY_CLASS[item.category])}>
          {t(`category.${item.category}`)}
        </Badge>
        {unread && (
          <Badge className="text-[10px] bg-primary text-primary-foreground">{t("new")}</Badge>
        )}
        <span className="ms-auto text-xs text-muted-foreground tabular-nums" dir="ltr">
          {formatTenantDateTime(item.createdAt)}
        </span>
      </div>

      <h2 className="text-sm font-semibold text-foreground">{item.title}</h2>
      <p className="text-sm text-muted-foreground whitespace-pre-line">{item.body}</p>

      {item.imageUrl && (
        <div className="w-40">
          <ZoomableImage src={item.imageUrl} alt={item.title} className="rounded-md" />
        </div>
      )}

      {unread && (
        <Button
          variant="outline"
          size="sm"
          onClick={() => markRead.mutate(item.id)}
          disabled={markRead.isPending}
        >
          {t("markRead")}
        </Button>
      )}
    </li>
  );
}

export default function VendorAnnouncementsPage() {
  const t = useTranslations("vendor.announcements");
  const { data, isLoading, isError } = useAnnouncementFeed();
  const items = data?.items ?? [];

  return (
    <div className="space-y-5 max-w-3xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-foreground flex items-center gap-2">
            <Megaphone className="h-5 w-5 text-muted-foreground" />
            {t("title")}
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">{t("description")}</p>
        </div>
        {(data?.unread ?? 0) > 0 && (
          <Badge variant="secondary" className="text-xs">
            {t("unreadCount", { count: data?.unread ?? 0 })}
          </Badge>
        )}
      </div>

      {isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : isError ? (
        <div className="flex items-center gap-2 text-sm text-destructive">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {t("error")}
        </div>
      ) : items.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("empty")}</p>
      ) : (
        <ul className="space-y-3">
          {items.map((item) => (
            <AnnouncementCard key={item.id} item={item} />
          ))}
        </ul>
      )}
    </div>
  );
}
