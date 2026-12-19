import type { Metadata } from "next";
import { DeepFrames, type Frame } from "@/components/deep/DeepFrames";
import { DeepHeader } from "@/components/deep/DeepHeader";
import { CoralMark } from "@/components/home/CoralMark";
import { Footer } from "@/components/home/Footer";
import { ReturnHere } from "@/components/shelves/ShelfScroll";
import { copy } from "@/lib/copy";
import { getBlogPage, getPostSummaries } from "@/lib/data/posts";
import { getSiteSettings } from "@/lib/data/site";
import { upper } from "@/lib/format";
import { BLOG_PATH, jsonLd, ogBase } from "@/lib/site";
import { blogJsonLd } from "@/lib/structuredData";
import { getCopyrightYear } from "@/lib/year";

export async function generateMetadata(): Promise<Metadata> {
  const [blog, site] = await Promise.all([getBlogPage(), getSiteSettings()]);
  const { label: title, description } = blog;
  return {
    title,
    description,
    alternates: { canonical: BLOG_PATH },
    openGraph: { ...ogBase(site), type: "website", url: BLOG_PATH, title, description },
    twitter: { card: "summary_large_image", title, description },
  };
}

/**
 * Điểm sách: San Hô's writing about its books, down in the deep sea — the
 * posts as a contact sheet of frames, newest first, each to its own page.
 * Its words are its page's (`GET /store/pages/diem-sach`), its posts the blog's
 * (`GET /store/posts`, without their bodies).
 */
export default async function BlogPage() {
  const [blog, site, posts, year] = await Promise.all([
    getBlogPage(),
    getSiteSettings(),
    getPostSummaries().catch(() => []),
    getCopyrightYear(),
  ]);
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
              <CoralMark grow="now" whole sway />
            </div>
          </div>
          <p className="t-label text-[11px]">
            [ {upper(blog.label)} · {posts.length} {upper(copy.blog.posts)} ]
          </p>
          <h1 id="deep-title" className="t-display deep-title">
            {blog.title}
          </h1>
          {blog.intro.map((p, i) => (
            <p key={i} className="deep-intro">
              {p}
            </p>
          ))}
        </section>
        <DeepFrames frames={frames} />
      </main>
      <ReturnHere />
      <Footer year={year} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(blogJsonLd(site, posts, blog.description)) }} />
    </div>
  );
}
