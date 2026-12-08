"use client";
import Image from "next/image";
import { type PropsWithChildren } from "react";
import { useTranslations } from "next-intl";
import { usePathname } from "next/navigation";
import { MapPinned, PackageCheck, Wallet } from "lucide-react";
import { tenantTodayYmd } from "@/lib/dates/tenant-time";

// Brand panel + form column. Colours come only from theme tokens (bg-primary,
// text-primary-foreground…) so a tenant's applyBranding() re-skins this page too —
// the old panel was a fixed stock image that ignored tenant branding. The logo is
// the official FoodGo logo with no background plate, in the variant that reads on
// the surface behind it: all-white (public/foodgo-logo-white.svg) on the orange
// bg-primary panel, all-orange (public/foodgo-logo-orange.svg) on the light form
// column. The sidebar variant (white runner, orange wordmark) would half-vanish on
// either. The signup page alone shows the "FOODGO" wordmark in near-black
// (public/foodgo-logo-signup-{white,orange}.svg) — a product call for that page.
// All are vector (from the designer's public/food1.svg), served `unoptimized`:
// the old 250×54 PNGs blurred at h-14 on any high-DPI screen.
export default function AuthLayout({ children }: PropsWithChildren) {
  const t = useTranslations("auth.brandPanel");
  const isSignup = /\/signup(\/|$)/.test(usePathname() ?? "");
  const panelLogo = isSignup ? "/foodgo-logo-signup-white.svg" : "/foodgo-logo-white.svg";
  const formLogo = isSignup ? "/foodgo-logo-signup-orange.svg" : "/foodgo-logo-orange.svg";

  const features = [
    { Icon: PackageCheck, label: t("featureOrders") },
    { Icon: MapPinned, label: t("featureRiders") },
    { Icon: Wallet, label: t("featureSettlements") },
  ];

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-background">
      {/* Brand panel (hidden on mobile) */}
      <aside className="relative hidden md:flex md:w-1/2 lg:w-[55%] flex-col justify-between overflow-hidden bg-primary text-primary-foreground p-10 lg:p-14">
        {/* Decorative rings */}
        <div className="pointer-events-none absolute -top-32 -end-32 h-96 w-96 rounded-full border-[48px] border-primary-foreground/10" />
        <div className="pointer-events-none absolute -bottom-40 -start-24 h-[28rem] w-[28rem] rounded-full bg-primary-foreground/5" />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-br from-transparent via-transparent to-black/20" />

        <div className="relative">
          <Image
            src={panelLogo}
            alt="FoodGo"
            width={250}
            height={54}
            priority
            unoptimized
            className="h-14 w-auto"
          />
        </div>

        <div className="relative max-w-lg space-y-6">
          <h2 className="text-3xl lg:text-5xl font-bold leading-tight">{t("headline")}</h2>
          <p className="text-base lg:text-lg text-primary-foreground/80">{t("subtitle")}</p>
          <ul className="space-y-3 pt-2">
            {features.map(({ Icon, label }) => (
              <li key={label} className="flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary-foreground/15 backdrop-blur-sm">
                  <Icon className="h-5 w-5" />
                </span>
                <span className="text-sm lg:text-base font-medium">{label}</span>
              </li>
            ))}
          </ul>
        </div>

        <p className="relative text-xs text-primary-foreground/60 tabular-nums">
          © {tenantTodayYmd().slice(0, 4)}
        </p>
      </aside>

      {/* Auth form */}
      <main className="flex flex-1 items-center justify-center p-4 sm:p-8 min-h-screen">
        <div className="w-full max-w-md space-y-6">
          {/* Mobile-only logo — the brand panel carries it on larger screens */}
          <div className="flex justify-center md:hidden">
            <Image
              src={formLogo}
              alt="FoodGo"
              width={250}
              height={54}
              priority
              unoptimized
              className="h-12 w-auto"
            />
          </div>
          {children}
        </div>
      </main>
    </div>
  );
}
