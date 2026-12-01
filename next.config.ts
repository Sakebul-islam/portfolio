import type { NextConfig } from "next";

const isProd = process.env.NODE_ENV === "production";

/**
 * Content-Security-Policy (production only — the dev server needs eval for hot reload).
 * Nonces would force every page to render per request and lose the prebuilt static shells, so this is
 * Next.js's "without nonces" policy: no third-party scripts, no requests to other sites (injected code
 * can't send data out), no plugins, frames, <base> hijacking or cross-site form posts.
 * The browser only talks to this site, plus Cloudinary's upload API from the admin.
 */
const cspFor = ({ wasm = false, frames = "'none'" } = {}) => [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${wasm ? " 'wasm-unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:", // covers on Cloudinary + image URLs pasted into posts (https only)
  "font-src 'self' data:",
  "connect-src 'self' https://api.cloudinary.com",
  "media-src 'self' https://res.cloudinary.com",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  `frame-src ${frames}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "upgrade-insecure-requests",
].join("; ");
const csp = cspFor();
/**
 * Shared-file viewer pages (/files/<type>/<name>) also need: WebAssembly for the PDF reader's image
 * decoders, and Microsoft's Office viewer in a frame for Word / Excel / PowerPoint files.
 */
const viewerCsp = cspFor({ wasm: true, frames: "https://view.officeapps.live.com" });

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
      // Same key later in the list wins, so this replaces the policy on viewer pages only.
      ...(isProd ? [{ source: "/files/:type/:name", headers: [{ key: "Content-Security-Policy", value: viewerCsp }] }] : []),
      // Shared files can't be embedded by other websites (they open through their own viewer page).
      { source: "/files/:type/:name/raw", headers: [{ key: "Cross-Origin-Resource-Policy", value: "same-origin" }] },
      // Admin no-store / noindex headers are added by src/proxy.ts ONLY for signed-in admin responses,
      // so strangers probing /admin get a response identical to any unknown URL.
    ];
  },
  cacheComponents: true,
  // Cache profiles for site content (posts, projects, jobs, profile/settings, testimonials).
  // Every change already refreshes its cache the moment it happens — admin saves (updateTag), auto-blog
  // publishes, scheduled releases and restores (revalidateTag) — so content is kept until it CHANGES, not
  // re-read on a timer. The daily background refresh is only a safety net for a change made outside the
  // app; the 30-day expiry means a database outage keeps serving the last good copy instead of failing.
  cacheLife: {
    content: {
      stale: 300, // a browser may reuse a page for 5 minutes
      revalidate: 86_400, // background refresh at most once a day (safety net only)
      expire: 2_592_000, // keep serving the last good copy for up to 30 days if refreshing fails
    },
    // Kept as an alias: blog posts use the same rules.
    blog: { stale: 300, revalidate: 86_400, expire: 2_592_000 },
  },
  // No inlineCss: the stylesheet is ~190 KB, and inlining put it into every page's HTML several times
  // (style tag + the RSC payload) — 1+ MB pages that Bing barely crawled. As a normal, cached <link> it is
  // downloaded once for the whole site.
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
