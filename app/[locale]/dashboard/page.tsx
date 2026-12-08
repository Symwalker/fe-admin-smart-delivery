import { AppShell } from "@/components/layout/app-shell";
import { DashboardContent } from "./components/dashboard-content";
import { SubUserGuard } from "../vendor/components/sub-user-guard";

type Props = {
  params: Promise<{ locale: string }>;
};

export default async function DashboardPage({ params }: Props) {
  const { locale } = await params;

  // Vendor sub-users have no dashboard — the guard redirects them to the orders
  // board. Admins/owners see the dashboard normally.
  return (
    <AppShell locale={locale}>
      <SubUserGuard>
        <DashboardContent />
      </SubUserGuard>
    </AppShell>
  );
}
