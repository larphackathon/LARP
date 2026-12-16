import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  // PGlite loads its WebAssembly and data files at runtime, so it must not be bundled.
  serverExternalPackages: ["@electric-sql/pglite"],
  // The SQL migrations are read from disk when an in-memory PGlite starts.
  outputFileTracingIncludes: { "/api/**/*": ["./src/server/db/migrations/**/*"] },
  partialPrefetching: true,
  // The MapLibre worker is copied to public/vendor at build time and always requested with ?v=<version>,
  // so a new MapLibre version gets a new URL: browsers may keep it instead of revalidating on every visit.
  async headers() {
    return [{ source: "/vendor/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] }];
  },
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
