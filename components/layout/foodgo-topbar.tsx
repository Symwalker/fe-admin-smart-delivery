"use client";

import { cn } from "@/lib/tailwindUtils/utils";
import { BranchSwitcher } from "@/components/layout/branch-switcher";
import { AutoAssignNavbarBadge } from "@/components/shared/auto-assign-toggle";
import { useCurrentActor } from "@/hooks/use-current-actor";
import { useAppSelector } from "@/redux/store";

interface FoodgoTopbarProps {
  className?: string;
}

export function FoodgoTopbar({ className }: FoodgoTopbarProps) {
  const { isOperator, role, vendorName } = useCurrentActor();
  const user = useAppSelector((s) => s.login.user);

  const displayName = vendorName ?? user?.name ?? (isOperator ? "Admin" : "Vendor");
  const displayRole = isOperator ? (role ?? "admin") : "vendor";

  return (
    <header
      className={cn("h-14 bg-primary flex items-center justify-between gap-4 px-5", className)}
    >
      {/* Branch switcher — vendor portal only; renders nothing for operators
          and for a vendor with no branches (spec §B). Sits at the start of the
          bar so the active scope is the first thing read on the page. */}
      <div className="me-auto flex items-center gap-3">
        <BranchSwitcher />
        {/* Operators only (renders nothing for vendors): is automation on? */}
        <AutoAssignNavbarBadge />
      </div>

      {/* Profile info on navbar right side */}
      <div className="flex items-center gap-3.5 shrink-0 py-1">
        <div className="w-10 h-10 rounded-full bg-white/20 text-white flex items-center justify-center text-sm font-bold shrink-0 uppercase border-2 border-white/40 shadow-sm">
          {displayName.slice(0, 2)}
        </div>
        <div className="flex flex-col text-start min-w-0">
          <p className="text-sm font-bold text-white leading-tight truncate max-w-[200px]">
            {displayName}
          </p>
          <p className="text-xs font-medium text-white/80 leading-tight truncate capitalize">
            {displayRole}
          </p>
        </div>
      </div>
    </header>
  );
}
