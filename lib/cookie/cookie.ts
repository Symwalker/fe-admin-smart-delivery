import Cookies from "js-cookie";
import { UserModuleUser } from "@/app/[locale]/users/types/user";

const TOKEN_KEY = "auth_token";

// Determine if we're in production (HTTPS)
const isProduction = typeof window !== "undefined" && window.location.protocol === "https:";

// Secure cookie options for production
const SECURE_COOKIE_OPTIONS: Cookies.CookieAttributes = {
  expires: 7, // 7 days
  path: "/",
  secure: isProduction, // Only send over HTTPS in production
  sameSite: "strict", // Protect against CSRF attacks
};

// Options for auth token (more restrictive)
const TOKEN_COOKIE_OPTIONS: Cookies.CookieAttributes = {
  ...SECURE_COOKIE_OPTIONS,
  sameSite: "strict",
};

// Options for user info cookies (can be slightly less restrictive for SSR)
const USER_COOKIE_OPTIONS: Cookies.CookieAttributes = {
  ...SECURE_COOKIE_OPTIONS,
  sameSite: "lax", // Allow top-level navigations
};

type AuthResetListener = () => void;
const authResetListeners: AuthResetListener[] = [];

export const onAuthReset = (listener: AuthResetListener): void => {
  authResetListeners.push(listener);
};

export const triggerAuthReset = (): void => {
  authResetListeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // ignore listener errors
    }
  });
};

export const getToken = (): string | undefined => {
  if (typeof window === "undefined") return undefined;
  return Cookies.get(TOKEN_KEY);
};

export const setToken = (token?: string | null): void => {
  // Guard against storing an absent/invalid token — the backend's Phase-1 login
  // returns no JWT, so a naive setToken(undefined) would persist the literal
  // string "undefined" and every request would send `Bearer undefined` → 401.
  if (!token || token === "undefined" || token === "null") return;
  const oldToken = typeof window !== "undefined" ? Cookies.get(TOKEN_KEY) : undefined;
  if (oldToken && oldToken !== token) {
    triggerAuthReset();
  }
  Cookies.set(TOKEN_KEY, token, TOKEN_COOKIE_OPTIONS);
};

export const removeToken = (): void => {
  triggerAuthReset();
  Cookies.remove(TOKEN_KEY, { path: "/" });
};

// ── Dev-actor id (Phase-1 auth) ────────────────────────────────────────────
// The backend authenticates the web via `x-dev-actor-id` (the logged-in User id)
// when there's no JWT — same scheme the mobile app + admin dev bypass use. We
// store the actual signed-in user's id here on login so EVERY account (each
// vendor, each admin) acts as itself, instead of a single hardcoded env actor.
const ACTOR_ID_KEY = "auth_actor_id";

export const getActorId = (): string | undefined => {
  if (typeof window === "undefined") return undefined;
  return Cookies.get(ACTOR_ID_KEY);
};

export const setActorId = (id?: string | null): void => {
  if (!id) return;
  Cookies.set(ACTOR_ID_KEY, id, TOKEN_COOKIE_OPTIONS);
};

export const removeActorId = (): void => {
  Cookies.remove(ACTOR_ID_KEY, { path: "/" });
};

const AUTH_COOKIES = {
  userId: "user_id",
  userName: "user_name",
  userEmail: "user_email",
  userAvatar: "user_avatar",
  userRole: "user_role",
  authToken: "auth_token",
  actorId: ACTOR_ID_KEY,
} as const;

export type AuthCookies = typeof AUTH_COOKIES;

/**
 * Sets user information in cookies for client-side hydration and SSR.
 * This allows the app to display user info before Redux state is hydrated.
 */
export const setUserCookies = (
  user: Partial<UserModuleUser> & { id?: string; role?: string }
): void => {
  const id = user._id || user.id;
  if (id) {
    Cookies.set(AUTH_COOKIES.userId, id, USER_COOKIE_OPTIONS);
  }
  if (user.name) {
    Cookies.set(AUTH_COOKIES.userName, user.name, USER_COOKIE_OPTIONS);
  }
  if (user.email) {
    Cookies.set(AUTH_COOKIES.userEmail, user.email, USER_COOKIE_OPTIONS);
  }
  if (user.avatar) {
    Cookies.set(AUTH_COOKIES.userAvatar, user.avatar, USER_COOKIE_OPTIONS);
  }
  if (user.role) {
    Cookies.set(AUTH_COOKIES.userRole, user.role, USER_COOKIE_OPTIONS);
  }
};

/**
 * Reads a minimal Partial<UserModuleUser> from cookies for client-side fallback.
 * Useful for displaying user info before Redux hydration completes.
 */
export const getUserFromCookies = ():
  (Partial<UserModuleUser> & { id?: string; role?: string }) | null => {
  if (typeof window === "undefined") return null;

  const { userEmail, userId, userName, userAvatar, userRole } = AUTH_COOKIES;
  const email = Cookies.get(userEmail);
  if (!email) return null;

  const id = Cookies.get(userId) || undefined;

  return {
    _id: id,
    id: id,
    name: Cookies.get(userName) || undefined,
    email,
    avatar: Cookies.get(userAvatar) || undefined,
    role: Cookies.get(userRole) || undefined,
  } as Partial<UserModuleUser> & { id?: string; role?: string };
};

/**
 * Removes all authentication-related cookies.
 * Should be called on logout to ensure complete cleanup.
 */
export const removeAuthCookies = (): void => {
  triggerAuthReset();
  Object.values(AUTH_COOKIES).forEach((cookieName) => {
    Cookies.remove(cookieName, { path: "/" });
  });
};

/**
 * Checks if the user has a valid authentication token cookie.
 * Useful for quick auth checks without Redux state.
 */
export const hasAuthToken = (): boolean => {
  return !!getToken();
};
