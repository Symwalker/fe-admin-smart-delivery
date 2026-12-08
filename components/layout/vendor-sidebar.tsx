"use client";

import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { ShoppingBag, Plus, LogOut, Store, ArrowDownToLine, ArrowUpToLine } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/tailwindUtils/utils";
import { TenantLogo } from "@/components/shared/tenant-logo";
import { Button } from "@/components/ui/button/button";
import { removeAuthCookies } from "@/lib/cookie/cookie";
import { toast } from "sonner";
import { useState } from "react";
import type { LucideIcon } from "lucide-react";

type NavItem = {
  labelKey: "orders" | "newOrder" | "withdrawals" | "topups";
  href: string;
  Icon: LucideIcon;
};

const NAV_ITEMS: NavItem[] = [
  { labelKey: "orders", href: "/vendor/orders", Icon: ShoppingBag },
  { labelKey: "newOrder", href: "/vendor/orders/new", Icon: Plus },
  { labelKey: "withdrawals", href: "/vendor/withdrawals", Icon: ArrowDownToLine },
  // Money IN — the inverse of withdrawals, and the recovery path when the
  // order-placement floor has paused a vendor's new orders.
  { labelKey: "topups", href: "/vendor/topups", Icon: ArrowUpToLine },
];

interface VendorSidebarProps {
  locale: string;
}

export function VendorSidebar({ locale }: VendorSidebarProps) {
  const t = useTranslations("vendor.nav");
  const tHeader = useTranslations("vendor.header");
  const pathname = usePathname();
  const router = useRouter();
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  async function handleLogout() {
    setIsLoggingOut(true);
    try {
      removeAuthCookies();
      toast.success("Logged out successfully");
      router.push(`/${locale}/login`);
    } catch {
      toast.error("Logout failed");
    } finally {
      setIsLoggingOut(false);
    }
  }

  return (
    <aside className="flex flex-col bg-sidebar h-full w-full border-e border-sidebar-border">
      {/* Logo */}
      <div className="flex items-center justify-center px-4 h-16 border-b border-sidebar-border shrink-0">
        <TenantLogo variant="dark" width={140} height={36} />
      </div>

      {/* Vendor portal badge */}
      <div className="px-3 pt-3 pb-1">
        <div className="flex items-center gap-2 px-3 py-2 rounded-[var(--radius)] bg-sidebar-accent/50">
          <Store className="h-4 w-4 text-sidebar-foreground/60 shrink-0" />
          <span className="text-xs font-semibold text-sidebar-foreground/70 uppercase tracking-wide">
            {tHeader("title")}
          </span>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-1">
        {NAV_ITEMS.map(({ labelKey, href, Icon }) => {
          const fullHref = `/${locale}${href}`;
          const isActive =
            href === "/vendor/orders/new"
              ? pathname === fullHref
              : pathname.startsWith(fullHref) && pathname !== `/${locale}/vendor/orders/new`;

          return (
            <Link
              key={href}
              href={fullHref}
              className={cn(
                "flex items-center gap-3 px-3 py-2.5 rounded-[var(--radius-pill)] text-sm font-medium transition-colors",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring",
                isActive
                  ? "bg-sidebar-primary text-sidebar-primary-foreground"
                  : "text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-foreground"
              )}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="flex-1 truncate">{t(labelKey)}</span>
            </Link>
          );
        })}
      </nav>

      {/* Vendor profile footer */}
      <div className="px-3 py-4 border-t border-sidebar-border shrink-0">
        <div className="flex items-center gap-3 px-3 py-2 mb-2">
          <div className="w-8 h-8 rounded-full bg-sidebar-accent flex items-center justify-center text-sidebar-foreground text-xs font-semibold shrink-0">
            V
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-sidebar-foreground truncate">Vendor</p>
            <p className="text-xs text-sidebar-foreground/50 truncate">{tHeader("role")}</p>
          </div>
          <Button
            variant="ghost"
            size="icon"
            onClick={handleLogout}
            disabled={isLoggingOut}
            className="h-7 w-7 text-sidebar-foreground/50 hover:text-sidebar-foreground hover:bg-sidebar-accent shrink-0"
            aria-label="Logout"
          >
            <LogOut className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </aside>
  );
}
