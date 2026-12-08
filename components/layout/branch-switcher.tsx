"use client";

// Header BRANCH SWITCHER for the vendor portal (spec §B).
//
// Renders in the shared topbar so the selection follows the user across Orders,
// History, Settlement and Wallet without a re-login. What it offers depends on
// who is signed in (see lib/branches/branch-scope.ts):
//   • Main Account   → "All branches" (roll-up) + every branch
//   • Area Manager   → its assigned branches, no roll-up
//   • Staff/Manager with one branch → the branch NAME, no control to press
//
// It narrows; it does not grant. The option list comes from the server-scoped
// GET /vendor/branches and every scoped request is re-checked server-side, so a
// hand-crafted branchId for someone else's branch 403s regardless of this UI.
//
// RTL: logical spacing only (gap / ms-*), and the Select's own chevron already
// flips with direction — nothing here is left/right-hardcoded.

import { Store } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useVendorBranchScope } from "@/contexts/branch-context";
import { ALL_BRANCHES } from "@/lib/branches/branch-scope";

export function BranchSwitcher() {
  const t = useTranslations("vendor.branchSwitcher");
  const { branches, branchId, branchName, setBranchId, canRollUp, mode, isLoading } =
    useVendorBranchScope();

  if (mode === "hidden") return null;

  if (mode === "label") {
    return (
      <div
        className="flex items-center gap-2 rounded-full border border-primary-foreground/30 px-3 py-1.5 text-primary-foreground"
        title={t("scopedTo", { branch: branchName ?? "" })}
      >
        <Store className="h-4 w-4 shrink-0" />
        <span className="max-w-[180px] truncate text-sm font-medium">{branchName}</span>
      </div>
    );
  }

  return (
    <Select
      value={branchId ?? ALL_BRANCHES}
      onValueChange={(value) => setBranchId(value === ALL_BRANCHES ? null : value)}
      disabled={isLoading}
    >
      <SelectTrigger
        aria-label={t("label")}
        className="h-9 w-auto min-w-[180px] max-w-[260px] gap-2 rounded-full border-primary-foreground/30 bg-transparent text-primary-foreground focus:ring-primary-foreground/40"
      >
        <Store className="h-4 w-4 shrink-0" />
        <SelectValue placeholder={t("placeholder")} />
      </SelectTrigger>
      <SelectContent>
        {/* Roll-up is owner-only: it is the one view that also shows the
            vendor-tier wallet, which a scoped sub-user must not see. */}
        {canRollUp && <SelectItem value={ALL_BRANCHES}>{t("allBranches")}</SelectItem>}
        {branches.map((b) => (
          <SelectItem key={b.id} value={b.id}>
            {b.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
