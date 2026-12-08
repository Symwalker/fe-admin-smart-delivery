import { AppShell } from "@/components/layout/app-shell";
import { SupportContent } from "./support-content";

type Props = {
  params: Promise<{ locale: string }>;
};

export default async function SupportPage({ params }: Props) {
  const { locale } = await params;

  return (
    <AppShell locale={locale}>
      <SupportContent />
    </AppShell>
  );
}
