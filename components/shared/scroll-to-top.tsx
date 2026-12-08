"use client";

import { useState, useEffect } from "react";
import { usePathname } from "next/navigation";
import { ChevronUp } from "lucide-react";
import { Button } from "@/components/ui/button/button";
import { cn } from "@/lib/tailwindUtils/utils";

interface ScrollToTopProps {
  className?: string;
  showAfter?: number; // Show button after scrolling this many pixels (default: 300)
  smooth?: boolean; // Enable smooth scrolling (default: true)
}

// Routes where the FAB must be suppressed because a fixed chat composer
// sits in the bottom-right and the FAB would overlap the Send button.
// Matched as suffix so locale prefix (/en, /ur) is irrelevant.
const CHAT_ROUTE_SUFFIXES = ["/admin/queries", "/support"];

// Order detail pages embed <OrderChatPanel> which has a bottom composer.
// Suppress on any path whose segment tree contains `/orders/` followed by an id.
const ORDER_DETAIL_RE = /\/orders\/[^/]+(\/?$|\?)/;

function isChatRoute(pathname: string): boolean {
  if (CHAT_ROUTE_SUFFIXES.some((suffix) => pathname.endsWith(suffix))) return true;
  if (ORDER_DETAIL_RE.test(pathname)) return true;
  return false;
}

export default function ScrollToTop({
  className,
  showAfter = 300,
  smooth = true,
}: ScrollToTopProps) {
  const [isVisible, setIsVisible] = useState(false);
  const pathname = usePathname();

  // Hide entirely on chat surfaces — no scroll-to-top needed there and the
  // FAB sits on top of the composer's Send button (bottom-right, z-50).
  const suppressedOnRoute = isChatRoute(pathname ?? "");

  useEffect(() => {
    if (suppressedOnRoute) {
      setIsVisible(false);
      return;
    }

    const toggleVisibility = () => {
      if (window.pageYOffset > showAfter) {
        setIsVisible(true);
      } else {
        setIsVisible(false);
      }
    };

    // Sync initial state (user may already have scrolled before route transition)
    toggleVisibility();

    window.addEventListener("scroll", toggleVisibility);
    return () => window.removeEventListener("scroll", toggleVisibility);
  }, [showAfter, suppressedOnRoute]);

  // Render nothing (not just invisible) when suppressed — avoids any
  // z-index / pointer-events edge cases on chat surfaces.
  if (suppressedOnRoute) return null;

  const scrollToTop = () => {
    if (smooth) {
      window.scrollTo({
        top: 0,
        behavior: "smooth",
      });
    } else {
      window.scrollTo(0, 0);
    }
  };

  return (
    <div
      className={cn(
        "scroll-to-top fixed bottom-8 end-8 z-40 transition-all duration-300",
        isVisible ? "translate-y-0 opacity-100" : "translate-y-16 opacity-0 pointer-events-none",
        className
      )}
    >
      <Button
        onClick={scrollToTop}
        size="icon"
        className="h-12 w-12 rounded-full shadow-lg hover:shadow-xl transition-all duration-300 hover:scale-110"
        aria-label="Scroll to top"
        title="Scroll to top"
      >
        <ChevronUp className="h-6 w-6" />
      </Button>
    </div>
  );
}
