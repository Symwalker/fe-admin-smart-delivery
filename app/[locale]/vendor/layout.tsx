import type { ReactNode } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { SubUserGuard } from "./components/sub-user-guard";
import { requireAuth } from "@/lib/auth/server-auth";

type Props = {
  children: ReactNode;
  params: Promise<Record<string, string>>;
};

export default async function VendorLayout({ children, params }: Props) {
  const p = await params;
  const locale = (p as { locale?: string }).locale ?? "en";

  // Protect this route - redirect to login if not authenticated as vendor
  await requireAuth(locale, ["vendor", "vendor_sub"]);

  // SubUserGuard (client) bounces vendor sub-users away from owner-only routes
  // (team / shifts / analytics). The owner-only nav links are hidden in the
  // sidebar; this is the deep-link backstop.
  return (
    <AppShell locale={locale}>
      <SubUserGuard>{children}</SubUserGuard>
    </AppShell>
  );
}
