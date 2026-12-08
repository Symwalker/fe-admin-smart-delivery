"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useCurrentActor } from "@/hooks/use-current-actor";
import { useCurrentLocale } from "@/hooks/use-current-locale";
import { getToken } from "@/lib/cookie/cookie";

/**
 * Root locale page — role-aware redirect.
 *
 * Unauthenticated  → /login
 * Vendor actor     → /dashboard
 * Operator (admin/supervisor) → /admin
 *
 * Renders nothing while resolving (avoids flashing).
 */
export default function RootPage() {
  const router = useRouter();
  const locale = useCurrentLocale();
  const { isVendor, isOperator, isReady } = useCurrentActor();
  // A session exists with EITHER a JWT or the Phase-1 dev-actor id (logged-in user).
  const hasToken = !!getToken(); // token-only: the actor cookie is retired

  useEffect(() => {
    if (!hasToken) {
      router.replace(`/${locale}/login`);
      return;
    }
    // Wait until role is resolved before routing
    if (!isReady) return;

    if (isVendor) {
      router.replace(`/${locale}/dashboard`);
    } else if (isOperator) {
      router.replace(`/${locale}/admin`);
    } else {
      // fallback: unknown role, push to login
      router.replace(`/${locale}/login`);
    }
  }, [hasToken, isReady, isVendor, isOperator, locale, router]);

  return null;
}
