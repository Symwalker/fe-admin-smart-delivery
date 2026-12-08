// Maps tenant branding config to CSS custom properties on :root.
// Called from TenantContext whenever branding changes.
// Guards against SSR (document is undefined on the server).

import type { TenantBranding } from "@/contexts/tenant-context";

/** Maps dot-notation color keys from the branding API to CSS var names */
const COLOR_VAR_MAP: Record<string, string[]> = {
  "brand.primary": ["--primary"],
  "brand.onPrimary": ["--primary-foreground"],
  bg: ["--background"],
  surface: ["--card", "--popover"],
  ink: ["--foreground"],
  sidebarBg: ["--sidebar"],
  sidebarFg: ["--sidebar-foreground"],
  sidebarActive: ["--sidebar-primary"],
  muted: ["--muted-foreground"],
  border: ["--border", "--input"],
  "semantic.danger": ["--destructive"],
  "semantic.success": ["--success"],
  "semantic.warning": ["--warning"],
  "semantic.info": ["--info"],
  "semantic.accent": ["--accent"],
};

/** Converts a hex or rgb value from the API into a CSS value */
function toCssValue(value: string): string {
  return value.trim();
}

/**
 * Converts a px string like "16px" or a plain number like 16 to a rem string
 * like "1rem". The branding API may return radii as raw numbers rather than
 * "Npx" strings, so we coerce to string first.
 */
function pxToRem(value: string | number): string {
  const str = typeof value === "number" ? `${value}px` : String(value).trim();
  const match = /^(\d+(?:\.\d+)?)px$/.exec(str);
  if (match) {
    return `${parseFloat(match[1]) / 16}rem`;
  }
  return str;
}

/** Resolves a nested key like "brand.primary" from a flat or nested object */
function resolveDotKey(obj: Record<string, unknown>, dotKey: string): string | undefined {
  const parts = dotKey.split(".");
  let current: unknown = obj;
  for (const part of parts) {
    if (current == null || typeof current !== "object") return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  return typeof current === "string" ? current : undefined;
}

export function applyBranding(branding: TenantBranding): void {
  if (typeof document === "undefined") return;

  const root = document.documentElement;
  const colors = branding.colors as Record<string, unknown> | null | undefined;

  if (colors) {
    for (const [dotKey, cssVars] of Object.entries(COLOR_VAR_MAP)) {
      const value = resolveDotKey(colors as Record<string, unknown>, dotKey);
      if (value) {
        const cssValue = toCssValue(value);
        for (const cssVar of cssVars) {
          root.style.setProperty(cssVar, cssValue);
        }
      }
    }
  }

  const radii = branding.radii;
  if (radii?.card != null) {
    root.style.setProperty("--radius", pxToRem(radii.card));
  }
  if (radii?.pill != null) {
    root.style.setProperty("--radius-pill", pxToRem(radii.pill));
  }

  if (branding.fonts?.primary) {
    root.style.setProperty("--font-urbanist", branding.fonts.primary);
  }
}
