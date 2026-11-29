import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const isDev = process.env.NODE_ENV === "development";

// TODO Phase 2: switch to nonce-based CSP when backend and real forms are added.
// For the static demo, inline scripts are allowed so every page can stay prerendered.
// 'unsafe-eval' is only added in development (React uses eval for dev error stacks).
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  // Demo phase: no form is ever submitted natively (the preview forms always preventDefault), so
  // the browser refuses any native submission, with or without JavaScript: form values can never
  // end up in a URL or a request. Phase 2 (real forms / server actions): change to 'self'.
  "form-action 'none'",
  "frame-ancestors 'none'",
  // Any stray http:// subresource is fetched over https instead of being blocked as mixed content.
  // Production only: some browsers (Safari) also upgrade http://localhost, which breaks `next dev`.
  ...(isDev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value:
      "camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), bluetooth=(), hid=(), magnetometer=(), gyroscope=(), accelerometer=(), browsing-topics=()",
  },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  // This domain only for now. Revisit includeSubDomains (and preload) when the real domain is
  // connected and every subdomain is known to serve HTTPS.
  { key: "Strict-Transport-Security", value: "max-age=63072000" },
  // Demo phase: never indexed.
  { key: "X-Robots-Tag", value: "noindex, nofollow" },
];

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  images: {
    formats: ["image/avif", "image/webp"],
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // Self-hosted fonts never change under the same name: cache for a year. (font-display optional
      // relies on the cache: a revalidation round trip would make the font miss its 100 ms window.)
      // Because of "immutable", replacing a font file REQUIRES a new file name (and updating the
      // @font-face in globals.css and the preload in app/[locale]/layout.tsx): visitors keep the old
      // file under the old name for a year.
      { source: "/fonts/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
    ];
  },
};

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

export default withNextIntl(nextConfig);
