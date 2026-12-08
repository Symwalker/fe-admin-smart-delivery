// TenantContext — selected tenant for the Admin Portal session.
//
// The portal runs as a "platform admin" account that can act across tenants.
// On login, the selected tenant defaults to NEXT_PUBLIC_DEFAULT_TENANT_ID.
// Admin can switch tenants via the tenant-switcher in the top bar (Phase 1.5+
// when multiple tenants exist; Day-1 there's only FoodGo).
//
// On every API request, lib/axios/axios-instance.ts reads selectedTenantId
// from this context and attaches `X-Tenant-ID` header.

"use client";

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useTenantBranding, type TenantBranding } from "@/hooks/use-tenant-branding";
import { applyBranding } from "@/lib/branding/apply-branding";

const FOODGO_DEFAULT_BRANDING: TenantBranding = {
  tenantId: process.env.NEXT_PUBLIC_DEFAULT_TENANT_ID ?? "foodgo",
  name: process.env.NEXT_PUBLIC_APP_NAME ?? "FoodGo",
  supportPhone: process.env.NEXT_PUBLIC_SUPPORT_PHONE ?? null,
  supportEmail: process.env.NEXT_PUBLIC_SUPPORT_EMAIL ?? null,
  version: 0,
};

type TenantContextValue = {
  tenantId: string;
  branding: TenantBranding;
  isLoading: boolean;
  setTenantId: (tenantId: string) => void;
  refresh: () => Promise<void>;
};

const TenantContext = createContext<TenantContextValue | null>(null);

const STORAGE_KEY = "foodgo.selectedTenantId";

export function TenantProvider({ children }: { children: ReactNode }) {
  const [tenantId, setTenantIdState] = useState<string>(() => {
    if (typeof window !== "undefined") {
      const stored = window.localStorage.getItem(STORAGE_KEY);
      if (stored) return stored;
    }
    return FOODGO_DEFAULT_BRANDING.tenantId;
  });

  const { data, isLoading, refetch } = useTenantBranding(tenantId);

  const branding = data ?? { ...FOODGO_DEFAULT_BRANDING, tenantId };

  // Persist tenantId to localStorage when it changes
  useEffect(() => {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(STORAGE_KEY, tenantId);
    }
  }, [tenantId]);

  // Apply CSS custom properties whenever branding changes
  useEffect(() => {
    if (data) {
      applyBranding(data);
    }
  }, [data]);

  const setTenantId = (id: string) => {
    setTenantIdState(id);
  };

  const refresh = async () => {
    await refetch();
  };

  const value = useMemo<TenantContextValue>(
    () => ({
      tenantId,
      branding,
      isLoading,
      setTenantId,
      refresh,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tenantId, branding, isLoading]
  );

  return <TenantContext.Provider value={value}>{children}</TenantContext.Provider>;
}

export function useTenant() {
  const ctx = useContext(TenantContext);
  if (!ctx) {
    throw new Error("useTenant must be used inside <TenantProvider>");
  }
  return ctx;
}

export type { TenantBranding };
