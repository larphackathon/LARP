import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  // PGlite loads its WebAssembly and data files at runtime, so it must not be bundled.
  serverExternalPackages: ["@electric-sql/pglite"],
  // The SQL migrations are read from disk when an in-memory PGlite starts.
  outputFileTracingIncludes: { "/api/**/*": ["./src/server/db/migrations/**/*"] },
  partialPrefetching: true,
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
