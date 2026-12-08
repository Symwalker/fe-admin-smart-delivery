import { NextResponse } from "next/server";
import pkg from "@/package.json";

// Liveness only: "is this Next server answering?". It deliberately does NOT touch
// foodgo-backend — a backend outage must not get the admin pod restarted by an
// orchestrator. Dependency checks live in ./ready/route.ts.
//
// proxy.ts's matcher already excludes /api, so this bypasses next-intl and the
// auth redirects. Network diagnostics (components/shared/network-error.tsx) HEADs it.

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" } as const;

export function GET() {
  return NextResponse.json(
    {
      status: "ok",
      service: "foodgo-admin",
      version: pkg.version,
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    },
    { headers: NO_STORE }
  );
}

export function HEAD() {
  return new NextResponse(null, { status: 200, headers: NO_STORE });
}
