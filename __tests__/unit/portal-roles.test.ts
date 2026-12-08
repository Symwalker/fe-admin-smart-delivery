// Regression: a rider login used to mint a web session and land in the vendor
// shell — the sidebar's binary operator-vs-vendor branch dressed every
// non-admin as a vendor. isPortalActor is the single predicate both the login
// page and PortalRoleGuard use to keep app-only roles out of the portal.
import { isPortalActor, PORTAL_ROLES } from "@/lib/auth/portal-roles";

describe("isPortalActor", () => {
  it("admits every portal role", () => {
    for (const role of PORTAL_ROLES) {
      expect(isPortalActor(role, null)).toBe(true);
    }
  });

  it("rejects rider — the reported bug: rider login showed the vendor portal", () => {
    expect(isPortalActor("rider", null)).toBe(false);
  });

  it("rejects customer and bare 'user' accounts", () => {
    expect(isPortalActor("customer", null)).toBe(false);
    expect(isPortalActor("user", null)).toBe(false);
  });

  it("rejects a missing role outright", () => {
    expect(isPortalActor(null, null)).toBe(false);
    expect(isPortalActor(undefined)).toBe(false);
    expect(isPortalActor("", null)).toBe(false);
  });

  it("admits any actor with a vendorId even if the role is unexpected", () => {
    expect(isPortalActor("something_new", "vendor-1")).toBe(true);
    expect(isPortalActor(null, "vendor-1")).toBe(true);
  });

  it("a rider with no vendor linkage stays rejected regardless of vendorId shape", () => {
    expect(isPortalActor("rider", "")).toBe(false);
    expect(isPortalActor("rider", undefined)).toBe(false);
  });
});
