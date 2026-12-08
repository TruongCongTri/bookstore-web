import type { Metadata } from "next";
import { getHomeData } from "@/lib/sanho/catalog";
import { jsonLd, OG_BASE, SITE_DESCRIPTION, SITE_TITLE } from "@/lib/site";
import { homeJsonLd } from "@/lib/structuredData";

/** Shared as a link, the home page shows the first highlighted book's cover. */
export async function generateMetadata(): Promise<Metadata> {
  const { books, featured } = await getHomeData();
  const lead = books[featured[0]?.index ?? 0];
  const images = lead ? [{ url: lead.cover.lg || lead.cover.src, alt: `Bìa sách ${lead.title}` }] : [];
  return {
    alternates: { canonical: "/" },
    openGraph: { ...OG_BASE, type: "website", url: "/", title: SITE_TITLE, description: SITE_DESCRIPTION, images },
    twitter: { card: "summary_large_image", title: SITE_TITLE, description: SITE_DESCRIPTION, images: images.map((i) => i.url) },
  };
}

/**
 * The home page: everything is drawn by the shared layout's experience; the
 * page adds the structured data search engines read (the shop, its search and
 * the books on its shelf).
 */
export default async function Home() {
  const { books } = await getHomeData();
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(homeJsonLd(books)) }} />;
}
