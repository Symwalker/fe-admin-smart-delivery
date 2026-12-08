import { cookies } from "next/headers";

const TOKEN_KEY = "auth_token";
const ACTOR_ID_KEY = "auth_actor_id";

/**
 * Server-side function to get auth token from cookies.
 * Used in layouts/pages for route protection via redirect().
 */
export async function getServerToken(): Promise<string | null> {
  const cookieStore = await cookies();
  return cookieStore.get(TOKEN_KEY)?.value ?? null;
}

/**
 * Server-side function to get actor ID from cookies.
 * Used for identifying the current user in server components.
 */
export async function getServerActorId(): Promise<string | null> {
  const cookieStore = await cookies();
  return cookieStore.get(ACTOR_ID_KEY)?.value ?? null;
}

/**
 * Server-side function to decode role from token or cookie.
 */
export async function getServerUserRole(): Promise<string | null> {
  const cookieStore = await cookies();
  const roleCookie = cookieStore.get("user_role")?.value;
  if (roleCookie) return roleCookie;

  const token = cookieStore.get(TOKEN_KEY)?.value;
  if (!token) return null;

  try {
    const parts = token.split(".");
    if (parts.length === 3) {
      const payload = JSON.parse(Buffer.from(parts[1], "base64").toString("utf-8"));
      return payload.role ?? null;
    }
  } catch (_e) {
    // Non-fatal payload parse failure
  }
  return null;
}

/**
 * Server-side authentication check.
 * Returns true if user is authenticated, false otherwise.
 */
export async function isAuthenticated(): Promise<boolean> {
  const token = await getServerToken();
  const actorId = await getServerActorId();
  return !!token || !!actorId;
}

/**
 * Server-side check to ensure user is authenticated and carries an allowed role.
 * Throws redirect if not authenticated or role mismatch.
 */
export async function requireAuth(locale: string = "en", allowedRoles?: string[]): Promise<void> {
  const authenticated = await isAuthenticated();
  const { redirect } = await import("next/navigation");

  if (!authenticated) {
    redirect(`/${locale}/login`);
    return;
  }

  if (allowedRoles && allowedRoles.length > 0) {
    const role = await getServerUserRole();
    if (role && !allowedRoles.includes(role)) {
      redirect(`/${locale}/login`);
    }
  }
}
