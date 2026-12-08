"use client";

// Footer for a paged ("Load more") list: "Showing 30 of 412" + a button. It also
// loads the next page on its own when scrolled into view, so reaching the end of
// the list is enough — the button stays as the explicit fallback (and for
// keyboard / screen-reader users). Once everything is loaded it only shows the
// final count.

import { useEffect, useRef } from "react";
import { useTranslations } from "next-intl";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button/button";

interface LoadMoreProps {
  shown: number;
  total: number;
  hasMore: boolean;
  isLoading: boolean;
  onLoadMore: () => void;
}

export function LoadMore({ shown, total, hasMore, isLoading, onLoadMore }: LoadMoreProps) {
  const t = useTranslations("shared.loadMore");
  const sentinel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = sentinel.current;
    if (!el || !hasMore || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting) && !isLoading) onLoadMore();
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMore, isLoading, onLoadMore]);

  if (!hasMore) {
    // Everything is loaded — a quiet "Showing 42 of 42" confirms the end.
    return shown === 0 ? null : (
      <p className="py-3 text-center text-[11px] text-muted-foreground tabular-nums">
        {t("progress", { shown, total: Math.max(total, shown) })}
      </p>
    );
  }

  return (
    <div ref={sentinel} className="flex flex-col items-center gap-1.5 py-3">
      <p className="text-[11px] text-muted-foreground tabular-nums">
        {t("progress", { shown, total })}
      </p>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={onLoadMore}
        disabled={isLoading}
        className="h-8 gap-1.5 text-xs"
      >
        {isLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
        {isLoading ? t("loading") : t("button")}
      </Button>
    </div>
  );
}
