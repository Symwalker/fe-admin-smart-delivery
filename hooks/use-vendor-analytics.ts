// Vendor owner analytics hooks (Phase-6 #15).
// All requests go through axiosInstance (JWT + x-subdomain auto-attached).
// The backend resolves the owner's vendorId from the JWT.
// Shared cross-stack contract:
//   GET /api/v1/vendor/analytics/summary?from&to
//   GET /api/v1/vendor/analytics/trend
// Money fields are 2dp strings.

import { useQuery } from "@tanstack/react-query";
import { axiosInstance } from "@/lib/axios/axios-instance";
import { tenantDayEndIso, tenantDayStartIso } from "@/lib/dates/tenant-time";

// ─── Summary types ──────────────────────────────────────────────────────────────

export type AnalyticsSalesByBranch = {
  branchId: string;
  branchName: string;
  zoneId: string;
  zoneName: string;
  /** Money, 2dp string. */
  sales: string;
  orders: number;
};

export type AnalyticsOrdersByBranch = {
  branchId: string;
  branchName: string;
  orders: number;
  delivered: number;
};

export type AnalyticsReturnsByBranch = {
  branchId: string;
  branchName: string;
  returns: number;
};

export type VendorAnalyticsSummary = {
  range: { from: string; to: string };
  sales: {
    /** Money, 2dp string. */
    total: string;
    byBranch: AnalyticsSalesByBranch[];
  };
  orders: {
    total: number;
    byBranch: AnalyticsOrdersByBranch[];
  };
  returns: {
    total: number;
    byBranch: AnalyticsReturnsByBranch[];
  };
  customers: {
    new: number;
    repeat: number;
    repeatRatePct: number;
  };
};

// ─── Trend types ────────────────────────────────────────────────────────────────

export type AnalyticsTrendPoint = {
  monthLabel: string;
  /** Money, 2dp string. */
  sales: string;
  orders: number;
};

export type VendorAnalyticsTrend = {
  current: AnalyticsTrendPoint;
  previous: AnalyticsTrendPoint;
  salesDeltaPct: number;
  ordersDeltaPct: number;
};

// ─── Range param ────────────────────────────────────────────────────────────────

/**
 * A picked DAY range, exactly as `<input type="date">` yields it. These are
 * PAKISTAN calendar days (the business day), not the viewer's and not UTC's;
 * `rangeParams` below turns them into the boundary INSTANTS the wire carries.
 */
export type AnalyticsRange = {
  /** PKT calendar day (YYYY-MM-DD). */
  from: string;
  /** PKT calendar day (YYYY-MM-DD), inclusive. */
  to: string;
};

/**
 * Day strings → the instants that bracket them in PKT.
 *
 * WHY: vendorAnalytics.service.js applies these as instants —
 * `o."createdAt" >= :from AND o."createdAt" <= :to` — so a bare `to=2026-08-31`
 * meant `<= 2026-08-31T00:00:00Z`, i.e. 05:00 PKT. The whole last day of the
 * month was missing from every figure on the page, silently, with the correct
 * day still showing in the picker.
 *
 * `tenantDay*Iso` pass anything that is not a bare YYYY-MM-DD straight through,
 * so this cannot double-convert an already-resolved instant.
 */
function rangeParams(range: AnalyticsRange): { from: string; to: string } {
  return {
    from: tenantDayStartIso(range.from) ?? range.from,
    to: tenantDayEndIso(range.to) ?? range.to,
  };
}

// Shared 403/404 backoff — a sub-user reaching this hook is forbidden, and the
// endpoint may still be deploying. Don't retry those cases.
function analyticsRetry(failureCount: number, error: unknown): boolean {
  const status = (error as { response?: { status?: number } })?.response?.status;
  if (status === 404 || status === 403) return false;
  return failureCount < 2;
}

// ─── Queries ────────────────────────────────────────────────────────────────────

export function useVendorAnalyticsSummary(range?: AnalyticsRange) {
  return useQuery({
    queryKey: ["vendor-analytics-summary", range ?? null],
    queryFn: async () => {
      const r = await axiosInstance.get<{ data: VendorAnalyticsSummary }>(
        "/api/v1/vendor/analytics/summary",
        { params: range ? rangeParams(range) : undefined }
      );
      return r.data.data;
    },
    staleTime: 30_000,
    retry: analyticsRetry,
  });
}

export function useVendorAnalyticsTrend() {
  return useQuery({
    queryKey: ["vendor-analytics-trend"],
    queryFn: async () => {
      const r = await axiosInstance.get<{ data: VendorAnalyticsTrend }>(
        "/api/v1/vendor/analytics/trend"
      );
      return r.data.data;
    },
    staleTime: 60_000,
    retry: analyticsRetry,
  });
}
