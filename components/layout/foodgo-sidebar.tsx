"use client";

import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import {
  LayoutDashboard,
  ShoppingBag,
  Bike,
  Store,
  MessageCircle,
  Activity,
  Megaphone,
  LogOut,
  Wallet,
  Users,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/tailwindUtils/utils";
import { TenantLogo } from "@/components/shared/tenant-logo";
import { Button } from "@/components/ui/button/button";
import { Badge } from "@/components/ui/badge";
import { removeAuthCookies } from "@/lib/cookie/cookie";
import { toast } from "sonner";
import { useState } from "react";
import { useOrdersList, useTopupRequests, useFoodgoMe } from "@/hooks/use-foodgo";
import { useAppSelector } from "@/redux/store";
import type { LucideIcon } from "lucide-react";

type NavItem = {
  labelKey: string;
  href: string;
  Icon: LucideIcon;
  countKey?: "unassigned" | "queries" | "topup";
  screenId?: string;
};

const NAV_ITEMS: NavItem[] = [
  { labelKey: "dashboard", href: "/admin", Icon: LayoutDashboard },
  {
    labelKey: "allOrders",
    href: "/admin/orders",
    Icon: ShoppingBag,
    countKey: "unassigned",
    screenId: "orders",
  },

  {
    labelKey: "topupRequests",
    href: "/admin/topup-requests",
    Icon: Wallet,
    countKey: "topup",
    screenId: "settlements",
  },
  { labelKey: "allRiders", href: "/admin/riders", Icon: Bike, screenId: "riders" },
  { labelKey: "allVendors", href: "/admin/vendors", Icon: Store, screenId: "vendors" },
  { labelKey: "employees", href: "/admin/employees", Icon: Users, screenId: "employees" },
  {
    labelKey: "queries",
    href: "/admin/queries",
    Icon: MessageCircle,
    countKey: "queries",
    screenId: "queries",
  },
  { labelKey: "activityLog", href: "/admin/activity", Icon: Activity, screenId: "activity" },
  {
    labelKey: "announcements",
    href: "/admin/announcements",
    Icon: Megaphone,
    screenId: "announcements",
  },
];

interface FoodgoSidebarProps {
  locale: string;
}

export function FoodgoSidebar({ locale }: FoodgoSidebarProps) {
  const t = useTranslations("admin.nav");
  const pathname = usePathname();
  const router = useRouter();
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  // Live order count for the badge on "All Orders"
  const { data: ordersData } = useOrdersList({ status: "pending_assignment", limit: 100 });
  const unassignedCount = ordersData?.count ?? 0;

  const { data: topupData } = useTopupRequests("pending");
  const topupCount = topupData?.count ?? 0;

  const actor = useFoodgoMe();
  const { user } = useAppSelector((s: any) => s.login);
  const permissions = (user as any)?.permissions || [];

  const filteredNavItems = NAV_ITEMS.filter((item) => {
    if (actor.role === "super_admin" || actor.role === "admin") return true;
    if (actor.role === "employee" && item.screenId) {
      return permissions.includes(item.screenId);
    }
    return true; // default fallback
  });

  function getBadgeCount(countKey?: NavItem["countKey"]) {
    if (countKey === "unassigned") return unassignedCount > 0 ? unassignedCount : null;
    if (countKey === "topup") return topupCount > 0 ? topupCount : null;
    return null;
  }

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

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-1">
        {filteredNavItems.map(({ labelKey, href, Icon, countKey }) => {
          const fullHref = `/${locale}${href}`;
          // Match exact for dashboard, prefix for others
          const isActive =
            href === "/admin" ? pathname === fullHref : pathname.startsWith(fullHref);
          const badgeCount = getBadgeCount(countKey);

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
              {badgeCount !== null && (
                <Badge
                  className={cn(
                    "text-[10px] px-1.5 py-0 h-5 min-w-5 font-semibold rounded-full",
                    isActive
                      ? "bg-white/20 text-white"
                      : "bg-sidebar-primary text-sidebar-primary-foreground"
                  )}
                >
                  {String(badgeCount).padStart(2, "0")}
                </Badge>
              )}
            </Link>
          );
        })}
      </nav>

      {/* Admin profile footer */}
      <div className="px-3 py-4 border-t border-sidebar-border shrink-0">
        <div className="flex items-center gap-3 px-3 py-2 mb-2">
          <div className="w-8 h-8 rounded-full bg-sidebar-accent flex items-center justify-center text-sidebar-foreground text-xs font-semibold shrink-0">
            AA
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-sidebar-foreground truncate">Alex Adamlexord</p>
            <p className="text-xs text-sidebar-foreground/50 truncate">Admin</p>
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
