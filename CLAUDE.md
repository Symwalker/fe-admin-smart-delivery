# CLAUDE.md

Guidance for Claude Code when working in this repository.

## What this is

**FoodGo Admin** (`package.json` name is still the boilerplate's `nextjs-boiler`) — a
multi-tenant delivery-operations portal. One Next.js app serves three portals off the
same shell: **operator/admin** (`app/[locale]/admin/*`), **vendor**
(`app/[locale]/vendor/*`), and a public **tracking** page (`app/[locale]/track/[token]`).
It talks to `foodgo-backend` over REST + Socket.IO. There is no Next API layer — every
route in `app/` is UI.

---

## Tech stack

| Concern         | Choice                                                                                             |
| --------------- | -------------------------------------------------------------------------------------------------- |
| Framework       | Next.js 16 (App Router, RSC) + React 19 + TypeScript 6 (`strict: true`)                            |
| Routing / i18n  | `next-intl` v4 — every route lives under `app/[locale]/`; locales `en`, `ur`, `ar`                 |
| Server state    | TanStack React Query v5 — **all** API reads/writes                                                 |
| Client state    | Redux Toolkit + `redux-persist` (auth/session slices only) + React Context for cross-cutting UI    |
| UI              | shadcn/ui (new-york, `rsc: true`) over Radix primitives + `lucide-react` icons                     |
| Styling         | Tailwind CSS v4 (CSS-first, `@import "tailwindcss"` in `app/globals.css` — **no tailwind.config**) |
| Forms           | `react-hook-form` + `zod` v4 via `@hookform/resolvers/zod`; schemas in `validations/`              |
| API client      | Single axios instance — `lib/axios/axios-instance.ts`                                              |
| Realtime        | `socket.io-client` singleton — `socket/socket.io.ts`                                               |
| Maps            | MapLibre GL / `react-map-gl` (fleet, live map) and Leaflet + `leaflet-draw` (zone polygons)        |
| Tables / charts | `@tanstack/react-table`, `recharts`                                                                |
| Toasts          | `sonner` (`import { toast } from "sonner"`)                                                        |
| Push            | Firebase Cloud Messaging (`lib/firebase/`, `providers/firebase-notification-provider.tsx`)         |
| Tests           | Jest + ts-jest + Testing Library (`__tests__/`); Vitest exists **only** for Storybook stories      |
| Logging         | `pino` via `logger/logger.ts` — never `console.log`                                                |

Path alias: `@/*` → repo root. Import as `@/components/...`, `@/hooks/...`, `@/lib/...`.

---

## Core commands

```bash
npm run dev            # next dev  → http://localhost:3000 (backend must run on :7001)
npm run build          # next build — typescript.ignoreBuildErrors is false, so build = type gate
npm start              # next start

npx tsc --noEmit       # TYPE CHECK — there is no `npm run type-check` script. Currently clean.
npm run lint           # eslint . (flat config, ESLint 9) — see "Known traps": currently FAILS
npm run format         # prettier --write .  ← fixes the 63 prettier/prettier lint errors
npm run lint:format    # prettier --check .

npm test               # jest --passWithNoTests
npm run test:unit      # jest __tests__/unit
npm run test:integration
npm run test:watch

npm run storybook      # storybook dev -p 6006
```

There is **no** `next lint` in Next 16; lint runs through `eslint.config.js` directly.
`husky` + `lint-staged` run `prettier --write` on staged files at commit time.

---

## Component architecture & conventions

### Server vs Client

Server Components are the exception, not the rule (~214 of 283 `.tsx` files are `"use client"`).

Keep as **Server Components** (no `"use client"`):

- `layout.tsx` files — they `await params`, call `requireAuth(locale, ["vendor", "vendor_sub"])`
  from `lib/auth/server-auth.ts`, and render `<AppShell locale={locale}>`.
- `page.tsx` files whose only job is `generateMetadata` + rendering a client child.

Everything that uses a hook, React Query, a context, socket, map, or `window` is a
Client Component. Mark it with `"use client"` as the **first line**, above imports.

`params` and `searchParams` are Promises in Next 16 — `const { locale } = await params;`.

Browser-only libraries (Leaflet, MapLibre) must be loaded through a tiny
`"use client"` wrapper using `next/dynamic` with `ssr: false` and a `<Skeleton>`
`loading` fallback — see `app/[locale]/admin/areas/map/MapWrapper.tsx`. A page importing
them directly will break SSR.

### Directory layout

```
app/[locale]/
  admin/…            operator portal      ├─ layout.tsx = server, requireAuth + AppShell
  vendor/…           vendor portal        │
  (auth)/…           login/signup/otp/reset/forgot (route group, no shell)
  track/[token]/     public tracking
  <feature>/
    page.tsx
    components/      feature-local components  (also seen: _components/)
    types/           feature-local types (index.ts | <entity>.ts)
components/
  ui/                shadcn primitives — mostly flat files; a few in folders
                     (button/button.tsx, alert/alert.tsx, accordion/accordion.tsx,
                      alertDialog/alert-dialog.tsx, aspectRatio/aspect-ratio.tsx)
  shared/            cross-feature app components (dialogs, maps, tables, cards)
  layout/            AppShell, sidebars, topbar, guards, switchers
  form/              schema-driven form engine (base-form, base-field, fields/*)
  providers/, svgs/, settlement/
hooks/               use-*.ts(x) — React Query hooks + UI hooks
lib/<domain>/        pure helpers grouped by domain (money, dates, orders, area-rates…)
contexts/            React Contexts (tenant, branch, layout, global-loading)
redux/slices/        login / signup / user slices
validations/         zod schemas
i18n/messages/{en,ur,ar}/  translation modules
socket/              socket.io singleton + config
__tests__/{unit,integration}/
```

**A component belongs in `components/shared/` only when a second feature imports it.**
Until then it lives in that feature's `components/` folder.

### Naming

- Files: **kebab-case** (`order-chat-panel.tsx`, `use-vendor-wallet.ts`). Some older
  files under `admin/areas/map/` and `dashboard/components/charts/` are PascalCase —
  don't copy that; new files are kebab-case.
- Components: PascalCase. **Named export** is the dominant convention in
  `components/` (`export function AppShell(...)`); page/layout defaults stay
  `export default`. Follow the file you're editing.
- Props type: `interface <Name>Props { … }` (most common) or `type <Name>Props = { … }`,
  declared directly above the component.
- Hooks: `use-<domain>.ts`, exporting `use<Thing>()` query hooks and `use<Verb><Thing>()`
  mutation hooks from the same file.
- Query keys: exported string consts at the top of the hook file
  (`export const CONFLICTS_LIST_KEY = "conflicts" as const`) — never inline literals
  that a mutation elsewhere has to guess.

### Composition

Prefer feature-local composition over prop-drilling. When more than two levels need the
same value, use the existing context (`useTenant`, `useVendorBranch`, `useLayout`,
`useGlobalLoading`) or a React Query hook — the cache is the shared state. Two screens
needing the same derived answer means a selector in the hook file
(e.g. `selectWalletBranch` in `hooks/use-vendor-wallet.ts`), not duplicated math.

---

## State management & API integration

### The axios instance is the only HTTP client

`lib/axios/axios-instance.ts` — never call `fetch` or `axios` directly. Its request
interceptor attaches, on every call:

- `Authorization: Bearer <token>` from the `auth_token` **cookie** (`lib/cookie/cookie.ts`).
- `x-subdomain: <tenant>` from `localStorage["foodgo.selectedTenantId"]`
  (set by `contexts/tenant-context.tsx`), falling back to `NEXT_PUBLIC_DEFAULT_TENANT_ID`.

The response interceptor turns a `401` into a cookie wipe + redirect to
`/<locale>/login` (skipped on public/auth/home routes). Don't re-implement 401 handling
in components.

Never send an actor/role header from the client — the backend derives identity from the
JWT. The retired `x-dev-actor-id` scheme must not come back.

### Query hooks

Every read is a `useQuery` in `hooks/use-*.ts`, typed against the backend's serialization,
with the response envelope unwrapped inside `queryFn` (the backend returns
`{ success, data }` on some routes and bare objects on others — normalize there, not in
the component).

```ts
export function useVendorWallet(branchId?: string | null, options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: ["vendor-wallet", { branchId: branchId ?? null }],
    queryFn: async () => {
      const r = await axiosInstance.get<{ success: boolean; data: VendorWallet }>(
        "/api/v1/vendor/wallet",
        { params: { limit: 50, ...(branchId ? { branchId } : {}) } }
      );
      return r.data.data;
    },
    enabled,
    staleTime: 10_000,
    refetchInterval: 30_000,
    // A 403/404 is a legitimate answer (sub-user scope), not a transient failure.
    retry: (failureCount, error: unknown) => {
      const status = (error as { response?: { status?: number } })?.response?.status;
      if (status === 403 || status === 404) return false;
      return failureCount < 2;
    },
  });
}
```

Caching rules in force:

- `refetchOnWindowFocus: false` globally (`providers/providers.tsx`).
- Query keys are `[KEY, cleanedParams]`; strip `undefined`/empty params before they reach
  the key **and** the request — the backend schemas are `additionalProperties: false`.
- Live screens combine a modest `refetchInterval` (15–30 s) with socket-driven
  invalidation. Never open a second socket: use `getSocketIO()` and invalidate query keys
  in the event handler (see `useConflictsLive` in `hooks/use-conflicts.ts`).

### Mutation handlers

```ts
export function useUpdateConflictStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, status }: { id: string; status: ConflictStatus }) => {
      const r = await axiosInstance.patch<Conflict>(`/api/v1/conflict/${id}/status`, { status });
      return r.data;
    },
    onSuccess: (_data, { id }) => {
      void queryClient.invalidateQueries({ queryKey: [CONFLICTS_LIST_KEY] });
      void queryClient.invalidateQueries({ queryKey: [CONFLICT_DETAIL_KEY, id] });
    },
  });
}
```

- Invalidate every key the write touches — list **and** detail. A stale sibling list is
  the most common regression here.
- Surface the **server's** message, not a generic string. Use
  `serverErrorCode(err)` from `lib/axios/server-error.ts` to pick a localized message and
  `serverErrorMessage(err)` as the fallback, then `toast.error(...)`.
- Drive button disabled/spinner state from `mutation.isPending`; never a hand-rolled
  `useState` flag.

### Redux vs Context vs Query

- **React Query** — anything from the server. Default choice.
- **Redux** (`redux/slices/`) — auth/session only (`login`, `signup`, `user`), persisted.
- **Context** — `TenantProvider` (tenant + branding CSS tokens), `VendorBranchProvider`
  (selected branch, shared by topbar switcher and pages), `LayoutProvider`,
  `GlobalLoadingProvider`.
- Provider order lives in `providers/providers.tsx`; new global providers go there, not
  in a layout.

### Auth tokens

- Client: `getToken()` / `setToken()` / `removeAuthCookies()` from `lib/cookie/cookie.ts`.
  `setToken` refuses `undefined`/`"null"` strings — don't bypass it with `Cookies.set`.
- Server Components: `getServerToken()`, `getServerUserRole()`, `requireAuth()` from
  `lib/auth/server-auth.ts`.
- Route protection is layered: `proxy.ts` (Next 16's middleware file) → server-side
  `requireAuth` in the portal layout → client guards (`PortalRoleGuard`,
  `SubUserGuard`, `EmployeeRouteGuard`) for deep links.

---

## Code style

- Prettier is the formatter **and** an ESLint error (`prettier/prettier`): double quotes,
  semicolons, 2-space indent, `printWidth: 100`, `trailingComma: "es5"`, always-parens
  arrows. Run `npm run format` before committing.
- `@typescript-eslint/no-explicit-any` is a warning, not an error — don't add new `any`;
  prefer `unknown` + a narrow cast, which is the pattern used for axios errors.
- Unused vars must be prefixed `_`.
- `react-hooks/rules-of-hooks` is an **error**, `exhaustive-deps` a warning: no hooks after
  an early return / inside a condition; stabilize callbacks with `useCallback` and derived
  data with `useMemo` before adding them to a dep array.
- Comments in this codebase explain **why** (usually citing the bug or spec clause a rule
  came from). Match that; skip comments that restate the code.
- Use `cn()` from `@/lib/tailwindUtils/utils` to merge class names.
- Icons: `lucide-react` directly, or the curated re-export at `@/lib/icons/icons` — both
  are in use; prefer whichever the neighbouring file uses.
- No `console.*` — use `logger` from `@/logger/logger`.

### Styling

- **Semantic tokens only**: `bg-background`, `text-foreground`, `bg-card`, `text-muted-foreground`,
  `border-border`, `bg-primary`, `text-destructive`, `bg-success/warning/info`, `bg-sidebar*`.
  Hard-coded hex or `bg-orange-500` breaks tenant branding — `lib/branding/apply-branding.ts`
  re-writes the CSS custom properties at runtime from the tenant's config.
- Radii come from `--radius` (`rounded-[var(--radius)]`, `rounded-md`, `rounded-pill`).
- Tailwind v4 has no config file. New design tokens are added to `:root` **and** `.dark`
  **and** `.ocean` in `app/globals.css`, then exposed under `@theme inline`.

### Accessibility

- Every icon-only control needs `aria-label` (118 in use) or an `sr-only` label.
- Dialogs/sheets come from Radix (`components/ui/dialog.tsx`, `alertDialog/`) — keep
  `DialogTitle`/`DialogDescription` so the focus trap announces correctly.
- Don't strip the focus ring: primitives ship `focus-visible:ring-ring/50 ring-[3px]`.
- Tables: real `<th scope>`, and an explicit empty state (`emptyMessage`), not a blank body.
- Form errors must be tied to the field via the `Form*` components, not a floating `<p>`.

### Responsiveness & RTL

- **Logical properties everywhere** — `text-start`/`text-end`, `ms-*`/`me-*`/`ps-*`/`pe-*`,
  `start-0`/`end-0`, `marginInlineStart`. `text-left`/`ml-*` break Urdu and Arabic, which
  render RTL via `dir` on `<html>` (`app/[locale]/layout.tsx`).
- Numbers, currency, phone numbers, IDs and coordinates get `dir="ltr"` and
  `tabular-nums` so they don't mirror inside an RTL paragraph (118 / 98 usages).
- Mobile-first breakpoints (`sm:` 640 → `2xl:` 1536). For JS-side decisions use
  `useIsMobile()` / `useResponsive()` / `useBreakpoint()` from `hooks/use-mobile.ts` —
  they're SSR-safe; raw `window.innerWidth` is not.
- Tables wrap in `<ScrollArea>` + `<ScrollBar orientation="horizontal">` (see
  `components/shared/data-table.tsx`) rather than shrinking columns.

### i18n

- **No user-visible string is hard-coded.** `const t = useTranslations("vendor.deliveryAreas")`
  in client components; `getTranslations({ locale, namespace })` in server components.
- A key added to `i18n/messages/en/<ns>.ts` must be added to `ur/` **and** `ar/` in the
  same commit. Each locale exports its own type, so a missing key compiles fine and blows
  up at runtime on an Urdu/Arabic screen. Several
  `__tests__/unit/*-i18n-parity.test.ts` suites enforce parity per namespace — extend the
  matching one when you add a namespace.

---

## Known gotchas & traps

1. **`npm run lint` currently fails on a clean tree** — 65 errors (63 `prettier/prettier`
   - 2 real ones). `npm run format` clears the 63. Judge your change by _new_ errors, not
     a zero exit code.
2. **`// eslint-disable-next-line @next/next/…` comments are errors.** The Next ESLint
   plugin is not wired into `eslint.config.js` and `eslint-config-next` isn't installed,
   so ESLint reports _"Definition for rule was not found"_. Two survive in
   `admin/vendors/[id]/page.tsx` and `track/[token]/page.tsx`. Don't add more.
3. **`.eslintrc.json` is dead weight** — ESLint 9 uses `eslint.config.js`; the legacy file
   extends configs that aren't installed. Edit the flat config only.
4. **`jest.config.ts` maps CSS imports to `<rootDir>/__mocks__/styleMock.ts`, which does
   not exist.** The first test that imports a stylesheet will fail on a missing module —
   create the mock when that happens.
5. **Vitest is not the unit-test runner.** `vitest.config.ts` only drives the Storybook
   addon (browser mode, Playwright). Unit tests are Jest, under `__tests__/`.
6. **No `type-check` script** — run `npx tsc --noEmit`. `next build` also fails on type
   errors (`typescript.ignoreBuildErrors: false`), so keep it clean.
7. **`proxy.ts`, not `middleware.ts`** (Next 16 rename). Its route regexes only match
   `(en|ur)` — **`ar` routes bypass every auth redirect in it**. If you add a locale-gated
   route, fix the regex or rely on the server-side `requireAuth` in the layout.
8. **`next/image` silently renders nothing for a host missing from
   `next.config.mjs → images.remotePatterns`.** A blank image looks identical to "no image
   uploaded". The API host is derived from `NEXT_PUBLIC_API_BASE_URL`; adding a new upload
   host means editing that list.
9. **`providers/theme-provider.tsx` is a pass-through, deliberately.** next-themes' SSR
   script crashes React 19.2's client renderer. Theming is CSS custom properties applied
   by `applyBranding()`. Don't re-mount `NextThemesProvider`.
10. **The README is partly stale.** It says the tenant goes out as `X-Tenant-ID`; the code
    sends `x-subdomain`. Trust `lib/axios/axios-instance.ts`.
11. **The app shell is desktop-first**: `components/layout/app-shell.tsx` hard-codes a
    fixed 260px sidebar with `marginInlineStart` on the main column and no mobile
    breakpoint. New pages should still be responsive internally; don't assume the shell
    collapses for you.
12. **Two toast systems exist.** `sonner` is the live one (`<Toaster />` in
    `providers/providers.tsx`). `hooks/use-toast.ts` + `components/ui/toaster.tsx` are
    unused boilerplate — don't wire them up.
13. **`hooks/use-auth.ts` polls cookies on a 2 s interval.** Prefer `useCurrentUser()` /
    `useCurrentActor()` for new code, and don't add more polling loops.
14. **`package.json` pins many deps to `"latest"`** (React Query, axios, RHF, Redux…).
    A fresh `npm install` can move majors — check `package-lock.json` before blaming code.
15. Backend must be running on `http://localhost:7001` (`NEXT_PUBLIC_API_BASE_URL`), or
    every screen shows its error state.
