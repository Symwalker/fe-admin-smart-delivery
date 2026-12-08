import * as fs from "node:fs";
import * as path from "node:path";

import { BILLING_MODELS, vendorDetailsSchema } from "@/validations/adminValidation";

/**
 * Vendor billing-model data-contract test (Axis C).
 *
 * Four definitions must agree on the set of vendor billing models: the admin Zod
 * enum, the admin form dropdowns (both derive from BILLING_MODELS), the backend ajv
 * body enum, and the Vendor Sequelize ENUM. They previously drifted — the admin
 * offered 'flat'/'hybrid' (which the backend rejects; 'flat' is actually a *pricing*
 * mode, not a billing model), so loading/saving a vendor stored as 'subscription' /
 * 'platform_only' / 'combo' could fail validation. This test locks the contract:
 *
 *   1. admin BILLING_MODELS ⊆ backend set   — the admin must never offer a value the
 *                                              backend would reject on save.
 *   2. the Zod schema enforces that set      — accepts each canonical value, rejects
 *                                              an off-list one.
 *   3. the mirrored backend set is HONEST    — parsed live from the backend sources,
 *                                              so this fails if the backend enum changes
 *                                              and nobody updated the mirror / admin set.
 *
 * Canonical source of truth: Delivery360_PRD_v3.2_Amendments.md §A.3 / understanding.md §6.2.
 */

// Mirror of the backend's canonical billing-model set. Kept honest by the two
// "drift guard" tests below, which parse the live backend sources.
const BACKEND_BILLING_MODELS = ["commission", "subscription", "platform_only", "combo"];

// A vendorDetailsSchema-valid payload; only `billingModel` is varied per-case.
const validVendorBase = {
  name: "Acme Foods",
  ownerName: "Jane Doe",
  // LOCAL format, not E.164. vendorDetailsSchema tightened `phone` to
  // /^03\d{9}$/ and this fixture was never updated, so every case in this file
  // failed on PHONE while reporting as a billing-model problem.
  phone: "03001234567",
  email: "vendor@example.com",
  address: "123 Market Street",
};

// delivery-admin-multi-tenant/__tests__/unit → workspace root → the backend.
//
// The folder was `foodgo-backend` under the OLD workspace layout. That name no
// longer exists (CLAUDE.md: "the node-boiler-plate / foodgo-backend /
// foodgo-admin / flutter-boiler-plate folder names from the old workspace
// layout do not exist here"), so both drift guards below had been failing with
// ENOENT — which means the "kept honest by parsing the live backend sources"
// promise in the header above was not being kept at all, and the backend enum
// could have drifted freely.
const WORKSPACE_ROOT = path.resolve(__dirname, "../../..");
const BACKEND_ROOT = path.join(WORKSPACE_ROOT, "delivery-backend-multi-tenant");
const ADMIN_ROUTES = path.join(BACKEND_ROOT, "src/edge/http/routes/admin.routes.js");
const VENDOR_MODEL = path.join(BACKEND_ROOT, "src/models/vendor.model.js");

/** Pull the quoted string members out of an `enum: [ ... ]` / `ENUM( ... )` body. */
function extractMembers(snippet: string): string[] {
  return Array.from(snippet.matchAll(/['"]([a-z_]+)['"]/g)).map((m) => m[1]);
}

describe("vendor billingModel data contract (admin ⊆ backend)", () => {
  it("offers only billing models the backend accepts (admin ⊆ backend)", () => {
    for (const model of BILLING_MODELS) {
      expect(BACKEND_BILLING_MODELS).toContain(model);
    }
  });

  it("the Zod schema accepts every canonical model", () => {
    for (const model of BILLING_MODELS) {
      const result = vendorDetailsSchema.safeParse({ ...validVendorBase, billingModel: model });
      expect(result.success).toBe(true);
    }
  });

  it("the Zod schema rejects an off-list value ('flat' is a pricing mode, not a billing model)", () => {
    const result = vendorDetailsSchema.safeParse({ ...validVendorBase, billingModel: "flat" });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((issue) => issue.path[0] === "billingModel")).toBe(true);
    }
  });

  it("mirrors the backend ajv body enum in admin.routes.js (drift guard)", () => {
    const src = fs.readFileSync(ADMIN_ROUTES, "utf8");
    const match = src.match(/billingModel:\s*\{[^}]*enum:\s*\[([^\]]*)\]/);
    expect(match).not.toBeNull();
    expect(extractMembers(match![1]).sort()).toEqual([...BACKEND_BILLING_MODELS].sort());
  });

  it("mirrors the Vendor Sequelize ENUM in vendor.model.js (drift guard)", () => {
    const src = fs.readFileSync(VENDOR_MODEL, "utf8");
    const match = src.match(/billingModel:\s*\{[^}]*DataTypes\.ENUM\(([^)]*)\)/);
    expect(match).not.toBeNull();
    expect(extractMembers(match![1]).sort()).toEqual([...BACKEND_BILLING_MODELS].sort());
  });
});
