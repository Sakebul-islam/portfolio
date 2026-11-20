import type { NextConfig } from "next";

const isProd = process.env.NODE_ENV === "production";

/**
 * Content-Security-Policy (production only — the dev server needs eval for hot reload).
 * Nonces would force every page to render per request and lose the prebuilt static shells, so this is
 * Next.js's "without nonces" policy: no third-party scripts, no requests to other sites (injected code
 * can't send data out), no plugins, frames, <base> hijacking or cross-site form posts.
 * The browser only talks to this site, plus Cloudinary's upload API from the admin.
 */
const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:", // covers on Cloudinary + images pasted into posts
  "font-src 'self' data:",
  "connect-src 'self' https://api.cloudinary.com",
  "media-src 'self' https://res.cloudinary.com",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "frame-src 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "upgrade-insecure-requests",
].join("; ");

/** Security headers for every response. */
const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" }, // no clickjacking via iframes
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "X-Permitted-Cross-Domain-Policies", value: "none" },
  { key: "X-DNS-Prefetch-Control", value: "on" },
  ...(isProd
    ? [
        { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
        { key: "Content-Security-Policy", value: csp },
      ]
    : []),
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
    // Only YOUR Cloudinary account (when CLOUDINARY_CLOUD_NAME is set), so others can't use this site's optimizer.
    remotePatterns: [
      {
        protocol: "https",
        hostname: "res.cloudinary.com",
        ...(process.env.CLOUDINARY_CLOUD_NAME ? { pathname: `/${process.env.CLOUDINARY_CLOUD_NAME}/**` } : {}),
      },
    ],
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
