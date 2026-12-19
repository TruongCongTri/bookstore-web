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
    /**
     * Prices and stock: refreshed every five minutes, in the background, on a visit. Kept a day, as the catalogue is:
     * a page nobody asked for within `expire` is rendered while its reader waits (seconds), and a page takes the
     * shortest of what it reads. The webhook still expires a changed price at once.
     */
    offers: { stale: 60, revalidate: 300, expire: 86400 },
    /** Site settings, policies, filter options, delivery and payment: refreshed daily. */
    settings: { stale: 3600, revalidate: 86400, expire: 604800 },
  },
  images: {
    // AVIF where the browser takes it (a fifth smaller than WebP, slower to make the first time), else WebP.
    formats: ["image/avif", "image/webp"],
    // A resized picture is kept (here and in browsers) for a week: the store's pictures keep their addresses and
    // seldom change, and remaking them is the server's dearest work. A replaced picture needs a new address.
    minimumCacheTTL: 604800,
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
