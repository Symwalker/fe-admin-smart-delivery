import { NextResponse } from "next/server";
import { logger } from "@/logger/logger";

// Readiness: the admin is only useful if foodgo-backend answers, so probe its
// /health/live and return 503 when it doesn't. Plain fetch rather than
// axiosInstance on purpose — that instance's interceptors read the auth cookie and
// localStorage tenant, neither of which exists server-side, and this probe must
// stay unauthenticated.

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" } as const;
const BACKEND_TIMEOUT_MS = 3_000;

type BackendCheck =
  | { status: "healthy"; latencyMs: number }
  | { status: "unhealthy"; latencyMs: number; error: string };

async function checkBackend(): Promise<BackendCheck> {
  const base = process.env.NEXT_PUBLIC_API_BASE_URL;
  const started = Date.now();
  if (!base) {
    return { status: "unhealthy", latencyMs: 0, error: "NEXT_PUBLIC_API_BASE_URL is not set" };
  }
  try {
    const res = await fetch(new URL("/health/live", base), {
      cache: "no-store",
      signal: AbortSignal.timeout(BACKEND_TIMEOUT_MS),
    });
    const latencyMs = Date.now() - started;
    if (!res.ok) return { status: "unhealthy", latencyMs, error: `HTTP ${res.status}` };
    return { status: "healthy", latencyMs };
  } catch (err: unknown) {
    const latencyMs = Date.now() - started;
    const error = err instanceof Error ? err.message : String(err);
    logger.warn({ err: error }, "health/ready: backend probe failed");
    return { status: "unhealthy", latencyMs, error };
  }
}

export async function GET() {
  const backend = await checkBackend();
  const ready = backend.status === "healthy";
  return NextResponse.json(
    {
      status: ready ? "ready" : "not_ready",
      timestamp: new Date().toISOString(),
      checks: { backend },
    },
    { status: ready ? 200 : 503, headers: NO_STORE }
  );
}
