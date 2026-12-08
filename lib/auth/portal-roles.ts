/**
 * Which resolved roles may hold a web-portal session.
 *
 * The backend's /auth/login serves EVERY client (web portal + mobile app), so
 * it happily mints sessions for riders — the web portal must enforce its own
 * audience. Anything outside this list (rider, customer, bare 'user') belongs
 * to the mobile app: the login page blocks it up front and PortalRoleGuard
 * evicts pre-existing sessions. Without this gate the sidebar's binary
 * operator-vs-vendor branch dressed rider logins in the vendor shell.
 */
export const PORTAL_ROLES = [
  "admin",
  "super_admin",
  "employee",
  "supervisor",
  "vendor",
  "vendor_sub",
] as const;

export function isPortalActor(role: string | null | undefined, vendorId?: string | null): boolean {
  // A vendorId counts even with an unexpected role — sub-user variants have
  // shipped with profile-only vendor linkage before.
  return (!!role && (PORTAL_ROLES as readonly string[]).includes(role)) || !!vendorId;
}

/**
 * Screen permissions an admin can grant an employee (Employees → Screen access).
 * The `id` is what is stored in `users.permissions` and checked by the
 * backend's requireScreenAccess — "queries" is the Support screen's historic id,
 * kept so existing employees don't lose it.
 */
export const EMPLOYEE_SCREEN_OPTIONS = [
  { id: "orders", label: "Orders" },
  { id: "settlements", label: "Settlements" },
  { id: "wallet_requests", label: "Top-ups & Withdrawals" },
  { id: "riders", label: "Riders" },
  { id: "vendors", label: "Vendors" },
  { id: "queries", label: "Support" },
  { id: "disputes", label: "Disputes" },
  { id: "delivery_areas", label: "Delivery Areas" },
  { id: "activity", label: "Activity Log" },
  { id: "announcements", label: "Announcements" },
] as const;

/**
 * Admin routes → the screen permission an employee needs to open them. Every
 * /admin page must be listed (or be in SUPER_ADMIN_ONLY_HREFS): an unlisted
 * route is open to every employee. More specific hrefs are matched by prefix,
 * so order only matters between overlapping prefixes.
 */
type OperatorScreen = {
  screenId: string;
  /** Prefix that this permission guards. */
  href: string;
  /** Where to send an employee whose first permission this is, when `href` has no page of its own. */
  landing?: string;
};

export const OPERATOR_SCREENS: OperatorScreen[] = [
  { screenId: "dashboard", href: "/admin" },
  { screenId: "orders", href: "/admin/orders" },
  // Order Chats and the live map are part of the orders module.
  { screenId: "orders", href: "/admin/order-chats" },
  { screenId: "orders", href: "/admin/live-map" },
  // Disputes (conflict tickets + disputed orders) — its own permission.
  { screenId: "disputes", href: "/admin/conflicts" },
  { screenId: "disputes", href: "/admin/conflicted" },
  { screenId: "riders", href: "/admin/riders" },
  { screenId: "vendors", href: "/admin/vendors" },
  // Delivery Areas (the area map) — its own permission, not part of Vendors.
  // /admin/areas has no page of its own — only /admin/areas/map — so a
  // Delivery-Areas-only employee was landed on a 404 after login.
  { screenId: "delivery_areas", href: "/admin/areas", landing: "/admin/areas/map" },
  { screenId: "employees", href: "/admin/employees" },
  { screenId: "settlements", href: "/admin/settlements" },
  // Top-up and withdrawal queues move wallet money — their own permission,
  // deliberately NOT bundled with Settlements.
  { screenId: "wallet_requests", href: "/admin/topup-requests" },
  { screenId: "wallet_requests", href: "/admin/withdrawal-requests" },
  // Support (live chat). Was "/admin/queries", a route that doesn't exist — a
  // Support-only employee was sent there on login and got a 404.
  { screenId: "queries", href: "/admin/support" },
  { screenId: "activity", href: "/admin/activity" },
  { screenId: "announcements", href: "/admin/announcements" },
];

/**
 * Super-admin property: no employee permission (not even "*") opens these.
 * The backend already limits /admin/api-keys to the admin role.
 */
export const SUPER_ADMIN_ONLY_HREFS = ["/admin/api-keys"];

/**
 * May this operator use a screen? Admin-tier roles always may; an employee only
 * with the permission (or the "*" wildcard). One owner for the check so the
 * sidebar, the navbar pills and the queries they fire can't disagree.
 */
export function hasScreenAccess(
  role: string | null | undefined,
  permissions: readonly string[],
  screenId: string
): boolean {
  if (role !== "employee") return true;
  return permissions.includes("*") || permissions.includes(screenId);
}

export function getDefaultEmployeeRoute(permissions: string[], locale: string): string {
  if (permissions.includes("*")) return `/${locale}/admin`;

  for (const screen of OPERATOR_SCREENS) {
    if (permissions.includes(screen.screenId)) {
      return `/${locale}${screen.landing ?? screen.href}`;
    }
  }

  // Fallback if no permissions match (very unlikely, but safe default)
  return `/${locale}/support`;
}
