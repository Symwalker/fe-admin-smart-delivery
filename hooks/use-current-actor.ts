"use client";

import { useEffect, useRef } from "react";
import { useAppDispatch, useAppSelector } from "@/redux/store";
import { fetchMe } from "@/redux/slices/login-slice";
import { getToken, getActorId } from "@/lib/cookie/cookie";

export interface CurrentActor {
  role: string | null;
  vendorId: string | null;
  vendorName: string | null;
  branchId: string | null;
  /** True when role is 'admin' or 'supervisor' — treated identically. */
  isOperator: boolean;
  /** True when role is 'vendor' OR a vendorId is present. */
  isVendor: boolean;
  /** True when the actor is a vendor sub-user (role 'vendor_sub'). */
  isSubUser: boolean;
  /**
   * False until the Redux slice has been populated (avoids rendering with stale nulls).
   * Stays false while fetchMe is in-flight so consumers can show a loading state
   * instead of bouncing to /login or rendering with the wrong role.
   */
  isReady: boolean;
}

/**
 * Single source of truth for the current actor's role throughout the app.
 *
 * On mount: if an auth cookie (JWT token OR actor-id, covering Phase-1 dev-actor
 * auth) exists but the Redux slice has no `role` yet (e.g. cold load after page
 * refresh), it fires `fetchMe` once to rehydrate the role/profile from the server.
 *
 * Role derivation:
 *   isOperator = role === 'admin' || role === 'supervisor'
 *   isVendor   = role === 'vendor' || !!vendorId
 */
export function useCurrentActor(): CurrentActor {
  const dispatch = useAppDispatch();
  const { role, vendorId, vendorName, branchId, isAuthenticated, isLoading, isSubUser } =
    useAppSelector((s) => s.login);

  // Track whether we already fired fetchMe this session to avoid loops.
  const fetchFiredRef = useRef(false);

  useEffect(() => {
    if (fetchFiredRef.current) return;
    // Accept either a JWT token (future) or the Phase-1 actor-id cookie.
    // Without this, a cold load with only auth_actor_id never fires fetchMe
    // and the role stays null forever (no JWT = original gate was never true).
    const hasSession = !!(getToken() || getActorId());
    if (hasSession && !role && !isLoading) {
      fetchFiredRef.current = true;
      void dispatch(fetchMe());
    }
  }, [dispatch, role, isLoading]);

  const isOperator =
    role === "admin" || role === "supervisor" || role === "super_admin" || role === "employee";
  // A sub-user is still a vendor-area actor (it has a vendorId), so treat the
  // sub-user role as a vendor for nav/shell purposes.
  const isVendor = role === "vendor" || role === "vendor_sub" || !!vendorId;

  // isReady is false while a fetchMe call is in-flight so sidebars/guards can
  // show a loading state instead of flashing the wrong nav or bouncing to /login.
  const isReady = isAuthenticated && !isLoading;

  return {
    role,
    vendorId,
    vendorName,
    branchId,
    isOperator,
    isVendor,
    isSubUser: role === "vendor_sub" || isSubUser,
    isReady,
  };
}
