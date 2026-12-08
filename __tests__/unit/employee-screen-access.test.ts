// Employee screen access — which admin routes each granted permission opens.
import fs from "fs";
import path from "path";
import {
  EMPLOYEE_SCREEN_OPTIONS,
  OPERATOR_SCREENS,
  SUPER_ADMIN_ONLY_HREFS,
  getDefaultEmployeeRoute,
  hasScreenAccess,
} from "@/lib/auth/portal-roles";

const hrefsFor = (screenId: string) =>
  OPERATOR_SCREENS.filter((s) => s.screenId === screenId).map((s) => s.href);

describe("employee screen permissions", () => {
  it("offers the ten grantable screens, each module its own permission", () => {
    expect(EMPLOYEE_SCREEN_OPTIONS.map((o) => o.id)).toEqual([
      "orders",
      "settlements",
      "wallet_requests",
      "riders",
      "vendors",
      "queries",
      "disputes",
      "delivery_areas",
      "activity",
      "announcements",
    ]);
  });

  it("⭐ Disputes is its own permission — Orders no longer opens it", () => {
    expect(hrefsFor("disputes")).toEqual(["/admin/conflicts", "/admin/conflicted"]);
    expect(hrefsFor("orders")).not.toContain("/admin/conflicts");
  });

  it("⭐ Delivery Areas is its own permission — Vendors no longer opens it", () => {
    expect(hrefsFor("delivery_areas")).toEqual(["/admin/areas"]);
    expect(hrefsFor("vendors")).toEqual(["/admin/vendors"]);
  });

  it("⭐ Support opens the real support page — a Support-only employee lands there, not on a 404", () => {
    expect(hrefsFor("queries")).toEqual(["/admin/support"]);
    expect(getDefaultEmployeeRoute(["queries"], "en")).toBe("/en/admin/support");
  });

  it("⭐ Settlements no longer opens the top-up / withdrawal queues", () => {
    expect(hrefsFor("settlements")).toEqual(["/admin/settlements"]);
    expect(hrefsFor("wallet_requests")).toEqual([
      "/admin/topup-requests",
      "/admin/withdrawal-requests",
    ]);
  });

  it("⭐ Developer Settings is super-admin only — no permission maps to it", () => {
    expect(SUPER_ADMIN_ONLY_HREFS).toContain("/admin/api-keys");
    expect(OPERATOR_SCREENS.some((s) => s.href.startsWith("/admin/api-keys"))).toBe(false);
  });

  it("⭐ every employee lands on a real page — one test per permission", () => {
    // A Delivery-Areas-only employee was sent to /admin/areas, which has no
    // page (only /admin/areas/map), and got a 404 straight after login.
    const appDir = path.join(process.cwd(), "app/[locale]");
    for (const { id } of EMPLOYEE_SCREEN_OPTIONS) {
      const route = getDefaultEmployeeRoute([id], "en").replace(/^\/en/, "");
      expect([id, fs.existsSync(path.join(appDir, route, "page.tsx"))]).toEqual([id, true]);
    }
    expect(getDefaultEmployeeRoute(["delivery_areas"], "en")).toBe("/en/admin/areas/map");
  });

  it("every href points at a page that exists", () => {
    const adminDir = path.join(process.cwd(), "app/[locale]/admin");
    for (const { href } of OPERATOR_SCREENS) {
      const dir = path.join(adminDir, href.replace(/^\/admin\/?/, ""));
      expect(fs.existsSync(path.join(dir, "page.tsx")) || fs.existsSync(dir)).toBe(true);
    }
  });

  it("every admin section is gated (an unlisted route is open to every employee)", () => {
    const adminDir = path.join(process.cwd(), "app/[locale]/admin");
    // Global search is not a grantable screen — left reachable, as before.
    const ungated = new Set(["search"]);
    const sections = fs
      .readdirSync(adminDir, { withFileTypes: true })
      .filter((d) => d.isDirectory() && !d.name.startsWith("_") && !ungated.has(d.name))
      .map((d) => `/admin/${d.name}`);
    const covered = [...OPERATOR_SCREENS.map((s) => s.href), ...SUPER_ADMIN_ONLY_HREFS];
    for (const s of sections) expect(covered).toContain(s);
  });
});

describe("hasScreenAccess", () => {
  it("admin-tier roles always have access", () => {
    expect(hasScreenAccess("admin", [], "orders")).toBe(true);
    expect(hasScreenAccess("super_admin", [], "orders")).toBe(true);
  });
  it("an employee needs the permission or the wildcard", () => {
    expect(hasScreenAccess("employee", ["settlements"], "orders")).toBe(false);
    expect(hasScreenAccess("employee", ["orders"], "orders")).toBe(true);
    expect(hasScreenAccess("employee", ["*"], "orders")).toBe(true);
  });
});
