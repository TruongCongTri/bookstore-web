import type { MetadataRoute } from "next";
import { getCatalog } from "@/lib/data/books";
import { getPostSummaries } from "@/lib/data/posts";
import { getPages, getShelves } from "@/lib/data/site";
import { SHELVES_PATH, booksOn, shelfPath } from "@/lib/sanho/shelves";
import { absolute, BLOG_PATH } from "@/lib/site";

/**
 * Every page worth finding: the home page, the shelves (the reef and each
 * shelf, with its covers), each book's page (with its cover, so it can show in
 * image results), Điểm sách and each of its posts (with its picture, and when
 * it last changed) and the policy pages. The cart is left out (it's per
 * browser). Rebuilt with the catalogue (hourly).
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // The blog is a nice-to-have: without it the sitemap still lists the shop.
  const [books, shelves, posts, policies] = await Promise.all([
    getCatalog(),
    getShelves(),
    getPostSummaries().catch(() => []),
    getPages("legal"),
  ]);
  return [
    { url: absolute("/"), changeFrequency: "daily", priority: 1 },
    { url: absolute(SHELVES_PATH), changeFrequency: "weekly", priority: 0.7 },
    ...shelves.map((s) => ({
      url: absolute(shelfPath(s.slug)),
      changeFrequency: "weekly" as const,
      priority: 0.7,
      images: booksOn(s, books)
        .slice(0, 4)
        .map((b) => b.cover.lg || b.cover.src),
    })),
    ...books.map((b) => ({
      url: absolute(`/book/${b.slug}`),
      changeFrequency: "weekly" as const,
      // In print and on sale first; coming soon next; sold out last.
      priority: b.comingSoon ? 0.7 : b.inStock ? 0.8 : 0.5,
      images: [b.cover.lg || b.cover.src],
    })),
    { url: absolute(BLOG_PATH), changeFrequency: "weekly", priority: 0.6 },
    ...posts.map((p) => ({
      url: absolute(`${BLOG_PATH}/${p.slug}`),
      lastModified: p.modified,
      changeFrequency: "monthly" as const,
      priority: 0.5,
      ...(p.image ? { images: [p.image.lg || p.image.src] } : {}),
    })),
    ...policies.map((p) => ({
      url: absolute(`/${p.slug}`),
      changeFrequency: "yearly" as const,
      priority: 0.3,
    })),
  ];
}
