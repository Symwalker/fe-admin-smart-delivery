import type { ReactNode } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { requireAuth } from "@/lib/auth/server-auth";

type Props = {
  children: ReactNode;
  params: Promise<{ locale: string }>;
};

export default async function AdminLayout({ children, params }: Props) {
  const { locale } = await params;

  // Protect this route - redirect to login if not authenticated as admin
  await requireAuth(locale, ["admin", "employee", "super_admin"]);

  return <AppShell locale={locale}>{children}</AppShell>;
}
