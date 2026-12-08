// The vendor team-member (sub-user) body contract — spec §A.
//
// Two things are pinned here:
//
//  1. BRANCHES COMPOSE WITH ZONES. `branchIds` is the new scope axis, but a
//     member with only zones must keep validating exactly as before — that is
//     what stops every existing sub-user from breaking the moment the form grows
//     a field. A member with NEITHER is rejected, because a sub-user with no
//     scope at all can see nothing and is never what an owner meant to create.
//
//  2. THE EDIT BODY STILL CARRIES NO CREDENTIALS. PATCH /vendor/sub-users/:id is
//     additionalProperties:false and its service supports neither email nor
//     password; sending them 400'd EVERY edit. That regression is one careless
//     `vendorSubUserSchema` reuse away from coming back.

import {
  vendorSubUserSchema,
  vendorSubUserEditSchema,
  VENDOR_SUB_USER_ROLES,
  DEFAULT_VENDOR_SUB_USER_ROLE,
} from "@/validations/vendorTeam";

const BRANCH = "11111111-1111-4111-8111-111111111111";
const ZONE = "22222222-2222-4222-9222-222222222222";
const SHIFT = "33333333-3333-4333-a333-333333333333";

const baseCreate = {
  fullName: "Asad Iqbal",
  email: "asad@example.com",
  phone: "03001234567",
  password: "supersecret",
};

describe("create body", () => {
  it("accepts a branch-scoped member", () => {
    const parsed = vendorSubUserSchema.parse({
      ...baseCreate,
      role: "manager",
      branchIds: [BRANCH],
      zoneIds: [],
      shiftIds: [SHIFT],
    });
    expect(parsed.role).toBe("manager");
    expect(parsed.branchIds).toEqual([BRANCH]);
  });

  it("still accepts a zone-only member — the legacy scope keeps working", () => {
    const parsed = vendorSubUserSchema.parse({
      ...baseCreate,
      branchIds: [],
      zoneIds: [ZONE],
      shiftIds: [],
    });
    expect(parsed.zoneIds).toEqual([ZONE]);
    // No role sent → the column default, not a blank.
    expect(parsed.role).toBe(DEFAULT_VENDOR_SUB_USER_ROLE);
  });

  it("rejects a member with no branch AND no zone", () => {
    const result = vendorSubUserSchema.safeParse({
      ...baseCreate,
      branchIds: [],
      zoneIds: [],
      shiftIds: [],
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      // The message must land on a field so react-hook-form can show it —
      // an issue with no path is an invalid submit that "does nothing".
      expect(result.error.issues.some((i) => i.path.length > 0)).toBe(true);
    }
  });

  it("accepts every role in the enum and nothing else", () => {
    for (const role of VENDOR_SUB_USER_ROLES) {
      const ok = vendorSubUserSchema.safeParse({
        ...baseCreate,
        role,
        branchIds: [BRANCH],
        zoneIds: [],
        shiftIds: [],
      });
      expect({ role, ok: ok.success }).toEqual({ role, ok: true });
    }
    const bad = vendorSubUserSchema.safeParse({
      ...baseCreate,
      role: "owner",
      branchIds: [BRANCH],
      zoneIds: [],
      shiftIds: [],
    });
    expect(bad.success).toBe(false);
  });

  it("rejects a non-uuid branch id", () => {
    const result = vendorSubUserSchema.safeParse({
      ...baseCreate,
      branchIds: ["gulshan"],
      zoneIds: [],
      shiftIds: [],
    });
    expect(result.success).toBe(false);
  });
});

describe("edit body", () => {
  const editable = {
    fullName: "Asad Iqbal",
    phone: "03001234567",
    role: "area_manager" as const,
    branchIds: [BRANCH],
    zoneIds: [],
    shiftIds: [],
  };

  it("carries role + branches", () => {
    const parsed = vendorSubUserEditSchema.parse(editable);
    expect(parsed.role).toBe("area_manager");
    expect(parsed.branchIds).toEqual([BRANCH]);
  });

  it("has NO email and NO password field — sending them 400s every edit", () => {
    const parsed = vendorSubUserEditSchema.parse({
      ...editable,
      // Stripped by the schema even if a caller passes them.
      email: "asad@example.com",
      password: "supersecret",
    }) as Record<string, unknown>;
    expect(parsed.email).toBeUndefined();
    expect(parsed.password).toBeUndefined();
  });

  it("enforces the same scope rule as create", () => {
    const result = vendorSubUserEditSchema.safeParse({
      ...editable,
      branchIds: [],
      zoneIds: [],
    });
    expect(result.success).toBe(false);
  });
});
