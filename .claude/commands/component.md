---
description: Scaffold a new component following this project's exact folder, typing, styling, i18n and data-fetching conventions
argument-hint: "<ComponentName> [where it goes / what it does]"
allowed-tools: Read, Write, Edit, Grep, Glob, Bash(npx tsc:*), Bash(npx eslint:*), Bash(npx prettier:*), Bash(ls:*), Bash(find:*)
---

# New component

Create: $ARGUMENTS

Match this repo's conventions exactly (FoodGo Admin — Next.js 16 App Router, React 19,
Tailwind v4 semantic tokens, next-intl en/ur/ar, React Query + axios).

## 1. Decide placement — ask only if genuinely ambiguous

| Kind                                     | Location                                          |
| ---------------------------------------- | ------------------------------------------------- |
| Used by one feature                      | `app/[locale]/<portal>/<feature>/components/`     |
| Used by 2+ features                      | `components/shared/`                              |
| Generic design-system primitive (shadcn) | `components/ui/` — prefer `npx shadcn@latest add` |
| App chrome (sidebar, topbar, guard)      | `components/layout/`                              |
| Field for the schema-driven form engine  | `components/form/fields/`                         |

File name is **kebab-case** (`rider-payout-card.tsx`), component name PascalCase.
Feature-local types go in that feature's `types/` folder; a type shared by 2+ features
goes next to the hook that returns it.

**Before writing anything**, grep `components/ui/` and `components/shared/` for an
existing component that already does this (data-table, pagination-section, alert-modal,
popup-modal, searchable-select, multi-select, image-upload-field, loader,
data-table-skeleton, table-search-input, filter-wrapper, base-grid, heading, page-head…).
Compose it rather than rebuilding it. Also read one nearby sibling component and mirror
its shape.

## 2. Write it to this shape

```tsx
"use client"; // first line, only if it uses hooks / state / context / browser APIs

// Why this exists — the spec clause or bug it answers. This codebase comments
// intent, not mechanics. Skip the comment if the name already says it.

import { useTranslations } from "next-intl";
import { AlertCircle } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/tailwindUtils/utils";

interface RiderPayoutCardProps {
  riderId: string;
  className?: string;
}

export function RiderPayoutCard({ riderId, className }: RiderPayoutCardProps) {
  const t = useTranslations("admin.riderPayout");
  const { data, isLoading, isError } = useRiderPayout(riderId);

  return (
    <Card className={cn("gap-0 py-0", className)}>
      <CardHeader className="px-5 py-4 border-b border-border">
        <CardTitle className="text-sm font-semibold">{t("title")}</CardTitle>
      </CardHeader>
      <CardContent className="p-5">
        {isLoading ? (
          <Skeleton className="h-8 w-full" />
        ) : isError ? (
          <div className="flex items-center gap-2 text-sm text-destructive">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {t("error")}
          </div>
        ) : !data ? (
          <p className="text-sm text-muted-foreground">{t("empty")}</p>
        ) : (
          <p className="text-sm tabular-nums" dir="ltr">
            {formatMoney(data.amount)}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
```

Non-negotiables:

- **Named export** for components under `components/`; `export default` only for
  `page.tsx` / `layout.tsx` (and match the sibling file if it differs).
- Props: `interface <Name>Props` above the component, destructured in the signature.
  Accept an optional `className` and merge it with `cn()` for anything reusable.
- **Semantic Tailwind tokens only** — `bg-card`, `text-foreground`, `text-muted-foreground`,
  `border-border`, `bg-primary`, `text-destructive`, `bg-success|warning|info`. Never a raw
  hex or a palette colour: tenant branding rewrites the CSS variables at runtime.
- **Logical directions** — `text-start|end`, `ms-*|me-*`, `ps-*|pe-*`, `start-*|end-*`.
  Never `text-left`, `ml-*`, `left-*`. Numbers/money/IDs get `dir="ltr"` + `tabular-nums`.
- Mobile-first: add `sm:`/`md:`/`lg:` variants; no fixed pixel widths. Wide tables go in
  `<ScrollArea>` + horizontal `<ScrollBar>`.
- **Every string comes from `t(...)`** — `useTranslations("<ns>.<sub>")` in client
  components, `getTranslations({ locale, namespace })` in server components.
- All four states when it reads data: loading (`<Skeleton>` shaped like the real content),
  error, empty, data.
- Accessibility: `aria-label` on icon-only buttons, `alt` on images, `DialogTitle` in
  dialogs, keep the primitives' `focus-visible` rings, real `<th scope>` in tables.

## 3. Data, if it needs any

Never call `fetch`/`axios` directly. Add or reuse a hook in `hooks/use-<domain>.ts`:

```ts
export const RIDER_PAYOUT_KEY = "rider-payout" as const;

export function useRiderPayout(riderId: string) {
  return useQuery({
    queryKey: [RIDER_PAYOUT_KEY, riderId],
    queryFn: async () => {
      const r = await axiosInstance.get<{ success: boolean; data: RiderPayout }>(
        `/api/v1/admin/riders/${riderId}/payout`
      );
      return r.data.data;
    },
    enabled: !!riderId,
  });
}
```

Mutations: `useMutation` + `queryClient.invalidateQueries` for **every** affected key
(list and detail), `mutation.isPending` for disabled/spinner state, and errors surfaced
through `serverErrorCode` / `serverErrorMessage` from `lib/axios/server-error.ts` into
`toast.error(...)` (`sonner`). For live data, invalidate from the `getSocketIO()`
singleton's events — never open a new socket.

Browser-only libraries (Leaflet, MapLibre) load through a `"use client"` wrapper using
`next/dynamic` with `ssr: false` and a `<Skeleton>` fallback — copy
`app/[locale]/admin/areas/map/MapWrapper.tsx`.

## 4. Translations — all three locales, same change

Add the keys to `i18n/messages/en/<ns>.ts` **and** `ur/<ns>.ts` **and** `ar/<ns>.ts`.
Each locale exports its own type, so a missing key compiles cleanly and throws at runtime
on an Urdu or Arabic screen. If a `__tests__/unit/*-i18n-parity.test.ts` covers that
namespace, make sure it still passes; if you introduce a new namespace, extend the closest
parity test.

## 5. Finish

```bash
npx prettier --write <new files>
npx eslint <new files>      # must be clean — the repo-wide run has pre-existing failures
npx tsc --noEmit
```

Then report: the files created, where the component is wired in (or the exact import line
to add), and the i18n keys added per locale. Don't add a Storybook story unless asked —
only three primitives have them.
