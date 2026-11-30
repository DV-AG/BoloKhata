import type { NextConfig } from "next";

/**
 * Security headers applied to every route.
 * A strict nonce-based Content-Security-Policy is planned for Phase 4
 * (see docs/ROADMAP.md); it is not enabled yet.
 */
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // The microphone is the core input device; only our own origin may use it.
  { key: "Permissions-Policy", value: "microphone=(self), camera=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  // Cache Components is intentionally NOT enabled. Every screen in BoloKhata
  // shows per-user financial data that must never be served from a cache.
  // See docs/ARCHITECTURE.md, "Framework decisions".
  poweredByHeader: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
