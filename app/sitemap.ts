import type { MetadataRoute } from "next";
import { getBooks } from "@/lib/sanho/catalog";
import { absolute } from "@/lib/site";

/**
 * Every page worth finding: the home page, each book's page (with its cover,
 * so it can show in image results) and the policy pages. The cart is left out
 * (it's per browser). Rebuilt with the catalogue (hourly).
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const books = await getBooks();
  return [
    { url: absolute("/"), changeFrequency: "daily", priority: 1 },
    ...books.map((b) => ({
      url: absolute(`/book/${b.slug}`),
      changeFrequency: "weekly" as const,
      // In print and on sale first; coming soon next; sold out last.
      priority: b.comingSoon ? 0.7 : b.inStock ? 0.8 : 0.5,
      images: [b.cover.lg || b.cover.src],
    })),
    ...["dieu-khoan", "bao-mat", "doi-tra", "van-chuyen"].map((p) => ({
      url: absolute(`/${p}`),
      changeFrequency: "yearly" as const,
      priority: 0.3,
    })),
  ];
}
