import fs from "node:fs";
import path from "node:path";
import type { NextConfig } from "next";

const apiUrl = process.env.API_URL?.trim();
const hasExternalApi = Boolean(apiUrl && !apiUrl.includes("localhost:4010") && !apiUrl.includes("127.0.0.1:4010"));

function findRepoRoot(startDir: string): string {
  let dir = startDir;
  for (let i = 0; i < 6; i++) {
    if (fs.existsSync(path.join(dir, "firebase-applet-config.json"))) {
      return dir;
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return path.resolve(startDir, "../..");
}

const repoRoot = findRepoRoot(process.cwd());

const nextConfig: NextConfig = {
  output: "standalone",
  outputFileTracingRoot: repoRoot,
  allowedDevOrigins: ["*.run.app", "localhost", "127.0.0.1"],
  experimental: {
    externalDir: true,
  },
  async rewrites() {
    if (!hasExternalApi || !apiUrl) return [];
    return [{ source: "/api/v1/:path*", destination: `${apiUrl}/:path*` }];
  },
  images: { unoptimized: false },
  turbopack: {
    root: repoRoot,
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
