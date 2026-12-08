"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useTranslations } from "next-intl";
import { useAppDispatch } from "@/redux/store";
import { useCurrentActor } from "@/hooks/use-current-actor";
import { isPortalActor } from "@/lib/auth/portal-roles";
import { removeAuthCookies } from "@/lib/cookie/cookie";
import { resetLoginState } from "@/redux/slices/login-slice";

/**
 * PortalRoleGuard — evicts authenticated sessions whose role has no web
 * portal (rider, customer, bare 'user'). The login page blocks these up
 * front; this is the backstop for pre-existing cookies, deep links, and the
 * Google path. Rendered once inside AppShell, so it covers every portal area
 * (admin, vendor, dashboard).
 */
export function PortalRoleGuard({ locale }: { locale: string }) {
  const { role, vendorId, isReady } = useCurrentActor();
  const router = useRouter();
  const dispatch = useAppDispatch();
  const t = useTranslations("auth.login");
  // One-shot: eviction clears the session, which flips isReady back to false —
  // without the ref the effect could re-fire mid-navigation.
  const evictedRef = useRef(false);

  useEffect(() => {
    if (!isReady || evictedRef.current) return;
    if (isPortalActor(role, vendorId)) return;

    evictedRef.current = true;
    removeAuthCookies();
    dispatch(resetLoginState());
    toast.error(t("mobileOnlyTitle"), { description: t("mobileOnlyDescription") });
    router.replace(`/${locale}/login`);
  }, [isReady, role, vendorId, dispatch, router, locale, t]);

  return null;
}
