import type { NextConfig } from "next";

const isProd = process.env.NODE_ENV === "production";

/** Security headers for every response. */
const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" }, // no clickjacking via iframes
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "X-DNS-Prefetch-Control", value: "on" },
  ...(isProd ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" }] : []),
];

const nextConfig: NextConfig = {
  poweredByHeader: false, // don't advertise the framework
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // Admin no-store / noindex headers are added by src/proxy.ts ONLY for signed-in admin responses,
      // so strangers probing /admin get a response identical to any unknown URL.
    ];
  },
  cacheComponents: true,
  experimental: {
    // Tailwind CSS is small (~25 KB): inlining it removes the render-blocking stylesheet requests
    // (faster First Contentful Paint / LCP, especially on mobile).
    inlineCss: true,
  },
  images: {
    // Blog covers and project screenshots uploaded from the admin panel.
    remotePatterns: [{ protocol: "https", hostname: "res.cloudinary.com" }],
  },
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
