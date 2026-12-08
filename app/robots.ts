import type { MetadataRoute } from "next";
import { absolute, SITE_URL } from "@/lib/site";

/** Crawl everything but the cart (it's per browser; scripts, styles and images stay open so pages render for crawlers); the sitemap lists the pages. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/cart"] }],
    sitemap: absolute("/sitemap.xml"),
    host: SITE_URL,
  };
}
