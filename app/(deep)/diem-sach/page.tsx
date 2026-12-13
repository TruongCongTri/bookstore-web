import type { Metadata } from "next";
import { DeepFrames, type Frame } from "@/components/deep/DeepFrames";
import { DeepHeader } from "@/components/deep/DeepHeader";
import { CoralMark } from "@/components/home/CoralMark";
import { Footer } from "@/components/home/Footer";
import { ReturnHere } from "@/components/shelves/ShelfScroll";
import { copy } from "@/lib/copy";
import { upper } from "@/lib/format";
import { getBlog } from "@/lib/sanho/catalog";
import { BLOG_PATH, jsonLd, OG_BASE } from "@/lib/site";
import { blogJsonLd } from "@/lib/structuredData";
import { getCopyrightYear } from "@/lib/year";

const title = "Điểm sách — review và tin tức";
const description = copy.blog.description;

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: BLOG_PATH },
  openGraph: { ...OG_BASE, type: "website", url: BLOG_PATH, title, description },
  twitter: { card: "summary_large_image", title, description },
};

/**
 * Điểm sách: San Hô's writing about its books, down in the deep sea — the
 * posts as a contact sheet of frames, newest first, each to its own page.
 */
export default async function BlogPage() {
  const [posts, year] = await Promise.all([getBlog().catch(() => []), getCopyrightYear()]);
  const frames: Frame[] = posts.map(({ slug, title, excerpt, date, kind, minutes, image }) => ({
    slug,
    title,
    excerpt,
    date,
    kind,
    minutes,
    image,
  }));

  return (
    <div className="deep" data-tone="night" data-deep-list>
      <DeepHeader onList />
      <main>
        <section className="deep-hero shelf-pad" aria-labelledby="deep-title">
          <div className="coral-corner coral-corner--deep" aria-hidden>
            <div>
              <CoralMark grow="now" sway />
            </div>
          </div>
          <p className="t-label text-[11px]">
            [ {upper(copy.reviews.label)} · {posts.length} {upper(copy.blog.posts)} ]
          </p>
          <h1 id="deep-title" className="t-display deep-title">
            {copy.reviews.title}
          </h1>
          <p className="deep-intro">{copy.reviews.intro}</p>
        </section>
        <DeepFrames frames={frames} />
      </main>
      <ReturnHere />
      <Footer year={year} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(blogJsonLd(posts, description)) }} />
    </div>
  );
}
