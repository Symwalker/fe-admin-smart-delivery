"use client";

import Image from "next/image";
import { useState } from "react";
import { useTenant } from "@/contexts/tenant-context";
import { cn } from "@/lib/tailwindUtils/utils";

type LogoVariant = "light" | "dark" | "mark";

interface TenantLogoProps {
  variant?: LogoVariant;
  className?: string;
  /** Width in px for the Image element — required for next/image */
  width?: number;
  /** Height in px for the Image element — required for next/image */
  height?: number;
}

// Fallback mark — the runner from the official FoodGo logo (public/foodgo-mark.svg, vector).
function FallbackMark({ className }: { className?: string }) {
  return (
    <Image
      src="/foodgo-mark.svg"
      unoptimized
      alt="FoodGo"
      width={32}
      height={32}
      className={cn("object-contain", className)}
    />
  );
}

// Fallback logotype — the official FoodGo logo (public/foodgo-logo-sidebar.svg, vector:
// orange runner, white wordmark — the designer's public/food1.svg colours). The white
// wordmark is only legible on a dark surface — the sidebars are bg-sidebar.
function FallbackLogotype({
  className,
  width,
  height,
}: {
  className?: string;
  width: number;
  height: number;
}) {
  return (
    <Image
      src="/foodgo-logo-sidebar.svg"
      unoptimized
      alt="FoodGo"
      width={width}
      height={height}
      priority
      className={cn("object-contain object-left rtl:object-right", className)}
    />
  );
}

export function TenantLogo({
  variant = "light",
  className,
  width = 120,
  height = 32,
}: TenantLogoProps) {
  const { branding } = useTenant();
  // Fall back to the text/mark logotype if the logo URL fails to load (404,
  // dead link, unconfigured next/image domain) — not just when it's missing.
  const [errored, setErrored] = useState(false);

  if (variant === "mark") {
    const src = branding.iconUrl;
    if (!src || errored) return <FallbackMark className={cn("w-8 h-8", className)} />;
    return (
      <Image
        src={src}
        alt={branding.name}
        width={32}
        height={32}
        onError={() => setErrored(true)}
        className={cn("rounded-lg object-contain", className)}
      />
    );
  }

  const src = variant === "dark" ? (branding.logoDarkUrl ?? branding.logoUrl) : branding.logoUrl;

  if (!src || errored)
    return <FallbackLogotype className={className} width={width} height={height} />;

  return (
    <Image
      src={src}
      alt={branding.name}
      width={width}
      height={height}
      onError={() => setErrored(true)}
      className={cn("object-contain", className)}
    />
  );
}
