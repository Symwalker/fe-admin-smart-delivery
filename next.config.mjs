import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./i18n/request.ts");


// ─── Image hosts allowed by next/image ───────────────────────────────────────
//
// next/image REFUSES any host not listed here and renders nothing — no console
// error in production, just a blank box. That is how every KYC document, vendor
// logo and profile photo went missing after the API moved to api.foodgo.com.pk:
// the list still named the RETIRED host (**.360xpertsolutions.com) and nobody
// noticed, because a missing image looks the same as "no image uploaded".
//
// So the current API host is DERIVED from the same env var the app calls, not
// hand-maintained. Move the API and the allowlist follows automatically.
const apiHost = (() => {
  const raw = process.env.NEXT_PUBLIC_API_BASE_URL || "";
  try { return new URL(raw).hostname; } catch { return null; }
})();

const uploadHosts = [
  // Derived from the configured API base — the host that serves /uploads/*.
  ...(apiHost ? [{ protocol: "https", hostname: apiHost, pathname: "/**" },
                 { protocol: "http",  hostname: apiHost, pathname: "/**" }] : []),
  // Explicit fallbacks so a missing/blank env var can never blank the images.
  { protocol: "https", hostname: "api.foodgo.com.pk", pathname: "/**" },
  // The private bucket the /uploads/* route 302-redirects to. next/image follows
  // the redirect, so the final host must be permitted too.
  { protocol: "https", hostname: "*.s3.us-east-1.amazonaws.com", pathname: "/**" },
  { protocol: "https", hostname: "*.s3.amazonaws.com", pathname: "/**" },
  // Retired host — kept ONLY so historical rows that still hold absolute URLs
  // on it keep rendering until the backend rewrites them at read time.
  { protocol: "https", hostname: "**.360xpertsolutions.com", pathname: "/**" },
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  typescript: {
    ignoreBuildErrors: false,
  },
  // MapLibre GL ships browser-only code; exclude it from server-side bundling.
  serverExternalPackages: ["maplibre-gl"],
  webpack(config) {
    // maplibre-gl uses ES module syntax with .js extensions — mark as external
    // on the server bundle and let the client bundle handle it normally.
    config.resolve.alias = {
      ...config.resolve.alias,
    };
    return config;
  },
  images: {
    unoptimized: false,
    remotePatterns: [
      ...uploadHosts,
      {
        protocol: "https",
        hostname: "images.unsplash.com",
        port: "",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "res.cloudinary.com",
        port: "",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "avatars.githubusercontent.com",
        port: "",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "lh3.googleusercontent.com",
        port: "",
        pathname: "/**",
      },
      // Self-hosted uploads served by the backend (KYC docs, onboarding docs,
      // go-online selfies, chat media). Without this, next/image refused to load
      // them and the onboarding-review page + selfies card showed blank images.
      // `**.` covers api-foodgo… and any tenant subdomain (multi-tenant).
      {
        protocol: "https",
        hostname: "**.360xpertsolutions.com",
        pathname: "/**",
      },
      {
        protocol: "http",
        hostname: "localhost",
        pathname: "/**",
      },
    ],
  },
  // ✅ ADD THIS: Fixes Google OAuth popup communication
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          {
            key: "Cross-Origin-Opener-Policy",
            value: "same-origin-allow-popups", // Required for OAuth popups to work
          },
          {
            key: "Cross-Origin-Embedder-Policy",
            value: "credentialless", // Recommended for security
          },
        ],
      },
    ];
  },
};

export default withNextIntl(nextConfig);
