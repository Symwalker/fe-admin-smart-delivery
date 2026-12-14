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
  AlertTriangle,
  Wallet,
  Plus,
  LifeBuoy,
  MapPin,
  Receipt,
  ShieldAlert,
  ArrowDownToLine,
  ArrowUpToLine,
  UserCheck,
  Users,
  BarChart3,
  History,
  Coins,
  Key,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/tailwindUtils/utils";
import { TenantLogo } from "@/components/shared/tenant-logo";
import { Button } from "@/components/ui/button/button";
import { Badge } from "@/components/ui/badge";
import { removeAuthCookies } from "@/lib/cookie/cookie";
import { useAppDispatch, useAppSelector } from "@/redux/store";
import { resetLoginState } from "@/redux/slices/login-slice";
import { toast } from "sonner";
import { useState } from "react";
import { useOrdersList, useTopupRequests, useWithdrawalRequests } from "@/hooks/use-foodgo";
import { useConflictsList, useConflictsLive, OPEN_CONFLICT_STATUSES } from "@/hooks/use-conflicts";
import { useChatUnread } from "@/hooks/use-chat-unread";
import { useOrderChatsLive, useOrderQueueCounts } from "@/hooks/use-order-chats";
import { useCurrentActor } from "@/hooks/use-current-actor";
import { useAnnouncementFeed } from "@/hooks/use-announcements";
import { hasScreenAccess } from "@/lib/auth/portal-roles";
import type { LucideIcon } from "lucide-react";

// ─── Nav item shape ────────────────────────────────────────────────────────────

type BadgeKey =
  | "unassigned"
  | "topup"
  | "withdrawal"
  | "chatUnread"
  | "conflictsOpen"
  | "orderChatsUnread"
  | "announcementsUnread";

type NavItem = {
  labelKey: string;
  href: string;
  Icon: LucideIcon;
  countKey?: BadgeKey;
  /** If provided, this exact path is used for active-check (no prefix match). */
  exact?: boolean;
  /** Vendor nav only: hidden from sub-users (role `vendor_sub`). */
  ownerOnly?: boolean;
  /** Operator nav only: visible only to employees with this screenId, or super_admins. */
  screenId?: string;
  /** Operator nav only: never shown to employees, whatever their permissions. */
  superAdminOnly?: boolean;
};

// ─── Operator nav ──────────────────────────────────────────────────────────────

const OPERATOR_NAV: NavItem[] = [
  {
    labelKey: "dashboard",
    href: "/admin",
    Icon: LayoutDashboard,
    exact: true,
    screenId: "dashboard",
  },
  {
    labelKey: "allOrders",
    href: "/admin/orders",
    Icon: ShoppingBag,
    countKey: "unassigned",
    screenId: "orders",
  },
  { labelKey: "allRiders", href: "/admin/riders", Icon: Bike, screenId: "riders" },
  { labelKey: "onboarding", href: "/admin/riders/onboarding", Icon: UserCheck, screenId: "riders" },
  { labelKey: "allVendors", href: "/admin/vendors", Icon: Store, screenId: "vendors" },
  { labelKey: "employees", href: "/admin/employees", Icon: Users, screenId: "employees" },
  {
    labelKey: "conflicts",
    href: "/admin/conflicts",
    Icon: ShieldAlert,
    countKey: "conflictsOpen",
    screenId: "disputes",
  },
  {
    labelKey: "orderChats",
    href: "/admin/order-chats",
    Icon: MessageCircle,
    countKey: "orderChatsUnread",
    screenId: "orders",
  },
  {
    labelKey: "topupRequests",
    href: "/admin/topup-requests",
    Icon: Wallet,
    countKey: "topup",
    screenId: "wallet_requests",
  },
  {
    labelKey: "withdrawalRequests",
    href: "/admin/withdrawal-requests",
    Icon: ArrowDownToLine,
    countKey: "withdrawal",
    screenId: "wallet_requests",
  },
  { labelKey: "settlements", href: "/admin/settlements", Icon: Receipt, screenId: "settlements" },
  { labelKey: "activityLog", href: "/admin/activity", Icon: Activity, screenId: "activity" },
  { labelKey: "liveMap", href: "/admin/live-map", Icon: MapPin, screenId: "orders" },
  {
    labelKey: "announcements",
    href: "/admin/announcements",
    Icon: Megaphone,
    screenId: "announcements",
  },
  {
    labelKey: "support",
    href: "/admin/support",
    Icon: LifeBuoy,
    countKey: "chatUnread",
    // "queries" is the Support permission's stored id (see EMPLOYEE_SCREEN_OPTIONS).
    screenId: "queries",
  },
  { labelKey: "deliveryAreas", href: "/admin/areas/map", Icon: MapPin, screenId: "delivery_areas" },
  // Developer Settings is a super-admin property — no employee permission grants it.
  { labelKey: "apiKeys", href: "/admin/api-keys", Icon: Key, superAdminOnly: true },
];

