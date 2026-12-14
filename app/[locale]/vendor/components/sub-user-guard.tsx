"use client";

// Client guard for the vendor portal (Phase-6 #6).
// Sub-users (role `vendor_sub`, isSubUser=true) may NOT see owner-only surfaces.
// This guard:
//   - redirects a sub-user away from /vendor/team*, /vendor/analytics → /vendor/orders
//   - redirects a sub-user off the dashboard (/dashboard) onto /vendor/orders
// Owner gating of the actual nav links lives in the sidebar; this is the
// route-level backstop so a sub-user can't deep-link into a gated page.
// Mounted by the vendor layout and by the shared dashboard page.

import { useEffect } from "react";
import { usePathname, useRouter, useParams } from "next/navigation";
import { useFoodgoMe } from "@/hooks/use-foodgo";

// Path suffixes (after the /{locale} prefix) that a sub-user must be bounced from.
// The dashboard is the vendor "home"; sub-users land on the orders board instead.
// Withdrawals joined the list when the backend started 403ing sub-users on
// POST /wallet/withdrawal-requests (WS1a) — bouncing the deep-link here beats
// letting the page mount and error.
//
// /vendor/wallet is deliberately NOT on this list (spec §A): a sub-user may read
// the wallet of a branch it is assigned to. What stays owner-only inside that
// page is the VENDOR-TIER balance and the cross-branch roll-up, and the server
// enforces that independently — this guard is a nav convenience, not the
// boundary.
const OWNER_ONLY_SUFFIXES = [
  "/vendor/team",
  "/vendor/analytics",
  "/vendor/withdrawals",
  // A top-up is a money declaration against the OWNER's books, and the rows
  // carry the owner's balance — the server 403s a sub-user on both the write
  // and the read, so routing them here would only show a dead screen.
  "/vendor/topups",
  // Owner-only in the sidebar and the vendor app's drawer.
  "/vendor/announcements",
  "/dashboard",
];

export function SubUserGuard({ children }: { children: React.ReactNode }) {
  const { isSubUser, isReady } = useFoodgoMe();
  const pathname = usePathname();
  const router = useRouter();
  const params = useParams();
  const locale = (params?.locale as string) ?? "en";

  // Strip the leading /{locale} so suffix checks are locale-agnostic.
  const suffix = pathname.replace(new RegExp(`^/${locale}`), "");
  const isOwnerOnly = OWNER_ONLY_SUFFIXES.some((s) => suffix === s || suffix.startsWith(`${s}/`));

  useEffect(() => {
    if (!isReady || !isSubUser) return;
    if (isOwnerOnly) {
      router.replace(`/${locale}/vendor/orders`);
    }
  }, [isReady, isSubUser, isOwnerOnly, router, locale]);

  // While redirecting a sub-user off a gated page, render nothing to avoid a flash
  // of owner-only content.
  if (isReady && isSubUser && isOwnerOnly) {
    return null;
  }

  return <>{children}</>;
}
