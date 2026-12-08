import axios from "axios";
import { getToken } from "@/lib/cookie/cookie";

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL ||
  "https://next-boiler-backend-jffr-611rh8w6g.vercel.app/api/";

export const axiosInstance = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true, // Enable sending cookies with cross-origin requests
  headers: {
    "Content-Type": "application/json",
  },
});

// Resolve the currently-selected tenant subdomain. Read from localStorage
// (set by contexts/tenant-context.tsx) with fallback to env default.
// Synchronous so the interceptor doesn't introduce an async hop.
//
// Backend resolves tenant via `x-subdomain` header — matches perpetua's
// proven multi-tenant pattern (see foodgo-backend/src/multitenancy/tenantContext.js).
function getSelectedSubdomain(): string {
  if (typeof window !== "undefined") {
    const fromStorage = window.localStorage.getItem("foodgo.selectedTenantId");
    if (fromStorage) return fromStorage;
  }
  return process.env.NEXT_PUBLIC_DEFAULT_TENANT_ID ?? "foodgo";
}

axiosInstance.interceptors.request.use(
  (config) => {
    const token = getToken();
    if (token) {
      // The session JWT is the ONLY identity this client ever asserts. The
      // backend resolves WHO the user is (admin / vendor / vendor_sub) from the
      // login claims. The Phase-1 x-dev-actor-id header — and its env-actor
      // bypasses — are fully retired: a client naming its own actor is what let
      // the raw 'user' role shadow a real vendor login. No token → the request
      // goes unauthenticated and the 401 flow routes to login, as it should.
      config.headers.Authorization = `Bearer ${token}`;
    }
    // Primary header — backend looks up subdomain → tenantId
    config.headers["x-subdomain"] = getSelectedSubdomain();
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// Response interceptor to handle token expiry
axiosInstance.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      // Token expired or invalid - clear and redirect
      if (typeof window !== "undefined") {
        // Get current locale from URL
        const currentPath = window.location.pathname;
        const locale = currentPath.split("/")[1] || "en";

        // Don't redirect if already on login/signup pages or on public routes
        const publicRoutes = ["/login", "/signup", "/users", "/forgot", "/reset", "/otp"];
        const isPublicRoute = publicRoutes.some((route) => currentPath.includes(route));

        // Also don't redirect if on home page
        const isHomePage =
          currentPath === `/${locale}` ||
          currentPath === `/${locale}/` ||
          currentPath === `/${locale}/home`;

        if (!isPublicRoute && !isHomePage) {
          // Clear token and redirect to login with proper locale
          import("@/lib/cookie/cookie").then(({ removeToken, removeActorId }) => {
            removeToken();
            removeActorId();
            window.location.href = `/${locale}/login`;
          });
        }
      }
    }
    return Promise.reject(error);
  }
);
