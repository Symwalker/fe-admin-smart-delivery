// React Query hook for tenant branding.
// Normalizes snake_case API response → camelCase TenantBranding.
// Used by TenantContext to drive CSS variable injection via applyBranding().

import { useQuery } from "@tanstack/react-query";
import { axiosInstance } from "@/lib/axios/axios-instance";

/** Canonical camelCase shape the rest of the app works with */
export type TenantBranding = {
  tenantId: string;
  name: string;
  logoUrl?: string | null;
  logoDarkUrl?: string | null;
  iconUrl?: string | null;
  splashUrl?: string | null;
  colors?: Record<string, unknown> | null;
  fonts?: { primary?: string; urdu?: string } | null;
  /** Radii values may arrive as numbers (px) or "Npx" strings from the API */
  radii?: { card?: string | number; pill?: string | number; input?: string | number } | null;
  smsSenderId?: string | null;
  supportPhone?: string | null;
  supportEmail?: string | null;
  version: number;
};

/** Raw shape returned by the API (snake_case, radii values may be numbers) */
type RawTenantBranding = {
  tenant_id?: string;
  tenantId?: string;
  name?: string;
  logo_url?: string | null;
  logoUrl?: string | null;
  logo_dark_url?: string | null;
  logoDarkUrl?: string | null;
  icon_url?: string | null;
  iconUrl?: string | null;
  splash_url?: string | null;
  splashUrl?: string | null;
  colors?: Record<string, unknown> | null;
  fonts?: { primary?: string; urdu?: string; weights?: number[] } | null;
  radii?: { card?: string | number; pill?: string | number; input?: string | number } | null;
  sms_sender_id?: string | null;
  smsSenderId?: string | null;
  support_phone?: string | null;
  supportPhone?: string | null;
  support_email?: string | null;
  supportEmail?: string | null;
  version?: number;
};

function normalize(raw: RawTenantBranding): TenantBranding {
  return {
    tenantId: raw.tenant_id ?? raw.tenantId ?? "",
    name: raw.name ?? "",
    logoUrl: raw.logo_url ?? raw.logoUrl ?? null,
    logoDarkUrl: raw.logo_dark_url ?? raw.logoDarkUrl ?? null,
    iconUrl: raw.icon_url ?? raw.iconUrl ?? null,
    splashUrl: raw.splash_url ?? raw.splashUrl ?? null,
    colors: raw.colors ?? null,
    fonts: raw.fonts ?? null,
    radii: raw.radii ?? null,
    smsSenderId: raw.sms_sender_id ?? raw.smsSenderId ?? null,
    supportPhone: raw.support_phone ?? raw.supportPhone ?? null,
    supportEmail: raw.support_email ?? raw.supportEmail ?? null,
    version: raw.version ?? 0,
  };
}

export function useTenantBranding(tenantId: string) {
  return useQuery({
    queryKey: ["tenant-branding", tenantId],
    queryFn: async () => {
      const res = await axiosInstance.get<RawTenantBranding>("/api/v1/tenant/branding");
      return normalize(res.data);
    },
    staleTime: 5 * 60 * 1000, // 5 minutes
    enabled: Boolean(tenantId),
    retry: 1,
  });
}
