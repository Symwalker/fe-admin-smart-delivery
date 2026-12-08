"use client";

import * as React from "react";
import type { ThemeProviderProps } from "next-themes";

/**
 * FoodGo theming is driven by **tenant CSS tokens** (lib/branding/apply-branding.ts
 * sets CSS custom properties from the tenant's branding_jsonb), not next-themes
 * light/dark switching.
 *
 * next-themes' SSR theme-detection `<script>` is rendered as a JSX element, which
 * React 19.2's client renderer rejects ("Encountered a script tag while rendering
 * React component"), crashing every page. We therefore don't mount
 * NextThemesProvider. next-themes' `useTheme()` still works for the few consumers
 * (sonner, loader, theme-toggle, network-error) — without a provider it returns
 * safe defaults rather than throwing. The default light palette comes from
 * globals.css `:root`, overridden per-tenant at runtime.
 */
export function ThemeProvider({ children }: ThemeProviderProps) {
  return <>{children}</>;
}
