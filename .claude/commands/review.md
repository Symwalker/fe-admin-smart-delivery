---
description: Review uncommitted changes for UI regressions, responsive/RTL breaks, missing loading & error states, hooks misuse, and prop-drilling
argument-hint: "[optional: path or feature to scope the review to]"
allowed-tools: Bash(git diff:*), Bash(git status:*), Bash(git stash list:*), Bash(npx tsc:*), Bash(npx eslint:*), Bash(npm run:*), Read, Grep, Glob
---

# Frontend review — uncommitted changes

Review the working-tree changes in this repo (FoodGo Admin — Next.js 16 App Router,
React Query, Tailwind v4, next-intl en/ur/ar). Scope: $ARGUMENTS (if empty, review
everything uncommitted).

## 1. Gather

```bash
git status --short
git diff --stat HEAD
git diff HEAD -- '*.ts' '*.tsx' '*.css'
```

Include untracked files (`git status --short` → `??`) — read them in full; they don't
show up in `git diff`. Read enough surrounding context in each touched file to judge the
change, not just the hunk.

## 2. Verify it still compiles and lints

```bash
npx tsc --noEmit
npx eslint <changed files>
```

`npm run lint` fails repo-wide on a clean tree (63 pre-existing `prettier/prettier`
errors + 2 stale `@next/next` disable comments). **Only report lint errors introduced by
these changes.** Prettier-only errors in touched files → say "run `npm run format`", don't
list them one by one.

## 3. Check each of these, in order

**UI regressions**

- Semantic tokens only: any `bg-orange-500`, `text-gray-*`, `#hex`, or `style={{color}}`
  in a changed file breaks per-tenant branding (`lib/branding/apply-branding.ts` rewrites
  the CSS variables at runtime). Must be `bg-primary` / `text-muted-foreground` /
  `border-border` / `bg-success|warning|info` / `bg-card` etc.
- Radii/spacing drift from the shared scale (`--radius`, `rounded-md`, `rounded-pill`).
- New tokens added to `:root` in `app/globals.css` but not to `.dark` **and** `.ocean`,
  or not exposed under `@theme inline`.
- Class lists merged by hand instead of `cn()` from `@/lib/tailwindUtils/utils`.
- Reimplementation of something that already exists in `components/ui/` or
  `components/shared/` (data-table, pagination-section, alert-modal, loader, skeletons,
  searchable-select, image-upload-field…).

**Responsive & RTL**

- Physical direction utilities: `text-left|right`, `ml-*|mr-*`, `pl-*|pr-*`, `left-*|right-*`,
  `rounded-l-*|r-*`. This app renders RTL for `ur` and `ar` — they must be
  `text-start|end`, `ms-*|me-*`, `ps-*|pe-*`, `start-*|end-*`.
- Numbers, money, phone numbers, IDs, coordinates rendered without `dir="ltr"` (and
  usually `tabular-nums`) — they mirror inside RTL text.
- Fixed pixel widths/heights, `w-[900px]`, or wide grids with no `sm:`/`md:`/`lg:` variant.
- Tables not wrapped in `<ScrollArea>` + horizontal `<ScrollBar>` (pattern:
  `components/shared/data-table.tsx`).
- `window.innerWidth` / `matchMedia` read directly in render instead of
  `useIsMobile()` / `useResponsive()` / `useBreakpoint()` from `hooks/use-mobile.ts`
  (SSR-unsafe → hydration mismatch).
- Remember the shell is a fixed 260px sidebar with no mobile collapse; content must still
  behave at narrow widths.

**Loading / empty / error states**

Every `useQuery` consumer needs all four branches: `isLoading` → `<Skeleton>` matching the
real layout (not a bare spinner), `isError` → a visible message using the **server's**
message via `serverErrorCode`/`serverErrorMessage` from `lib/axios/server-error.ts`,
empty → explicit empty copy, then data. Flag any that render `data.map(...)` behind a bare
`data &&`.

For mutations: is the trigger disabled on `isPending`? Is there a success toast and an
error toast (`sonner`)? Does `onSuccess` invalidate **every** affected query key — list
_and_ detail — or does a sibling screen now show stale data?

**Hooks usage**

- Hooks after an early return, inside a condition/loop/callback (`rules-of-hooks` is an
  error here).
- Missing or padded `useEffect` deps; effects that write state derived from props
  (should be computed in render or `useMemo`).
- Missing cleanup: `setInterval`, `addEventListener`, socket `.on(...)` without `.off(...)`,
  map instances not destroyed.
- New `io(...)` calls instead of the `getSocketIO()` singleton (`socket/socket.io.ts`).
- Raw `axios`/`fetch` instead of `axiosInstance` — those lose the auth + `x-subdomain`
  headers and the 401 redirect.
- Query keys inlined as literals rather than the exported `*_KEY` consts, or params not
  stripped of `undefined`/`""` before hitting the key and the request.
- New `"use client"` on a file that only awaits params / renders a child — should stay a
  Server Component; conversely, browser-only map libs must load via `next/dynamic`
  `{ ssr: false }`.

**Prop-drilling & structure**

- The same value threaded through 3+ levels → should be a context
  (`useTenant`, `useVendorBranch`, `useLayout`, `useGlobalLoading`) or a React Query hook.
- Server data passed down as props when the child could call the hook itself (the cache is
  the shared state).
- Components over ~250 lines or with 8+ props → suggest a concrete split.
- A feature-local component newly imported by a second feature → move it to
  `components/shared/`.
- Duplicated derivation logic in two screens → belongs as an exported selector next to the
  hook (pattern: `selectWalletBranch` in `hooks/use-vendor-wallet.ts`).

**i18n & a11y**

- Any user-visible literal string that isn't from `t(...)`.
- A key added to `i18n/messages/en/*` without the matching `ur/` and `ar/` entries — this
  compiles and then throws at runtime for those locales. Check the relevant
  `__tests__/unit/*-i18n-parity.test.ts`.
- Icon-only buttons without `aria-label`/`sr-only`; dialogs without `DialogTitle`;
  removed `focus-visible` rings; images without `alt`; non-semantic `<div onClick>`.

## 4. Report

Group findings under **Must fix / Should fix / Nit**. For each: `file.tsx:line`, one line
on what breaks and for whom (e.g. "mirrors on Urdu", "vendor sees stale balance after
withdrawal"), and the concrete fix. Show a diff snippet only when the fix isn't obvious
from the sentence.

End with a one-line verdict and, if anything is genuinely uncertain, say what you'd need
to check rather than guessing. If the changes are clean, say so plainly — don't invent
findings.
