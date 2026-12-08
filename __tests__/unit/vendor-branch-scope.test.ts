// The branch-switcher rules (spec §B).
//
// The switcher decides what the vendor portal OFFERS. The server decides what it
// may have — a hand-crafted branchId for a branch outside scope 403s regardless
// of anything asserted here. What these tests protect is the other direction:
// that the UI never offers a scoped sub-user the owner's cross-branch roll-up,
// and never silently leaves a scoped actor pointed at "everything".

import {
  ALL_BRANCHES,
  branchNameOf,
  branchSwitcherMode,
  resolveBranchSelection,
  type BranchOption,
} from "@/lib/branches/branch-scope";

const GULSHAN: BranchOption = { id: "11111111-1111-1111-1111-111111111111", name: "Gulshan" };
const CLIFTON: BranchOption = { id: "22222222-2222-2222-2222-222222222222", name: "Clifton" };
const CLOSED = "33333333-3333-3333-3333-333333333333";

describe("resolveBranchSelection", () => {
  it("defaults the Main Account to the roll-up", () => {
    expect(resolveBranchSelection([GULSHAN, CLIFTON], true, null)).toBeNull();
  });

  it("defaults a scoped sub-user to a branch — never to 'everything'", () => {
    // An Area Manager with no stored choice must land on one of ITS branches.
    expect(resolveBranchSelection([GULSHAN, CLIFTON], false, null)).toBe(GULSHAN.id);
  });

  it("restores the session's branch for either kind of actor", () => {
    expect(resolveBranchSelection([GULSHAN, CLIFTON], true, CLIFTON.id)).toBe(CLIFTON.id);
    expect(resolveBranchSelection([GULSHAN, CLIFTON], false, CLIFTON.id)).toBe(CLIFTON.id);
  });

  it("honours a stored roll-up only for the owner", () => {
    expect(resolveBranchSelection([GULSHAN, CLIFTON], true, ALL_BRANCHES)).toBeNull();
    // A sub-user's control never emits ALL_BRANCHES; if one is somehow stored
    // (a different account signed in on the same tab) it must not widen scope.
    expect(resolveBranchSelection([GULSHAN, CLIFTON], false, ALL_BRANCHES)).toBe(GULSHAN.id);
  });

  it("drops a branch that is no longer in scope instead of sending it", () => {
    // Otherwise every request 403s until the user notices a stale selection.
    expect(resolveBranchSelection([GULSHAN], false, CLOSED)).toBe(GULSHAN.id);
    expect(resolveBranchSelection([GULSHAN], true, CLOSED)).toBeNull();
  });

  it("resolves to nothing when the actor has no branches at all", () => {
    expect(resolveBranchSelection([], true, GULSHAN.id)).toBeNull();
    expect(resolveBranchSelection([], false, GULSHAN.id)).toBeNull();
  });
});

describe("branchSwitcherMode", () => {
  it("gives the Main Account a dropdown even with a single branch", () => {
    // "All branches" is a genuinely different view for an owner: it is the only
    // one that also shows the vendor-tier wallet.
    expect(branchSwitcherMode([GULSHAN], true)).toBe("dropdown");
    expect(branchSwitcherMode([GULSHAN, CLIFTON], true)).toBe("dropdown");
  });

  it("shows Staff/Manager with one branch a plain name, no control", () => {
    expect(branchSwitcherMode([GULSHAN], false)).toBe("label");
  });

  it("gives an Area Manager a dropdown of its own branches", () => {
    expect(branchSwitcherMode([GULSHAN, CLIFTON], false)).toBe("dropdown");
  });

  it("renders nothing when there is no branch to scope to", () => {
    expect(branchSwitcherMode([], true)).toBe("hidden");
    expect(branchSwitcherMode([], false)).toBe("hidden");
  });
});

describe("branchNameOf", () => {
  it("names the selection and stays null on the roll-up", () => {
    expect(branchNameOf([GULSHAN, CLIFTON], CLIFTON.id)).toBe("Clifton");
    expect(branchNameOf([GULSHAN, CLIFTON], null)).toBeNull();
    expect(branchNameOf([GULSHAN], CLOSED)).toBeNull();
  });
});
