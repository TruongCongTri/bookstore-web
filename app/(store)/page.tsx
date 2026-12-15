import type { Metadata } from "next";
import { getHomeData } from "@/lib/data/books";
import { getSiteSettings } from "@/lib/data/site";
import { jsonLd, ogBase } from "@/lib/site";
import { homeJsonLd } from "@/lib/structuredData";

/** Shared as a link, the home page shows the first highlighted book's cover. */
export async function generateMetadata(): Promise<Metadata> {
  const [{ books, featured }, site] = await Promise.all([getHomeData(), getSiteSettings()]);
  const lead = books[featured[0]?.index ?? 0];
  const images = lead ? [{ url: lead.cover.lg || lead.cover.src, alt: `Bìa sách ${lead.title}` }] : [];
  return {
    alternates: { canonical: "/" },
    openGraph: { ...ogBase(site), type: "website", url: "/", title: site.title, description: site.description, images },
    twitter: { card: "summary_large_image", title: site.title, description: site.description, images: images.map((i) => i.url) },
  };
}

/**
 * The home page: everything is drawn by the shared layout's experience; the
 * page adds the structured data search engines read (the shop, its search and
 * the books on its shelf).
 */
export default async function Home() {
  const [{ books }, site] = await Promise.all([getHomeData(), getSiteSettings()]);
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(homeJsonLd(site, books)) }} />;
}
