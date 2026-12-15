import { Suspense } from "react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DeepHeader } from "@/components/deep/DeepHeader";
import { PostBody } from "@/components/deep/PostBody";
import { Footer } from "@/components/home/Footer";
import { ReturnHere } from "@/components/shelves/ShelfScroll";
import { PageLink } from "@/components/transitions/PageLink";
import { copy } from "@/lib/copy";
import { getCatalog } from "@/lib/data/books";
import { getPost, getPostSummaries } from "@/lib/data/posts";
import { getSiteSettings } from "@/lib/data/site";
import { formatDate, upper } from "@/lib/format";
import type { Book, PostSummary } from "@/lib/sanho/types";
import { BLOG_PATH, hostOf, jsonLd, ogBase } from "@/lib/site";
import { blogPostJsonLd } from "@/lib/structuredData";
import { getCopyrightYear } from "@/lib/year";

/** The post at `/diem-sach/<slug>` as the blog lists it, and the posts either side of it (newest first). */
async function findPost(slug: string) {
  let key = slug;
  try {
    key = decodeURIComponent(slug);
  } catch {
    /* a malformed address finds nothing */
  }
  // Looked up in the (cached) list first: an address that isn't a post never reaches the API, or its cache.
  const posts = await getPostSummaries();
  const index = posts.findIndex((p) => p.slug === key);
  if (index < 0) return null;
  return { summary: posts[index], newer: posts[index - 1] ?? null, older: posts[index + 1] ?? null };
}

/**
 * Rendered again whenever the backend's webhook expires what it shows, and then Next renders it as for an address
 * it doesn't know, where the URL read in the root layout (TransitionDriver) leaves no static shell. Allowed here:
 * the page renders in full instead of failing, and a page known at build time is still prerendered whole.
 */
export const instant = false;

/** Every post is prerendered (and refreshed with the blog); any other address is a 404. */
export async function generateStaticParams() {
  const posts = await getPostSummaries();
  return posts.map((p) => ({ slug: p.slug }));
}

const summary = (s: string, max: number) => (s.length <= max ? s : `${s.slice(0, max - 1).replace(/\s+\S*$/, "")}…`);

export async function generateMetadata({ params }: PageProps<"/diem-sach/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const [found, site] = await Promise.all([findPost(slug), getSiteSettings()]);
  if (!found) return {};
  const post = found.summary;
  const path = `${BLOG_PATH}/${post.slug}`;
  const description = summary(post.excerpt, 160);
  const images = post.image ? [{ url: post.image.lg || post.image.src, alt: post.image.alt || post.title }] : undefined;
  return {
    title: post.title,
    description,
    alternates: { canonical: path },
    openGraph: {
      ...ogBase(site),
      type: "article",
      url: path,
      title: post.title,
      description,
      images,
      publishedTime: post.date,
      modifiedTime: post.modified,
      ...(post.category ? { section: post.category } : {}),
    },
    twitter: { card: "summary_large_image", title: post.title, description, images: images?.map((i) => i.url) },
  };
}

/**
 * A post, in the deep: its frame's picture across the page, its headline,
 * its body developing in, the books it is about, and the reel on to the
 * posts either side. The bar and the footer are the same for every post,
 * so one prefetch serves every link to one; the post is read inside the
 * boundary (each is prerendered whole for a first visit).
 */
export default async function PostPage({ params }: PageProps<"/diem-sach/[slug]">) {
  const year = await getCopyrightYear();
  return (
    <div className="deep" data-tone="night">
      <DeepHeader onList={false} />
      <Suspense fallback={<div className="review-waiting" aria-busy="true" />}>
        <Post params={params} />
      </Suspense>
      <Footer year={year} />
    </div>
  );
}

async function Post({ params }: { params: PageProps<"/diem-sach/[slug]">["params"] }) {
  const { slug } = await params;
  const found = await findPost(slug);
  if (!found) notFound();
  const { newer, older } = found;
  const [post, site, books] = await Promise.all([getPost(found.summary.slug), getSiteSettings(), getCatalog().catch(() => [] as Book[])]);
  if (!post) notFound();
  // The books it is about, as the API orders them.
  const byId = new Map(books.map((b) => [b.id, b]));
  const about = post.bookIds.flatMap((id) => byId.get(id) ?? []);

  return (
    <main>
      <article className="review" data-review={post.slug}>
        <header className="review-head shelf-pad">
          <PageLink href={BLOG_PATH} className="review-back t-label">
            ← {upper(copy.blog.back)}
          </PageLink>
          <p className="review-meta t-label">
            [ {upper(copy.blog.kinds[post.kind])} · {formatDate(post.date)} · {post.minutes} {upper(copy.blog.minutes)} ]
          </p>
          <h1 className="review-title t-display" data-vt-title>
            {post.title}
          </h1>
          <p className="review-by">
            <em>{copy.reviews.by}</em> <span>{site.name}</span>
          </p>
        </header>

        {post.image && (
          <div className="review-pic shelf-pad">
            <div className="review-pic-frame" data-vt-pic>
              <Image
                src={post.image.src}
                alt={post.image.alt}
                fill
                preload
                sizes="(max-width: 767px) 100vw, 1280px"
                className="object-cover"
              />
            </div>
          </div>
        )}

        <div className="review-text shelf-pad">
          <PostBody blocks={post.body} />
          <p className="review-source t-label">
            <a href={post.link} target="_blank" rel="noopener noreferrer">
              [ {upper(copy.blog.source(hostOf(post.link)))} ↗ ]
            </a>
          </p>
        </div>

        {about.length > 0 && (
          <section className="review-books shelf-pad" aria-labelledby="review-books">
            <h2 id="review-books" className="t-label border-t border-on-night/35 pt-[9px] text-[11px]">
              [ {upper(copy.blog.books)} · {about.length} ]
            </h2>
            <ul className="review-books-list">
              {about.map((b) => (
                <li key={b.id}>
                  <Link href={`/book/${b.slug}`} className="review-book">
                    <span className="review-book-cover">
                      <Image src={b.cover.src} alt="" fill sizes="(min-width: 768px) 160px, 30vw" />
                    </span>
                    <span className="review-book-title">{b.title}</span>
                    {b.author && <span className="review-book-author">{b.author}</span>}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        {(newer || older) && (
          <nav className="review-reel shelf-pad" aria-label={copy.nav.reviews}>
            {newer ? <ReelLink post={newer} way="prev" /> : <span />}
            {older ? <ReelLink post={older} way="next" /> : <span />}
          </nav>
        )}
      </article>
      <ReturnHere />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(blogPostJsonLd(site, post)) }} />
    </main>
  );
}

/** The next frame along the reel (an older post) or the one before (a newer one). */
function ReelLink({ post, way }: { post: PostSummary; way: "prev" | "next" }) {
  return (
    <PageLink href={`${BLOG_PATH}/${post.slug}`} reel={way} className={`review-reel-link review-reel-link--${way}`}>
      <span className="review-reel-pic">
        {post.image && <Image src={post.image.src} alt="" fill sizes="(max-width: 767px) 40vw, 320px" className="object-cover" />}
      </span>
      <span className="review-reel-label t-label">{way === "prev" ? `← ${upper(copy.blog.newer)}` : `${upper(copy.blog.older)} →`}</span>
      <span className="review-reel-title">{post.title}</span>
    </PageLink>
  );
}
