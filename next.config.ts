import type { NextConfig } from "next";
import { galleryStorageOrigin } from "./lib/galleries/csp";

const PRODUCTION_SUPABASE = "https://dmtslzwglpezympptqls.supabase.co";

function supabaseOrigin(): string {
  if (process.env.VERCEL_ENV !== "preview") return PRODUCTION_SUPABASE;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  // The operator also confirms separate admin, cron, OAuth and storage credentials.
  if (process.env.PREVIEW_ISOLATED !== "true" ||
      !/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(url) ||
      new URL(url).origin === PRODUCTION_SUPABASE ||
      process.env.RESEND_API_KEY || process.env.INVOICE_EMAILS_LIVE === "true" ||
      process.env.CLIENT_EMAILS_LIVE === "true") {
    throw new Error("Preview isolation required. See docs/engineering/operations.md.");
  }
  return new URL(url).origin;
}

const SUPABASE_ORIGIN = supabaseOrigin();

// Content-Security-Policy, built from an inventory of what the browser loads:
// - scripts: Next's own bundles plus its inline hydration scripts, which need
//   'unsafe-inline' because the public pages are statically rendered (a
//   per-request nonce would force dynamic rendering and lose ISR); Vercel
//   Analytics loads from /_vercel/insights on Vercel and from
//   va.vercel-scripts.com in development; 'unsafe-eval' only in development,
//   where React uses eval to rebuild server error stacks.
// - styles: inline <style> blocks on most pages, and Google Fonts stylesheets
//   in the admin and client portal (next/font self-hosts the public site's).
// - images: Supabase transforms, blob previews in the admin, data: SVG
//   backgrounds, and admin email previews that embed any https image.
// - connections: the browser Supabase client (REST, auth, storage, realtime),
//   analytics beacons, and the sunrise API the admin conversation page calls.
// - forms/navigation: inquiry forms post to this origin; Google sign-in goes
//   through Supabase auth and accounts.google.com.
// Shipped report-only first (2026-11-05); the production console showed no
// violations on the public pages or sign-in, so it now enforces. Set back to
// "report-only" to investigate a regression without blocking anything.
type CspMode = "report-only" | "enforce";
const CSP_MODE = "enforce" as CspMode;

export function buildContentSecurityPolicy({ dev = false, enforce = CSP_MODE === "enforce" }: { dev?: boolean; enforce?: boolean } = {}): string {
  const galleryOrigin = galleryStorageOrigin(dev);
  const testApi = dev && process.env.BROWSER_FIXTURES === "1" ? " http://127.0.0.1:55320" : "";
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""} https://va.vercel-scripts.com`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    `img-src 'self' data: blob: https:${dev && galleryOrigin ? ` ${galleryOrigin}` : ""}`,
    `connect-src 'self'${testApi} ${SUPABASE_ORIGIN} ${SUPABASE_ORIGIN.replace("https://", "wss://")} https://va.vercel-scripts.com https://api.sunrise-sunset.org${galleryOrigin ? ` ${galleryOrigin}` : ""}`,
    "frame-src 'self'",
    "frame-ancestors 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    `form-action 'self' ${SUPABASE_ORIGIN} https://accounts.google.com`,
    "worker-src 'self' blob:",
    "media-src 'self' https:",
    "manifest-src 'self'",
    // Browsers ignore (and log) this directive in a report-only policy.
    ...(enforce && !dev ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
}

export const CSP_HEADER_NAME = CSP_MODE === "enforce" ? "Content-Security-Policy" : "Content-Security-Policy-Report-Only";

// Response headers for every route. Hardening rather than ranking: browsers
// stop sniffing content types, the site cannot be framed by other origins,
// referrers shrink to the origin off-site, and device APIs are off on the
// public site. `microphone=()` disables the microphone for the page itself,
// not just embedded frames (Chrome fires `not-allowed` with no prompt), so the
// admin — Content Engine dictation, the email composer's voice input — gets
// `microphone=(self)`: its own origin only, still no third-party frames.
const PUBLIC_PERMISSIONS_POLICY = "camera=(), microphone=(), geolocation=()";
export const ADMIN_PERMISSIONS_POLICY = "camera=(), microphone=(self), geolocation=()";
export const SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: PUBLIC_PERMISSIONS_POLICY },
  { key: CSP_HEADER_NAME, value: buildContentSecurityPolicy({ dev: process.env.NODE_ENV === "development" }) },
];

