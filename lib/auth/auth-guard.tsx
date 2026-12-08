"use client";

import React, { useEffect } from "react";
import { useRouter, usePathname } from "next/navigation";
import { useSelector } from "react-redux";
import { RootState } from "@/redux/store";
import { getToken } from "@/lib/cookie/cookie";

interface AuthGuardProps {
  children: React.ReactNode;
}

export function AuthGuard({ children }: AuthGuardProps) {
  const router = useRouter();
  const pathname = usePathname() || "/";
  const { isAuthenticated } = useSelector((state: RootState) => state.login);

  // Accept either a JWT token (future) or the Phase-1 actor-id cookie.
  // This prevents spurious /login redirects on cold loads where no JWT is
  // issued but the actor-id cookie proves the user has already authenticated.
  // Token-only: with x-dev-actor-id retired, a leftover actor cookie must not
  // count as a session — it would pass this guard and then every request goes
  // out unauthenticated, rendering empty screens instead of the login page.
  const hasSessionCookie = !!getToken();

  // derive locale to keep redirects consistent with middleware
  const getLocaleFromPath = (p: string) => {
    const m = p.match(/^\/(en|ur)/);
    return m?.[1] || "en";
  };
  const locale = getLocaleFromPath(pathname);

  useEffect(() => {
    if (!isAuthenticated && !hasSessionCookie) {
      router.push(`/${locale}/login`);
    }
  }, [isAuthenticated, hasSessionCookie, router, locale]);

  // While determining auth, render nothing to avoid flashing protected content
  if (!isAuthenticated && !hasSessionCookie) {
    return null;
  }

  return <>{children}</>;
}