// ─── Vendor nav ────────────────────────────────────────────────────────────────

const VENDOR_NAV: NavItem[] = [
  // Dashboard + analytics + team are owner-only — sub-users start at Orders.
  {
    labelKey: "dashboard",
    href: "/dashboard",
    Icon: LayoutDashboard,
    exact: true,
    ownerOnly: true,
  },
  { labelKey: "orders", href: "/vendor/orders", Icon: ShoppingBag },
  { labelKey: "newOrder", href: "/vendor/orders/new", Icon: Plus, exact: true },
  {
    labelKey: "conflicts",
    href: "/vendor/conflicts",
    Icon: ShieldAlert,
    countKey: "conflictsOpen",
  },
  // Owner-only: order threads carry the vendor OWNER's user id as participant,
  // so a sub-user would get a 403 on every thread (chat.service assertAccess).
  {
    labelKey: "orderChats",
    href: "/vendor/order-chats",
    Icon: MessageCircle,
    ownerOnly: true,
  },
  { labelKey: "history", href: "/vendor/history", Icon: History },
  // Read-only view of the vendor's own area-rate card (delivery zones + fares).
  { labelKey: "deliveryAreas", href: "/vendor/delivery-areas", Icon: MapPin },
  { labelKey: "analytics", href: "/vendor/analytics", Icon: BarChart3, ownerOnly: true },
  { labelKey: "settlements", href: "/vendor/settlements", Icon: Wallet },
  // Branch wallet — NOT owner-only: a sub-user may read the wallet of a branch
  // it is assigned to (branch tier only). The vendor-tier balance and the
  // cross-branch roll-up inside the page stay owner-gated, and every withdrawal
  // endpoint is still 403 for sub-users (the WS1a security fix).
  { labelKey: "wallet", href: "/vendor/wallet", Icon: Coins },
  // Owner-only since WS1a: the backend 403s sub-users on the withdrawal
  // endpoints, so showing the link would only lead them to an error page.
  { labelKey: "withdrawals", href: "/vendor/withdrawals", Icon: ArrowDownToLine, ownerOnly: true },
  // Money IN. Owner-only for the same reason as withdrawals: the backend 403s
  // sub-users on both the create and the list (the rows carry the owner's
  // balanceAtRequest), so the link would only lead them to an error page.
  { labelKey: "topups", href: "/vendor/topups", Icon: ArrowUpToLine, ownerOnly: true },
  { labelKey: "team", href: "/vendor/team", Icon: Users, ownerOnly: true },
  // Owner-only, mirroring the vendor app's drawer (broadcasts are for the business owner).
  {
    labelKey: "announcements",
    href: "/vendor/announcements",
    Icon: Megaphone,
    ownerOnly: true,
    countKey: "announcementsUnread",
  },
  { labelKey: "support", href: "/support", Icon: LifeBuoy },
];

// ─── Component ─────────────────────────────────────────────────────────────────

interface AppSidebarProps {
  locale: string;
}

