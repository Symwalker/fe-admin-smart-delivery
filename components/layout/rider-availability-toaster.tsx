"use client";

// components/layout/rider-availability-toaster.tsx
//
// Renders nothing. Mounted once in AppShell so the "rider went offline" toast
// reaches an operator on EVERY admin screen, not only the fleet map. Vendor
// sessions share the shell, so the hook is gated on the operator roles — the
// fleet room is admin-only server side and a vendor subscribe would just be
// refused with a socket 'error' event.

import { useCurrentUser } from "@/hooks/use-current-user";
import { useRiderAvailabilityLive } from "@/hooks/use-rider-availability-live";

const OPERATOR_ROLES = new Set(["admin", "super_admin", "employee"]);

export function RiderAvailabilityToaster() {
  const { role } = useCurrentUser();
  useRiderAvailabilityLive({ enabled: !!role && OPERATOR_ROLES.has(role) });
  return null;
}
