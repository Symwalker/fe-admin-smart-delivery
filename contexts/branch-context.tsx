// BranchContext — the vendor portal's selected BRANCH for this session (spec §B).
//
// One dropdown in the header scopes Orders, History, Settlement and Wallet to a
// single branch WITHOUT a re-login. The selection lives here so every page reads
// the same value, and is persisted per SESSION (sessionStorage, not
// localStorage): a branch choice is a working context, not a preference, and it
// must not leak into the next person who signs in on the same machine.
//
// SECURITY POSTURE — the server is authoritative. The option list is whatever
// GET /api/v1/vendor/branches returns, which the backend already scopes to the
// caller (owner → all of the vendor's branches; sub-user → its assigned ones).
// Passing a branchId a caller is not scoped to 403s server-side. This context
// only decides what the UI OFFERS; it is not a permission boundary.
//
// The roll-up ("All branches", selectedBranchId === null) is OWNER-ONLY, because
// the roll-up view also shows the vendor-tier wallet — money a scoped sub-user
// must not see. `canRollUp` is exactly `isVendorOwner`.
//
// Mounted by components/layout/app-shell.tsx so both the header switcher and the
// pages under it read one value. For a non-vendor actor (admin/supervisor) the
// branches query never fires and every consumer sees an inert, empty scope.

"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useFoodgoMe } from "@/hooks/use-foodgo";
import { useVendorBranches } from "@/hooks/use-vendor";
import {
  ALL_BRANCHES,
  branchNameOf,
  branchSwitcherMode,
  resolveBranchSelection,
  type BranchOption,
  type BranchSwitcherMode,
} from "@/lib/branches/branch-scope";

const STORAGE_KEY = "foodgo.vendor.branchId";

type BranchContextValue = {
  /** Branches this actor may see (server-scoped). Empty for non-vendor actors. */
  branches: BranchOption[];
  /** The active branch, or null for the owner's "All branches" roll-up. */
  branchId: string | null;
  /** Name of the active branch; null while rolled up. */
  branchName: string | null;
  /** Select a branch, or null to roll up (ignored when the actor can't roll up). */
  setBranchId: (id: string | null) => void;
  /** True only for the Main Account — the roll-up + vendor tier are owner-only. */
  canRollUp: boolean;
  /** Whether the header renders a dropdown, a plain name, or nothing. */
  mode: BranchSwitcherMode;
  /** True while the branch list is still loading (or the actor isn't ready). */
  isLoading: boolean;
};

const EMPTY_SCOPE: BranchContextValue = {
  branches: [],
  branchId: null,
  branchName: null,
  setBranchId: () => {},
  canRollUp: false,
  mode: "hidden",
  isLoading: false,
};

const BranchContext = createContext<BranchContextValue | null>(null);

export function VendorBranchProvider({ children }: { children: ReactNode }) {
  const { isVendor, isVendorOwner, isReady } = useFoodgoMe();
  // Non-vendor actors never hit the vendor endpoint.
  const { data, isLoading } = useVendorBranches({ enabled: isVendor });

  // Persisted selection for THIS tab/session. Read lazily so SSR renders the
  // same markup as the first client paint (sessionStorage is client-only).
  const [persisted, setPersisted] = useState<string | null>(null);
  useEffect(() => {
    if (typeof window === "undefined") return;
    setPersisted(window.sessionStorage.getItem(STORAGE_KEY));
  }, []);

  const branches: BranchOption[] = useMemo(
    () => (data ?? []).map((b) => ({ id: b.id, name: b.name })),
    [data]
  );

  const canRollUp = isVendorOwner;
  const branchId = resolveBranchSelection(branches, canRollUp, persisted);

  const setBranchId = useCallback((next: string | null) => {
    // A sub-user cannot roll up: null from a stale control resolves back to
    // its first branch through resolveBranchSelection, never to "everything".
    const value = next ?? ALL_BRANCHES;
    setPersisted(value);
    if (typeof window !== "undefined") {
      window.sessionStorage.setItem(STORAGE_KEY, value);
    }
  }, []);

  const value = useMemo<BranchContextValue>(
    () => ({
      branches,
      branchId,
      branchName: branchNameOf(branches, branchId),
      setBranchId,
      canRollUp,
      mode: isVendor ? branchSwitcherMode(branches, canRollUp) : "hidden",
      isLoading: isVendor && (!isReady || isLoading),
    }),
    [branches, branchId, setBranchId, canRollUp, isVendor, isReady, isLoading]
  );

  return <BranchContext.Provider value={value}>{children}</BranchContext.Provider>;
}

/**
 * The vendor portal's branch scope.
 *
 * Safe outside the provider (admin surfaces, tests): returns an inert empty
 * scope rather than throwing, so a shared component can read it unconditionally.
 */
export function useVendorBranchScope(): BranchContextValue {
  return useContext(BranchContext) ?? EMPTY_SCOPE;
}
