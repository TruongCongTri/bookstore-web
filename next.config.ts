import type { NextConfig } from "next";

/**
 * Where the API's pictures are served from, as `host/path` prefixes, comma-separated: the image optimizer takes
 * pictures from these only. `NEXT_PUBLIC_IMAGE_SOURCES` (the 3D scene reads it too: components/three/imageTools.ts);
 * by default the store's uploads.
 */
const IMAGE_SOURCES = (process.env.NEXT_PUBLIC_IMAGE_SOURCES || "sanhobooks.com/wp-content/uploads")
  .split(",")
  .map((s) => s.trim().replace(/^https:\/\//, "").replace(/\/+$/, ""))
  .filter(Boolean);

const nextConfig: NextConfig = {
  /* config options here */
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  partialPrefetching: true,
  // How long the server keeps what San Hô's API says (lib/api/cache.ts); the backend's webhook expires it sooner.
  cacheLife: {
    /** Books, designs, detail, shelves, posts: refreshed hourly, served stale for up to a day if the API is down. */
    catalog: { stale: 300, revalidate: 3600, expire: 86400 },
    /** Prices and stock: refreshed every five minutes. */
    offers: { stale: 60, revalidate: 300, expire: 3600 },
    /** Site settings, policies, filter options, delivery and payment: refreshed daily. */
    settings: { stale: 3600, revalidate: 86400, expire: 604800 },
  },
  images: {
    // Book covers, sample pages and blog images.
    remotePatterns: IMAGE_SOURCES.map((source) => {
      const [hostname, ...path] = source.split("/");
      return { protocol: "https" as const, hostname, pathname: `/${[...path, "**"].join("/")}` };
    }),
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
