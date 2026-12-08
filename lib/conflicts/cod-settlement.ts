// lib/conflicts/cod-settlement.ts
//
// ─── THE PORTAL'S RULES FOR A COD SETTLEMENT CLAIM ───────────────────────────
//
// A vendor asks admin to settle the COD a rider is holding for them. Admin's
// approval pays the vendor and debits the rider's wallet in one server
// transaction (foodgo-backend conflict.service.approveCodSettlement). Every
// screen that touches a claim — vendor settlements, vendor disputes, admin
// disputes, the status control — answers the same handful of questions, so
// they are answered ONCE, here.
//
// What this file must never do: derive the claim's OUTCOME. The server sends
// `codSettlement.outcome` ('pending' | 'cleared' | 'rejected'), computed from
// clearedAt + status in conflict.service.serialize. Re-deriving it from
// `status === 'closed'` is exactly how a rejected claim would read "Paid".

import type { CodSettlementOutcome, Conflict, ConflictStatus } from "@/hooks/use-conflicts";

export const COD_SETTLEMENT_CATEGORY = "cod_settlement" as const;

/** Is this ticket a COD settlement claim (no order, a rider and an amount instead)? */
export function isCodSettlementClaim(conflict: Pick<Conflict, "category">): boolean {
  return conflict.category === COD_SETTLEMENT_CATEGORY;
}

/**
 * The server's outcome for a claim, or null when it is not a claim or the
 * backend did not send the read model. Null is NOT "pending" — the caller
 * renders nothing rather than guessing.
 */
export function codClaimOutcome(
  conflict: Pick<Conflict, "category" | "codSettlement">
): CodSettlementOutcome | null {
  if (!isCodSettlementClaim(conflict)) return null;
  const outcome = conflict.codSettlement?.outcome;
  return outcome === "pending" || outcome === "cleared" || outcome === "rejected" ? outcome : null;
}

/**
 * Narrow a set of status transitions for a claim.
 *
 * A CLEARED claim moved money: the server refuses to reopen it (409
 * cod_settlement_already_cleared), so offering "Reopen" — or "Reject", which is
 * `closed` — would be a button that can only fail. Hide both.
 *
 * Moving a claim to `closed` without approving it is REJECTING it, which is a
 * settlement decision, so only an approver may do it. Non-approving operators
 * keep the triage moves (pending / in_process).
 */
export function codClaimTransitions(
  conflict: Pick<Conflict, "category" | "codSettlement">,
  base: readonly ConflictStatus[],
  opts: { canApprove: boolean }
): ConflictStatus[] {
  if (!isCodSettlementClaim(conflict)) return [...base];
  if (codClaimOutcome(conflict) === "cleared") {
    return base.filter((s) => s !== "closed" && s !== "reopened");
  }
  if (!opts.canApprove) return base.filter((s) => s !== "closed");
  return [...base];
}

/**
 * Who may approve (or reject) a claim: admin, super_admin, and an employee who
 * holds the `settlements` screen. Mirrors the server guard
 * `requireRole('admin','super_admin','employee') + requireScreenAccess('settlements')`.
 *
 * The disputes page itself sits under the `orders` screen, which is far too
 * broad for moving money — so being able to SEE the claim is not enough.
 * `*` is the wildcard grant EmployeeRouteGuard already honours.
 */
export function canApproveCodSettlement(
  role: string | null | undefined,
  permissions: readonly string[] | null | undefined
): boolean {
  if (role === "admin" || role === "super_admin") return true;
  if (role !== "employee") return false;
  const perms = permissions ?? [];
  return perms.includes("*") || perms.includes("settlements");
}

/**
 * Who may RAISE a claim: the vendor owner only. Mirrors the server's
 * `vendorOwnerOnly` preHandler (a vendorId on the JWT and role !== vendor_sub),
 * the same rule wallet withdrawals use. A sub-user would get 403 forbidden_role,
 * so the CTA is hidden for them rather than offered and refused.
 */
export function canRaiseCodSettlement(actor: {
  role: string | null | undefined;
  vendorId: string | null | undefined;
  isSubUser: boolean;
}): boolean {
  if (actor.isSubUser || actor.role === "vendor_sub") return false;
  return !!actor.vendorId;
}