export function AppSidebar({ locale }: AppSidebarProps) {
  const tOperator = useTranslations("admin.nav");
  const tVendor = useTranslations("vendor.nav");
  const tVendorHeader = useTranslations("vendor.header");
  const pathname = usePathname();
  const router = useRouter();
  const dispatch = useAppDispatch();
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const { isOperator, isVendor, isReady, role, vendorName, isSubUser } = useCurrentActor();

  const user = useAppSelector((s) => s.login.user);
  const permissions = (user as any)?.permissions || [];

  const hasOrdersAccess = hasScreenAccess(role, permissions, "orders");
  const hasWalletRequestsAccess =
    role === "super_admin" || role === "admin" || permissions.includes("wallet_requests");

  // ── Live badge counts (operator-only — vendors would 403 on these endpoints) ──
  const { data: ordersData } = useOrdersList({
    status: "pending_assignment",
    limit: 100,
    enabled: isOperator && hasOrdersAccess,
  });
  const unassignedCount = isOperator ? (ordersData?.count ?? 0) : 0;

  // Conflict tickets (#8) — badge counts active tickets (open / pending / in_process).
  // Fetched unfiltered then counted client-side (mirrors useConflictedOrders here);
  // kept live via conflict.created / conflict.updated socket events.
  const hasConflictsAccess = isOperator ? hasScreenAccess(role, permissions, "disputes") : isVendor;
  const { data: conflictsData } = useConflictsList({ enabled: hasConflictsAccess });
  useConflictsLive({ enabled: hasConflictsAccess });
  const conflictsOpenCount = hasConflictsAccess
    ? (conflictsData?.items ?? []).filter((c) => OPEN_CONFLICT_STATUSES.includes(c.status)).length
    : 0;

  const { data: topupData } = useTopupRequests(
    "pending",
    undefined,
    isOperator && hasWalletRequestsAccess
  );
  const topupCount = isOperator ? (topupData?.count ?? 0) : 0;

  const { data: withdrawalData } = useWithdrawalRequests(
    "pending",
    undefined,
    isOperator && hasWalletRequestsAccess
  );
  const withdrawalCount = isOperator ? (withdrawalData?.count ?? 0) : 0;

  // Global chat unread total (operator-only). Mounting this here also registers
  // the app-wide `chat:notify` toast listener, since the sidebar is always
  // present in the admin shell.
  const { total: chatUnreadTotal } = useChatUnread({ enabled: isOperator });

  // Order Chats — badge = this admin's unread messages in order chats (drops on
  // reading, not on replying; same rule as the row bubbles). Live via the
  // admin-only `chat:queue` socket event + the thread's mark-read.
  const hasOrderChatsAccess = isOperator && hasOrdersAccess;
  const { data: orderQueueCounts } = useOrderQueueCounts({ enabled: hasOrderChatsAccess });
  useOrderChatsLive({ enabled: hasOrderChatsAccess });
  const orderChatsUnread = hasOrderChatsAccess ? (orderQueueCounts?.unreadMessages ?? 0) : 0;

  // Vendor owner's unread announcements — same query as the page, live via socket.
  const hasAnnouncementsAccess = isVendor && !isSubUser;
  const { data: announcementFeed } = useAnnouncementFeed({ enabled: hasAnnouncementsAccess });
  const announcementsUnread = hasAnnouncementsAccess ? (announcementFeed?.unread ?? 0) : 0;

  function getBadgeCount(countKey?: BadgeKey): number | null {
    if (countKey === "conflictsOpen") return conflictsOpenCount > 0 ? conflictsOpenCount : null;
    if (!isOperator) return null;
    if (countKey === "unassigned") return unassignedCount > 0 ? unassignedCount : null;
    if (countKey === "topup") return topupCount > 0 ? topupCount : null;
    if (countKey === "withdrawal") return withdrawalCount > 0 ? withdrawalCount : null;
    if (countKey === "chatUnread") return chatUnreadTotal > 0 ? chatUnreadTotal : null;
    if (countKey === "orderChatsUnread") return orderChatsUnread > 0 ? orderChatsUnread : null;
    if (countKey === "announcementsUnread")
      return announcementsUnread > 0 ? announcementsUnread : null;
    return null;
  }

  async function handleLogout() {
    setIsLoggingOut(true);
    try {
      removeAuthCookies();
      dispatch(resetLoginState());
      toast.success("Logged out successfully");
      router.push(`/${locale}/login`);
    } catch {
      toast.error("Logout failed");
    } finally {
      setIsLoggingOut(false);
    }
  }

  // Vendor sub-users (role `vendor_sub`) only see operational links — Dashboard,
  // Analytics and Team are owner-only and filtered out here.
  const navItems = isOperator
    ? OPERATOR_NAV.filter((item) => {
        if (role === "super_admin" || role === "admin") return true;
        if (item.superAdminOnly) return false;
        if (role === "employee" && item.screenId) {
          return permissions.includes(item.screenId);
        }
        return true; // default fallback (non-employee operator roles)
      })
    : VENDOR_NAV.filter((item) => !(isSubUser && item.ownerOnly));

  // Helper: dispatch to the correct translator namespace
  function getLabel(labelKey: string): string {
    if (isOperator) {
      return tOperator(labelKey as Parameters<typeof tOperator>[0]);
    }
    return tVendor(labelKey as Parameters<typeof tVendor>[0]);
  }

  // Derive display name for the profile footer
  const displayName = vendorName ?? user?.name ?? (isOperator ? "Admin" : "Vendor");
  const displayRole = isOperator ? (role ?? "admin") : "vendor";

  // While role is resolving (cold load / fetchMe in-flight), show a minimal
  // skeleton instead of rendering with wrong nav or bouncing to /login.
  // App-only roles (rider/customer) keep the skeleton too: the binary
  // operator-vs-vendor branch below would dress them as a vendor for the
  // moment before PortalRoleGuard evicts the session.
  if (!isReady || (!isOperator && !isVendor)) {
    return (
      <aside className="flex flex-col bg-sidebar h-full w-full border-e border-sidebar-border">
        <div className="flex items-center justify-center px-4 h-16 border-b border-sidebar-border shrink-0">
          <TenantLogo variant="dark" width={140} height={36} />
        </div>
        <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-2">
          {[1, 2, 3, 4, 5].map((i) => (
            <div
              key={i}
              className="h-9 rounded-[var(--radius-pill)] bg-sidebar-accent/40 animate-pulse"
            />
          ))}
        </nav>
      </aside>
    );
  }

  return (
    <aside className="flex flex-col bg-sidebar h-full w-full border-e border-sidebar-border">
      {/* Logo */}
      <div className="flex items-center justify-center px-4 h-16 border-b border-sidebar-border shrink-0">
        <TenantLogo variant="dark" width={140} height={36} />
      </div>

      {/* Role badge for vendor portal */}
      {isVendor && !isOperator && (
        <div className="px-3 pt-3 pb-1">
          <div className="flex items-center gap-2 px-3 py-2 rounded-[var(--radius)] bg-sidebar-accent/50">
            <Store className="h-4 w-4 text-sidebar-foreground/60 shrink-0" />
            <span className="text-xs font-semibold text-sidebar-foreground/70 uppercase tracking-wide">
              {tVendorHeader("title")}
            </span>
          </div>
        </div>
      )}

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-1">
        {navItems.map(({ labelKey, href, Icon, countKey, exact }) => {
          const fullHref = `/${locale}${href}`;
          // Prefix match, but yield to a more-specific sibling so a parent route
          // (e.g. /admin/riders) doesn't also light up on a nested route that has
          // its own nav entry (e.g. /admin/riders/onboarding).
          const prefixMatches = pathname.startsWith(fullHref);
          const hasMoreSpecific = navItems.some(
            (other) =>
              other.href !== href &&
              `/${locale}${other.href}`.startsWith(fullHref) &&
              pathname.startsWith(`/${locale}${other.href}`)
          );
          const isActive = exact ? pathname === fullHref : prefixMatches && !hasMoreSpecific;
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
              <span className="flex-1 truncate">{getLabel(labelKey)}</span>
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

      {/* Logout footer */}
      <div className="px-3 py-4 border-t border-sidebar-border shrink-0">
        <Button
          variant="ghost"
          onClick={handleLogout}
          disabled={isLoggingOut}
          className="group w-full flex items-center justify-center gap-2.5 px-3.5 py-2.5 rounded-[var(--radius-pill)] text-sm font-semibold bg-sidebar-accent text-sidebar-foreground hover:bg-red-600 hover:text-white border border-sidebar-border transition-colors shadow-sm"
        >
          <LogOut className="h-4 w-4 shrink-0 text-red-400 group-hover:text-white rotate-180" />
          <span>{isLoggingOut ? "Logging out..." : "Logout"}</span>
        </Button>
      </div>
    </aside>
  );
}
