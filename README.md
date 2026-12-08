# foodgo-admin

FoodGo Admin Portal — Next.js 16 web app. Scaffolded from [../next-boiler-plate/](../next-boiler-plate/) with multi-tenant context + FoodGo design tokens.

> Authoritative docs: [../understanding.md](../understanding.md) (architecture) · [../Delivery360_PRD_v3.2_Amendments.md](../Delivery360_PRD_v3.2_Amendments.md) (product) · [../design-system.md](../design-system.md) (tokens both web + mobile share).

## Quick start

```bash
# Once
npm install

# Daily
npm run dev                  # http://localhost:3000
```

Talks to **foodgo-backend on http://localhost:7001** (see `.env.development`). Make sure the backend is running before opening the admin portal.

## Multi-tenancy

The admin portal runs as a **platform admin** account that can act across tenants. The currently-selected tenant is stored in `localStorage` (key `foodgo.selectedTenantId`) and:

1. Attached to every axios request as `X-Tenant-ID` header — see [`lib/axios/axios-instance.ts`](lib/axios/axios-instance.ts) interceptor
2. Read by [`contexts/tenant-context.tsx`](contexts/tenant-context.tsx) → exposes `useTenant()` hook
3. Drives the branding fetch (`GET /v1/tenant/branding`) which populates colors, logo, fonts, support contacts

The backend honors `X-Tenant-ID` only when the JWT belongs to a platform admin; otherwise the JWT's `tenant_id` claim always wins.

### Using `useTenant()` in a component

```tsx
"use client";
import { useTenant } from "@/contexts/tenant-context";

export function BrandHeader() {
  const { branding, tenantId, setTenantId } = useTenant();
  return (
    <header style={{ color: branding.colors?.["brand.primary"] ?? "#F15922" }}>
      {branding.logoUrl ? <img src={branding.logoUrl} alt={branding.name} /> : branding.name}
      <span>tenant: {tenantId}</span>
    </header>
  );
}
```

### Wiring `<TenantProvider>` (next step)

Wrap the root layout to make `useTenant()` available everywhere:

```tsx
// app/[locale]/layout.tsx
import { TenantProvider } from "@/contexts/tenant-context";

export default function RootLayout({ children }) {
  return (
    <html>
      <body>
        <TenantProvider>{children}</TenantProvider>
      </body>
    </html>
  );
}
```

## Maps, fonts, i18n — see the cross-stack spec

- **Map styles**: defaults pull from `NEXT_PUBLIC_MAP_STYLE_LIGHT` / `..._DARK` → OpenFreeMap positron + dark (Tier-0 free, ToS-clean — per understanding.md §9.8). A tenant supplying a Google Maps API key flips the rendering to Google.
- **Theme tokens**: same FoodGo palette as the mobile stacks. See [../design-system.md](../design-system.md) §1.
- **i18n**: shared with mobile via [../shared-i18n/](../shared-i18n/) — EN + UR Day-1. RTL handled via `dir` attribute on `<html>` switching when locale = `ur`.

## Environment variables

Edit `.env.development` (or `.env.local` for personal overrides). Key ones:

| Var                                 | Purpose                                                             |
| ----------------------------------- | ------------------------------------------------------------------- |
| `NEXT_PUBLIC_API_BASE_URL`          | foodgo-backend base URL (default `http://localhost:7001`)           |
| `NEXT_PUBLIC_SOCKET_URL`            | Same as API URL by default                                          |
| `NEXT_PUBLIC_DEFAULT_TENANT_ID`     | Default tenant; overridden by user selection stored in localStorage |
| `NEXT_PUBLIC_MAP_STYLE_LIGHT/DARK`  | OpenFreeMap style URLs                                              |
| `NEXT_PUBLIC_CHAT_ENABLED`          | Feature flag — chat module visible?                                 |
| `NEXT_PUBLIC_CHAT_CALLS_ENABLED`    | Feature flag — call buttons visible?                                |
| `NEXT_PUBLIC_TRACKING_LIVE_ENABLED` | Feature flag — live tracking on order detail?                       |

## What's not yet built (next sessions)

- All Figma screens (Admin Dashboard, All Orders, Order Detail, All Riders, All Vendors, etc.) — currently the boilerplate's sample screens are still in place
- Tenant-branding theme provider that re-skins the entire app from `useTenant().branding.colors`
- Tenant switcher in the top bar (Phase 1.5 when there's >1 tenant)
- Public tracking page at `app/[locale]/track/[token]/page.tsx` — per understanding.md §11.7
- Vendor-authenticated tracking view at `app/[locale]/(dashboard)/orders/[id]/tracking/page.tsx` — per §11.7
- Activity log screen reading from `audit_log` (per §8) — once the backend's audit module ships
