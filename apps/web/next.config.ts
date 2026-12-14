import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  async rewrites() {
    if (!process.env.API_URL) return [];
    return [{ source: "/api/v1/:path*", destination: `${process.env.API_URL}/:path*` }];
  },
  images: { unoptimized: false },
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
