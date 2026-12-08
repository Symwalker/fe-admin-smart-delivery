"use client";

import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";
import { useAppSelector } from "@/redux/store";
import { useCurrentActor } from "@/hooks/use-current-actor";
import {
  OPERATOR_SCREENS,
  SUPER_ADMIN_ONLY_HREFS,
  getDefaultEmployeeRoute,
} from "@/lib/auth/portal-roles";

import type { ReactNode } from "react";

export function EmployeeRouteGuard({ locale, children }: { locale: string; children?: ReactNode }) {
  const { role, isReady, isOperator } = useCurrentActor();
  const permissions = useAppSelector((s) => s.login.user?.permissions || []);
  const pathname = usePathname();
  const router = useRouter();

  // Ref to prevent multiple redirects/toasts during the same navigation
  const lastCheckedPath = useRef<string>("");

  let isAllowed = true;

  // Synchronously calculate if the current path is allowed to prevent flashing
  if (isReady && role === "employee" && isOperator) {
    const adminPrefix = `/${locale}/admin`;
    if (SUPER_ADMIN_ONLY_HREFS.some((href) => pathname.startsWith(`/${locale}${href}`))) {
      isAllowed = false;
    } else if (pathname.startsWith(adminPrefix)) {
      if (!permissions.includes("*")) {
        let requiredScreenId: string | null = null;

        if (pathname === adminPrefix) {
          requiredScreenId = "dashboard";
        } else {
          for (const screen of OPERATOR_SCREENS) {
            if (screen.href !== "/admin" && pathname.startsWith(`/${locale}${screen.href}`)) {
              requiredScreenId = screen.screenId;
              break;
            }
          }
        }

        if (requiredScreenId && !permissions.includes(requiredScreenId)) {
          isAllowed = false;
        }
      }
    }
  }

  useEffect(() => {
    if (!isReady || role !== "employee" || !isOperator) return;
    if (lastCheckedPath.current === pathname) return;

    if (!isAllowed) {
      lastCheckedPath.current = pathname;
      const defaultRoute = getDefaultEmployeeRoute(permissions, locale);

      toast.error("Access Denied", {
        description: "You do not have permission to access that module.",
      });

      router.replace(defaultRoute);
    } else {
      lastCheckedPath.current = pathname;
    }
  }, [isReady, role, isOperator, permissions, pathname, locale, router, isAllowed]);

  if (!isAllowed) {
    // Return null to prevent the unauthorized page from flashing before the redirect takes effect
    return null;
  }

  return <>{children}</>;
}
