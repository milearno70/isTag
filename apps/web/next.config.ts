import type { NextConfig } from "next";

const apiUrl = process.env.API_URL?.trim();
const hasExternalApi = Boolean(apiUrl && !apiUrl.includes("localhost:4010") && !apiUrl.includes("127.0.0.1:4010"));

const nextConfig: NextConfig = {
  output: "standalone",
  allowedDevOrigins: ["*.run.app", "localhost", "127.0.0.1"],
  async rewrites() {
    if (!hasExternalApi || !apiUrl) return [];
    return [{ source: "/api/v1/:path*", destination: `${apiUrl}/:path*` }];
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
