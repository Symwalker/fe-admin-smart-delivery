import type { ReactNode } from "react";
import { requireAuth } from "@/lib/auth/server-auth";

type Props = {
  children: ReactNode;
  params: Promise<{ locale: string }>;
};

export default async function SocketTestLayout({ children, params }: Props) {
  const { locale } = await params;

  // Protect this route - redirect to login if not authenticated
  await requireAuth(locale);

  return <>{children}</>;
}
