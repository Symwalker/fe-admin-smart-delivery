"use client";

// Vendor COD Settlements page.
// Shows the vendor's orders that have a pending COD collection from the rider
// (paymentType = "cod" and status NOT in [cod_settled, cancelled, returned, failed_delivery]).
// Uses useVendorOrders (auto-scoped by JWT) — no admin endpoint touched.

import { useTranslations } from "next-intl";
import { PendingCodsTable } from "@/components/settlement/pending-cods-table";
import { useVendorOrders } from "@/hooks/use-vendor";
import { useVendorBranchScope } from "@/contexts/branch-context";

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function VendorCodsPage() {
  const t = useTranslations("vendor.cods");

  // Fetch the vendor's orders (backend scopes to the JWT vendorId automatically),
  // narrowed to the branch chosen in the header switcher (spec §B).
  const { branchId } = useVendorBranchScope();
  const { data, isLoading, isError } = useVendorOrders({ limit: 200, branchId });
  const items = data?.items ?? [];

  return (
    <div className="space-y-5">
      {/* Page header */}
      <div>
        <h1 className="text-xl font-bold text-foreground">{t("title")}</h1>
        <p className="text-sm text-muted-foreground mt-0.5">{t("description")}</p>
      </div>

      <PendingCodsTable items={items} isLoading={isLoading} isError={isError} />
    </div>
  );
}
