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
import { formatDate, upper } from "@/lib/format";
import { getBlog, getBooks } from "@/lib/sanho/catalog";
import { localHref } from "@/lib/sanho/postLinks";
import type { BlogPost, Book, PostInline } from "@/lib/sanho/types";
import { BLOG_PATH, jsonLd, OG_BASE } from "@/lib/site";
import { blogPostJsonLd } from "@/lib/structuredData";
import { getCopyrightYear } from "@/lib/year";

/** The post at `/diem-sach/<slug>`, where it is in the blog (newest first), and the blog. */
async function findPost(slug: string) {
  let key = slug;
  try {
    key = decodeURIComponent(slug);
  } catch {
    /* a malformed address finds nothing */
  }
  const posts = await getBlog();
  const index = posts.findIndex((p) => p.slug === key);
  return index < 0 ? null : { post: posts[index], index, posts };
}

/** Every post is prerendered (and refreshed with the blog); any other address is a 404. */
export async function generateStaticParams() {
  const posts = await getBlog();
  return posts.map((p) => ({ slug: p.slug }));
}

const summary = (s: string, max: number) => (s.length <= max ? s : `${s.slice(0, max - 1).replace(/\s+\S*$/, "")}…`);

export async function generateMetadata({ params }: PageProps<"/diem-sach/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const found = await findPost(slug);
  if (!found) return {};
  const { post } = found;
  const path = `${BLOG_PATH}/${post.slug}`;
  const description = summary(post.excerpt, 160);
  const images = post.image ? [{ url: post.image.lg || post.image.src, alt: post.image.alt || post.title }] : undefined;
  return {
    title: post.title,
    description,
    alternates: { canonical: path },
    openGraph: {
      ...OG_BASE,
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
  const { post, index, posts } = found;
  const books = await getBooks().catch(() => [] as Book[]);
  const here = (href: string) => localHref(href, books, posts);
  const about = booksIn(post, books, here);
  const newer = posts[index - 1] ?? null;
  const older = posts[index + 1] ?? null;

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
            <em>{copy.reviews.by}</em> <span>{copy.brand}</span>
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
          <PostBody blocks={post.body} here={here} />
          <p className="review-source t-label">
            <a href={post.link} target="_blank" rel="noopener noreferrer">
              [ {upper(copy.blog.source)} ↗ ]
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
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(blogPostJsonLd(post)) }} />
    </main>
  );
}

/** The next frame along the reel (an older post) or the one before (a newer one). */
function ReelLink({ post, way }: { post: BlogPost; way: "prev" | "next" }) {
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

/** The books a post is about: those it links to, and those whose own links name it. */
function booksIn(post: BlogPost, books: Book[], here: (href: string) => string | null): Book[] {
  const linked = new Set<string>();
  const walk = (c: PostInline[]) => {
    for (const n of c) {
      if (typeof n === "string" || n.t === "br") continue;
      if (n.t === "a") {
        const local = here(n.href);
        if (local?.startsWith("/book/")) linked.add(local.slice("/book/".length));
      }
      walk(n.c);
    }
  };
  for (const b of post.body) {
    if (b.t === "p" || b.t === "h") walk(b.c);
    else if (b.t === "list") b.items.forEach(walk);
    else if (b.t === "quote") b.c.forEach(walk);
    else if (b.t === "figure") walk(b.caption);
  }
  return books.filter((b) => linked.has(b.slug) || b.links.some((l) => l.url === post.link)).slice(0, 6);
}
