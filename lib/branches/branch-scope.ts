// lib/branches/branch-scope.ts
//
// The pure rules behind the vendor-portal BRANCH SWITCHER (spec §B).
//
// Kept out of the React context so the decisions can be unit-tested without a
// DOM: which option is selected, and whether a switcher should be rendered at
// all. The context (contexts/branch-context.tsx) owns the state + persistence;
// this file owns the rules.
//
// WHO SEES WHAT
//   • Main Account (vendor owner) — every branch PLUS an "All branches" roll-up.
//     The roll-up is not just a sum: it is the only view that also shows the
//     VENDOR-TIER wallet, which is owner-only money.
//   • Area Manager (sub-user with several assigned branches) — its branches
//     only, and NO roll-up option.
//   • Staff / Manager with one branch — the branch NAME, no dropdown; there is
//     nothing to switch between.
//
// The list of branches is whatever GET /api/v1/vendor/branches returns, which
// the server already scopes to the caller. THE SERVER IS AUTHORITATIVE: this
// switcher only narrows what the actor may already see. A hand-crafted branchId
// for a branch outside scope 403s server-side — these rules just keep the UI
// from offering it.

/** One selectable branch. Mirrors `VendorBranch` from hooks/use-vendor.ts. */
export type BranchOption = { id: string; name: string };

/**
 * The Select value that means "no branch filter — roll everything up".
 * A sentinel string rather than null/"" because Radix Select items cannot carry
 * an empty value. Converted back to `null` at the context boundary, so every
 * consumer of `selectedBranchId` sees null-means-roll-up and never the sentinel.
 */
export const ALL_BRANCHES = "all";

export type BranchSwitcherMode =
  /** No branches at all (or still loading) — render nothing. */
  | "hidden"
  /** Exactly one reachable branch and no roll-up — render its name, no control. */
  | "label"
  /** More than one option — render the dropdown. */
  | "dropdown";

/**
 * The branch the portal should be scoped to.
 *
 * @param branches  the branches the SERVER says this actor may see
 * @param canRollUp true only for the Main Account (vendor owner)
 * @param persisted the id remembered for this session (or ALL_BRANCHES / null)
 * @returns a branchId, or null for the owner's "All branches" roll-up
 *
 * A persisted id that is no longer in scope (branch closed, assignment revoked,
 * a different account signed in on the same tab) is DROPPED rather than sent —
 * otherwise every request would 403 until the user noticed the stale selection.
 */
export function resolveBranchSelection(
  branches: BranchOption[],
  canRollUp: boolean,
  persisted: string | null
): string | null {
  if (!branches.length) return null;

  if (persisted && persisted !== ALL_BRANCHES) {
    const stillInScope = branches.some((b) => b.id === persisted);
    if (stillInScope) return persisted;
  }

  // Owner: default to the roll-up (its dashboard is the whole business).
  // Sub-user: the roll-up does not exist for them — fall back to their first
  // branch so the portal is never scoped to "everything" for a scoped actor.
  if (canRollUp) return null;
  return branches[0].id;
}

/** Whether to render the dropdown, a plain label, or nothing at all. */
export function branchSwitcherMode(
  branches: BranchOption[],
  canRollUp: boolean
): BranchSwitcherMode {
  if (!branches.length) return "hidden";
  // The owner always gets the dropdown: even with a single branch, "All
  // branches" is a genuinely different view (it adds the vendor-tier wallet).
  if (canRollUp) return "dropdown";
  return branches.length === 1 ? "label" : "dropdown";
}

/** Display name for the current selection; null when the roll-up is active. */
export function branchNameOf(branches: BranchOption[], branchId: string | null): string | null {
  if (!branchId) return null;
  return branches.find((b) => b.id === branchId)?.name ?? null;
}
