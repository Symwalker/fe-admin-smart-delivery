"use client";

// Orders section for the main Dashboard — a filterable order list (status +
// search, reusing FoodgoOrdersTable) plus an "Add Order" CTA. Mirrors the
// FoodGo Ops orders block so the dashboard is an operational view, not just
// placeholder analytics.
//
// Role-aware: vendors use useVendorOrders (auto-scoped by JWT);
//             operators use useOrdersList.

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button/button";
import { useOrdersList, type Order } from "@/hooks/use-foodgo";
import { useVendorOrders, type VendorOrder } from "@/hooks/use-vendor";
import { useVendorBranchScope } from "@/contexts/branch-context";
import { useCurrentActor } from "@/hooks/use-current-actor";
import { useCurrentLocale } from "@/hooks/use-current-locale";
import { FoodgoOrdersTable } from "@/app/[locale]/foodgo/components/foodgo-orders-table";

/**
 * Normalize a vendor-scoped order to the common Order shape that
 * FoodgoOrdersTable expects. Fields absent from VendorOrder are given
 * safe fallback values so nothing renders as undefined.
 */
function toAdminOrder(v: VendorOrder): Order {
  return {
    id: v.id,
    orderNumber: v.orderNumber,
    status: v.status,
    // VB#4 / VB#7 — carry the derived display fields across the shape change.
    // Dropping them here would silently send this table back to raw-status
    // rendering: prepaid orders would read "Delivered" instead of "Completed"
    // and the settlement-source tag would never appear on the vendor dashboard.
    displayStatus: v.displayStatus,
    paymentLabel: v.paymentLabel,
    settlementSource: v.settlementSource,
    totalTimeMinutes: v.totalTimeMinutes,
    settlementType: v.settlementType,
    vendorId: v.vendorId,
    branchId: v.branchId,
    zoneId: v.zoneId,
    riderId: v.riderId,
    customerName: v.customerName,
    customerPhone: v.customerPhone,
    customerAddress: v.customerAddress,
    pickupName: v.pickupName ?? undefined,
    pickupAddress: v.pickupAddress ?? undefined,
    orderTotal: v.orderTotal,
    deliveryCharge: v.deliveryCharge,
    payableToVendor: v.payableToVendor,
    currency: v.currency,
    paymentType: v.paymentType as Order["paymentType"],
    paymentSubflow: null,
    deliveredAt: v.deliveredAt ?? null,
    codCollectedAt: null,
    codSettledAt: null,
    createdAt: v.createdAt,
    updatedAt: v.updatedAt,
    version: 0,
  };
}

export function DashboardOrders() {
  const t = useTranslations("foodgo");
  const router = useRouter();
  const locale = useCurrentLocale();

  const { isVendor, isOperator } = useCurrentActor();

  const [statusFilter, setStatusFilter] = useState("all");
  const [search, setSearch] = useState("");

  // ── Data layer: call only the scoped hook for the current role ─────────────

  // Branch scope (spec §B) — the vendor dashboard follows the header switcher
  // like every other vendor surface. Operators have no branch scope (empty).
  const { branchId } = useVendorBranchScope();

  const operatorOrders = useOrdersList(
    !isVendor || isOperator
      ? { limit: 50, status: statusFilter === "all" ? undefined : statusFilter }
      : {}
  );

  const vendorOrders = useVendorOrders(
    isVendor && !isOperator
      ? { status: statusFilter === "all" ? undefined : statusFilter, limit: 50, branchId }
      : {}
  );

  const isLoading = isVendor && !isOperator ? vendorOrders.isLoading : operatorOrders.isLoading;

  const isError = isVendor && !isOperator ? vendorOrders.isError : operatorOrders.isError;

  // Normalise vendor orders to the common Order shape for FoodgoOrdersTable
  const normalizedList: Order[] = useMemo(() => {
    if (isVendor && !isOperator) {
      return (vendorOrders.data?.items ?? []).map(toAdminOrder);
    }
    return operatorOrders.data?.orders ?? [];
  }, [isVendor, isOperator, vendorOrders.data, operatorOrders.data]);

  // ── Client-side search filter ──────────────────────────────────────────────

  const tableOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return normalizedList;
    return normalizedList.filter(
      (o) =>
        o.orderNumber.toLowerCase().includes(q) || (o.customerName ?? "").toLowerCase().includes(q)
    );
  }, [normalizedList, search]);

  // ── CTA route: vendor goes to /vendor/orders/new, operator to /admin/orders/new

  const addOrderRoute =
    isVendor && !isOperator ? `/${locale}/vendor/orders/new` : `/${locale}/admin/orders/new`;

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold text-foreground">{t("orders.heading")}</h2>
        <Button
          size="sm"
          onClick={() => router.push(addOrderRoute)}
          className="h-9 gap-2 bg-primary text-primary-foreground hover:bg-primary/90 rounded-[var(--radius-pill)]"
        >
          <Plus className="h-4 w-4" />
          {t("orders.addNew")}
        </Button>
      </div>

      <FoodgoOrdersTable
        orders={tableOrders}
        isLoading={isLoading}
        error={isError ? t("errors.loadFailed") : null}
        status={statusFilter}
        onStatusChange={setStatusFilter}
        search={search}
        onSearchChange={setSearch}
      />
    </section>
  );
}
