import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // A second build folder lets an end-to-end test server run beside the main one.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // The renderer reads fonts (and, for previews, fixtures) from disk at runtime.
  outputFileTracingIncludes: {
    "/api/**": ["./assets/fonts/**", "./fixtures/**"],
  },
  serverExternalPackages: ["satori", "@resvg/resvg-js", "sharp"],
};

export default nextConfig;
