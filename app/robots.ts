import type { MetadataRoute } from "next";
import { absolute, SITE_URL } from "@/lib/site";

/**
 * Crawl everything but the cart (it's per browser) and the site's own API (what pages fetch after they load);
 * scripts, styles and images stay open so pages render for crawlers. The sitemap lists the pages.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/cart", "/api/"] }],
    sitemap: absolute("/sitemap.xml"),
    host: SITE_URL,
  };
}
