"use client";

// Navigation tabs between the Team (members) and Shifts config pages.
// Uses next-intl's locale-aware Link so the active locale prefix is preserved.

import { useParams } from "next/navigation";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/tailwindUtils/utils";

type TeamTab = "members" | "shifts";

export function TeamTabs({ active }: { active: TeamTab }) {
  const t = useTranslations("vendor.team.tabs");
  const params = useParams();
  const locale = (params?.locale as string) ?? "en";

  const tabs: { key: TeamTab; href: string }[] = [
    { key: "members", href: `/${locale}/vendor/team` },
    { key: "shifts", href: `/${locale}/vendor/team/shifts` },
  ];

  return (
    <div className="flex items-center gap-1 border-b border-border">
      {tabs.map((tab) => {
        const isActive = tab.key === active;
        return (
          <Link
            key={tab.key}
            href={tab.href}
            className={cn(
              "px-4 py-2 text-sm font-medium -mb-px border-b-2 transition-colors",
              isActive
                ? "border-primary text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground"
            )}
          >
            {t(tab.key)}
          </Link>
        );
      })}
    </div>
  );
}
