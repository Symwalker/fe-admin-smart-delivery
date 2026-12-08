// hooks/use-requester-names.ts
//
// Resolve a rider/vendor DISPLAY NAME for the two admin money queues
// (wallet-issues #17).
//
// Both queues identified requesters by raw UUID only — in the table, in the
// decision modal and in the success toast. Combined with the phantom-rider hole
// (wallet-issues #12, where a non-rider token could file a top-up against an id
// that belongs to no rider), approving by UUID is genuinely risky: every row
// looks identical.
//
// ─── RESOLUTION ORDER ────────────────────────────────────────────────────────
//   1. `riderName` / `ownerName` on the request row — the server-side
//      batch-join. Authoritative and unbounded; when it ships it always wins.
//   2. This local lookup against the riders/vendors lists the admin already
//      caches (["admin-riders"] / ["admin-vendors"] — shared React Query
//      entries, so no extra round trip on a warm cache and never a per-row
//      fetch).
//   3. The raw id, unchanged.
//
// Step 2 is a DISPLAY fallback, not a second source of truth: it maps an id to
// a name and nothing else. It inherits the lists' limit=100, so a name outside
// the first page stays a UUID until step 1 lands — the honest failure, and the
// same one an unmatched (phantom) id produces.

import { useMemo } from "react";
import { useRidersList, useVendorsList, type WithdrawalOwnerType } from "@/hooks/use-foodgo";

export type RequesterNameLookup = {
  /** Name for a rider id, or null when it cannot be resolved locally. */
  riderName: (riderId: string) => string | null;
  /** Name for a vendor id, or null when it cannot be resolved locally. */
  vendorName: (vendorId: string) => string | null;
  /** Name for a withdrawal owner, dispatching on `ownerType`. */
  ownerName: (ownerType: WithdrawalOwnerType, ownerId: string) => string | null;
};

/**
 * @param options.vendors  also load the vendors list. The top-up queue is
 *                         rider-only, so it does not pay for a vendor fetch.
 */
export function useRequesterNames(options: { vendors?: boolean } = {}): RequesterNameLookup {
  const { vendors: withVendors = false } = options;

  const riders = useRidersList();
  const vendorsQuery = useVendorsList();

  const riderMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const r of riders.data?.items ?? []) {
      // Keyed by rider id ONLY. A request whose riderId is really a raw user id
      // (the phantom case) must keep reading as an unresolved UUID rather than
      // borrowing some rider's name.
      if (r.id && r.fullName) m.set(r.id, r.fullName);
    }
    return m;
  }, [riders.data]);

  const vendorMap = useMemo(() => {
    const m = new Map<string, string>();
    if (!withVendors) return m;
    for (const v of vendorsQuery.data?.items ?? []) {
      if (v.id && v.name) m.set(v.id, v.name);
    }
    return m;
  }, [vendorsQuery.data, withVendors]);

  return useMemo(() => {
    const riderName = (riderId: string) => riderMap.get(riderId) ?? null;
    const vendorName = (vendorId: string) => vendorMap.get(vendorId) ?? null;
    return {
      riderName,
      vendorName,
      ownerName: (ownerType: WithdrawalOwnerType, ownerId: string) =>
        ownerType === "vendor" ? vendorName(ownerId) : riderName(ownerId),
    };
  }, [riderMap, vendorMap]);
}
