import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Its badge sits on top of our bottom bar. Errors still show.
  devIndicators: false,
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    // Every page sits behind client-side auth and loads its data in the browser,
    // so there's no static shell to validate. Only validate segments that opt in.
    instantInsights: { validationLevel: "manual-warning" },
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
