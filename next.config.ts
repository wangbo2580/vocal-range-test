import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "export",
  distDir: "dist",
  // Route contracts and canonical URLs are normalized to a trailing slash by
  // the engine, so the exported file layout has to match them exactly.
  trailingSlash: true,
  turbopack: {
    root: process.cwd(),
    // mpg123-decoder's index also exports a WebWorker variant whose Node shim
    // (@eshaz/web-worker) uses a dynamic import() Turbopack cannot resolve in
    // the SSR bundle. We only ever use the single-threaded MPEGDecoder, so
    // alias the package straight to it.
    resolveAlias: {
      "mpg123-decoder": "./node_modules/mpg123-decoder/src/MPEGDecoder.js",
    },
  },
  experimental: {
    cpus: 2,
  },
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
