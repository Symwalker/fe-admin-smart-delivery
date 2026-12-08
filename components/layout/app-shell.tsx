import type { ReactNode } from "react";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { FoodgoTopbar } from "@/components/layout/foodgo-topbar";
import { PortalRoleGuard } from "@/components/layout/portal-role-guard";
import { RiderAvailabilityToaster } from "@/components/layout/rider-availability-toaster";
import { VendorBranchProvider } from "@/contexts/branch-context";

import { EmployeeRouteGuard } from "@/components/layout/employee-route-guard";

interface AppShellProps {
  children: ReactNode;
  locale: string;
}

const SIDEBAR_W = 260;

/**
 * AppShell — shared chrome used by both the operator (admin) and vendor areas.
 *
 * Renders:
 *   - Fixed 260px sidebar (AppSidebar — role-aware, shows correct nav)
 *   - FoodgoTopbar (branch switcher + search + notifications header)
 *   - <main> offset by sidebar width using marginInlineStart for RTL safety
 *
 * VendorBranchProvider wraps BOTH the header and the page so the switcher in the
 * topbar and the pages it scopes read one selection (spec §B). It is inert for
 * operator sessions — no vendor request is fired and every consumer sees an
 * empty scope.
 */
export function AppShell({ children, locale }: AppShellProps) {
  return (
    <VendorBranchProvider>
      <div className="flex min-h-screen bg-background">
        {/* Evicts app-only roles (rider/customer) — the portal has no shell for them */}
        <PortalRoleGuard locale={locale} />
        {/* Live "rider went offline" toasts for operators (no-op for vendor sessions) */}
        <RiderAvailabilityToaster />
        {/* Fixed sidebar — inset-y covers full height; start-0 = logical left/right */}
        <aside className="fixed inset-y-0 start-0 z-30" style={{ width: SIDEBAR_W }}>
          <AppSidebar locale={locale} />
        </aside>

        {/* Main column — offset by sidebar width using logical margin for RTL safety */}
        <div className="flex flex-col flex-1 min-h-screen" style={{ marginInlineStart: SIDEBAR_W }}>
          <FoodgoTopbar />
          <main className="flex-1 bg-background p-6 overflow-auto">
            <EmployeeRouteGuard locale={locale}>{children}</EmployeeRouteGuard>
          </main>
        </div>
      </div>
    </VendorBranchProvider>
  );
}
