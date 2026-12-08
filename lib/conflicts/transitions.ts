// lib/conflicts/transitions.ts
//
// Which status moves a viewer may take on a conflict ticket. Pure, so the
// rules (including the COD-claim narrowing) are unit-tested without rendering
// ConflictStatusControl.

import type { Conflict, ConflictStatus } from "@/hooks/use-conflicts";
import { codClaimTransitions } from "@/lib/conflicts/cod-settlement";

/** Allowed transitions from each status (Admin workflow). */
export const ADMIN_CONFLICT_TRANSITIONS: Record<ConflictStatus, ConflictStatus[]> = {
  open: ["pending", "in_process", "closed"],
  pending: ["open", "in_process", "closed"],
  in_process: ["open", "pending", "closed"],
  closed: ["reopened"],
  reopened: ["pending", "in_process", "closed"],
};

export function allowedConflictTransitions(
  conflict: Pick<Conflict, "status" | "category" | "codSettlement">,
  viewer: { isAdmin: boolean; isRaiser: boolean; canApprove: boolean }
): ConflictStatus[] {
  let base: ConflictStatus[] = [];
  if (viewer.isAdmin) {
    base = ADMIN_CONFLICT_TRANSITIONS[conflict.status] || [];
  } else if (viewer.isRaiser && conflict.status === "closed") {
    // Non-admin raisers may ONLY reopen closed tickets.
    base = ["reopened"];
  }
  // A raiser's base set never contains `closed`, so canApprove only ever
  // narrows an operator's options (who may REJECT a claim).
  return codClaimTransitions(conflict, base, { canApprove: viewer.canApprove });
}
