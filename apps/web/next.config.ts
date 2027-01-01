import type { NextConfig } from "next";

const internalApiUrl = process.env.INTERNAL_API_URL ?? "http://127.0.0.1:4000";

const nextConfig: NextConfig = {
  // Standalone output produces a self-contained pure-JS server.js for Termux Android ARM64.
  output: "standalone",
  // Avoid runtime native `sharp` binary incompatibility on Android ARM64.
  images: {
    unoptimized: true,
  },
  // Disable streaming metadata so full <head> tags (description, canonical, OG)
  // are emitted inside <head> for browsers, Lighthouse, and crawlers alike.
  htmlLimitedBots: /.*/,
  transpilePackages: ["@portfolio/shared"],
  async rewrites() {
    if (process.env.NODE_ENV !== "development") {
      return [];
    }
    return [
      { source: "/api/:path*", destination: `${internalApiUrl}/api/:path*` },
      { source: "/media/:path*", destination: `${internalApiUrl}/media/:path*` },
    ];
  },
};

export default nextConfig;