// Pages and files a client opens with a private signed link. The address is
// the access, so it is never cached, never indexed, and never sent anywhere
// as a referrer (fonts, the Venmo link, a QR image).
export const PRIVATE_DOCUMENT_HEADERS = [
  { key: "Referrer-Policy", value: "no-referrer" },
  { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
  { key: "Cache-Control", value: "private, no-store" },
];

const nextConfig: NextConfig = {
  ...(process.env.BROWSER_FIXTURES === "1" ? { devIndicators: false } : {}),
  // Keep local development output away from the default `.next` folder,
  // which has been getting into a corrupted state on this machine.
  distDir: process.env.NODE_ENV === "development" ? ".next-dev" : ".next",
  images: {
    // Vercel's hosted image optimizer (/_next/image) returns HTTP 402 once the
    // account's optimization quota is exhausted, breaking every next/image in
    // production. Instead of bypassing optimization entirely, route images
    // through Supabase's own transformation endpoint via a custom loader
    // (lib/supabaseImageLoader.ts): Supabase resizes/serves WebP close to
    // storage, next/image still builds the responsive srcset, and Vercel's
    // optimizer is never touched. Requires Supabase Pro (transformations).
    loader: "custom",
    loaderFile: "./lib/supabaseImageLoader.ts",
    // Match Storage's 2500px limit: never advertise a 3840w candidate whose
    // actual response is only 2500px. Intermediate sizes keep laptops sharp.
    deviceSizes: [640, 750, 828, 960, 1080, 1200, 1440, 1600, 1920, 2048, 2500],
    // Fill gaps between small card and phone widths, especially at 2x and 3x.
    imageSizes: [32, 48, 64, 96, 128, 192, 256, 320, 384, 480, 560],
    qualities: [75, 85, 90],
    remotePatterns: [
      {
        protocol: "https",
        hostname: new URL(SUPABASE_ORIGIN).hostname,
        pathname: "/storage/v1/object/**",
      },
    ],
  },
  async headers() {
    return [
      { source: "/(.*)", headers: SECURITY_HEADERS },
      // Later rules override earlier ones for the same header key on a matching path.
      { source: "/admin/:path*", headers: [{ key: "Permissions-Policy", value: ADMIN_PERMISSIONS_POLICY }] },
      ...["booking", "api/booking", "admin", "api/admin", "api/client-sessions", "api/transcribe", "dashboard",
        "auth", "api/auth", "login", "design-draft", "ux-review-temp", "api/client-document-recovery",
      ].map(path => ({ source: `/${path}/:path*`, headers: PRIVATE_DOCUMENT_HEADERS })),
      { source: "/invoice/:path*", headers: PRIVATE_DOCUMENT_HEADERS },
      { source: "/api/invoice/:path*", headers: PRIVATE_DOCUMENT_HEADERS },
      { source: "/contract/:path*", headers: PRIVATE_DOCUMENT_HEADERS },
      { source: "/api/contract/:path*", headers: PRIVATE_DOCUMENT_HEADERS },
      { source: "/gallery/:path*", headers: PRIVATE_DOCUMENT_HEADERS },
      { source: "/api/galleries/:path*", headers: PRIVATE_DOCUMENT_HEADERS },
    ];
  },
  async redirects() {
    return [
      // Campus spots moved into the professional graduation guide.
      {
        source: "/location-guide",
        destination: "/grad-guide/campus-spots",
        permanent: true,
      },
      // The old "fun" site has been retired. 301 every former fun URL to its
      // professional equivalent so existing links and Google ranking flow to
      // the professional site instead of hitting dead pages.
      { source: "/home", destination: "/", permanent: true },
      { source: "/me", destination: "/about", permanent: true },
      { source: "/booking", destination: "/availability", permanent: true },
      { source: "/booking-process", destination: "/", permanent: true },
      { source: "/journal", destination: "/blog", permanent: true },
      { source: "/journal/:slug", destination: "/blog/:slug", permanent: true },
      // The couples posing guide is a private admin reference
      // (/admin/guides/couples-posing); its former public URL goes to the
      // client-facing couples guide.
      { source: "/couples-posing-guide", destination: "/couples-guide", permanent: true },
    ];
  },
};

export default nextConfig;
