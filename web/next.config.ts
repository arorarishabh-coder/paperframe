import type { NextConfig } from "next";

const supabase = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const supabaseWs = supabase.replace(/^https:/, "wss:");
const dev = process.env.NODE_ENV !== "production";

// Next.js inlines small bootstrap scripts, so script-src needs 'unsafe-inline' (no nonce setup yet).
// Everything else is locked to our origin + Supabase. frame-ancestors blocks clickjacking.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${supabase}`.trim(), // signed photo thumbnails come from Supabase Storage
  "font-src 'self'",
  `connect-src 'self' ${supabase} ${supabaseWs}`.trim(),
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

// Files the renderer opens at runtime, which the bundler can't see: our fonts and preview fixtures, plus
// the WebAssembly that satori loads from disk (harfbuzz for text shaping, yoga for layout).
const RENDER_FILES = [
  "./assets/fonts/**",
  "./fixtures/**",
  "./node_modules/harfbuzzjs/*.wasm",
  "./node_modules/satori/yoga.wasm",
];

const nextConfig: NextConfig = {
  // A second build folder lets an end-to-end test server run beside the main one.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  poweredByHeader: false,
  // Changes every build, so the service worker (registered as /sw.js?v=…) refreshes its cache.
  env: { NEXT_PUBLIC_BUILD_ID: Date.now().toString(36) },
  outputFileTracingIncludes: {
    "/api/**": RENDER_FILES,
    // App pages and their server actions render too (Home's first preview, queued renders after edits).
    "/app/**": RENDER_FILES,
    // The family note page (/n/<token>) redraws the frame after a post.
    "/n/**": RENDER_FILES,
  },
  serverExternalPackages: ["satori", "@resvg/resvg-js", "sharp"],
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self)" },
        ],
      },
    ];
  },
};

export default nextConfig;
