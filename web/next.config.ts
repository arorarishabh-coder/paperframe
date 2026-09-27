import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The renderer reads fonts (and, for previews, fixtures) from disk at runtime.
  outputFileTracingIncludes: {
    "/api/**": ["./assets/fonts/**", "./fixtures/**"],
  },
  serverExternalPackages: ["satori", "@resvg/resvg-js", "sharp"],
};

export default nextConfig;
