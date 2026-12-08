"use client";

import { useAppSelector } from "@/redux/store";
import { getUserFromCookies } from "@/lib/cookie/cookie";

export type CurrentUserIdentity = {
  userId: string | undefined;
  role: string | undefined;
  name: string | undefined;
  isVendor: boolean;
  isAdmin: boolean;
  isOwn: (senderId: string | null | undefined) => boolean;
};

/**
 * Custom hook to resolve the authenticated user's ID, role, and display name.
 * Combines hydrated Redux state with client cookie fallbacks.
 * Also provides a case-insensitive `isOwn(senderId)` comparison helper.
 */
export function useCurrentUser(): CurrentUserIdentity {
  const reduxState = useAppSelector((s) => s.login);
  const reduxUser = reduxState.user;
  const cookieUser = typeof window !== "undefined" ? getUserFromCookies() : null;

  const rawUserId: string | undefined =
    (reduxUser as any)?.id || reduxUser?._id || (cookieUser as any)?.id || cookieUser?._id;

  const userId = rawUserId ? String(rawUserId).trim() : undefined;

  const role: string | undefined =
    reduxState.role || (reduxUser as any)?.role || (cookieUser as any)?.role || undefined;

  const isVendor =
    role === "vendor" || role === "vendor_sub" || (reduxUser as any)?.role === "vendor";
  const isAdmin = role === "admin" || role === "employee" || role === "super_admin";

  const firstName = (reduxUser as any)?.firstName;
  const lastName = (reduxUser as any)?.lastName;
  const fullName = [firstName, lastName].filter(Boolean).join(" ");

  const name: string | undefined =
    reduxState.vendorName ||
    (fullName ? fullName : undefined) ||
    reduxUser?.name ||
    (reduxUser as any)?.username ||
    cookieUser?.name ||
    (isVendor ? "Vendor" : "Admin");

  const isOwn = (senderId: string | null | undefined): boolean => {
    if (!userId || !senderId) return false;
    return String(senderId).trim().toLowerCase() === userId.toLowerCase();
  };

  return {
    userId,
    role,
    name,
    isVendor,
    isAdmin,
    isOwn,
  };
}
