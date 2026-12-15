import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { BookDetailSeed } from "@/components/home/BookDetailSeed";
import { getBookDetail, getCatalog } from "@/lib/data/books";
import { getShelves, getSiteSettings } from "@/lib/data/site";
import { shelfBySlug } from "@/lib/sanho/shelves";
import { jsonLd, ogBase } from "@/lib/site";
import { bookJsonLd, bookSummary } from "@/lib/structuredData";

/** The book at `/book/<slug>`; `moved` when the slug is the book's old (store) one. */
async function findBook(slug: string) {
  let key = slug;
  try {
    key = decodeURIComponent(slug);
  } catch {
    /* a malformed address finds nothing */
  }
  const books = await getCatalog();
  const book = books.find((b) => b.slug === key);
  if (book) return { book, moved: false };
  const old = books.find((b) => b.storeSlug === key);
  return old ? { book: old, moved: true } : null;
}

/**
 * Rendered again whenever the backend's webhook expires what it shows, and then Next renders it as for an address
 * it doesn't know, where the URL read in the root layout (TransitionDriver) leaves no static shell. Allowed here:
 * the page renders in full instead of failing, and a page known at build time is still prerendered whole.
 */
export const instant = false;

/** Every book in the store is prerendered; the layout's experience draws the page. */
export async function generateStaticParams() {
  const books = await getCatalog();
  return books.map((b) => ({ slug: b.slug }));
}

export async function generateMetadata({ params }: PageProps<"/book/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const found = await findBook(slug);
  if (!found) return {};
  const { book } = found;
  const [site, detail] = await Promise.all([getSiteSettings(), getBookDetail(book.id).catch(() => null)]);
  // "Title — Author" (the layout's template adds the shop's name); its English title helps searches in English.
  const title = book.author ? `${book.title} — ${book.author}` : book.title;
  const description = bookSummary(book, 160, detail);
  const path = `/book/${book.slug}`;
  const image = { url: book.cover.lg || book.cover.src, alt: `Bìa sách ${book.title}` };
  return {
    title,
    description,
    keywords: [book.title, book.englishTitle, book.author, book.translator, book.tag, book.genre, site.name].filter((k): k is string => !!k),
    alternates: { canonical: path },
    openGraph: {
      ...ogBase(site),
      type: "book",
      url: path,
      title,
      description,
      images: [image],
      ...(book.author ? { authors: book.author.split(/\s*,\s*/) } : {}),
      ...(book.isbn ? { isbn: book.isbn } : {}),
      ...(book.year ? { releaseDate: book.year } : {}),
      tags: [book.tag, book.genre].filter((t): t is string => !!t),
    },
    twitter: { card: "summary_large_image", title, description, images: [image.url] },
  };
}

/**
 * The detail page itself is part of the layout's persistent experience; this
 * page answers unknown books with a 404, sends old addresses (the store's
 * product slugs) on to the title-only ones, and brings the book's own copy
 * (its detail, which the layout's books don't carry) for the server's HTML.
 * The slug is read inside a Suspense boundary so every book link shares one
 * prefetched shell.
 */
export default function BookPage({ params }: PageProps<"/book/[slug]">) {
  return (
    <Suspense fallback={null}>
      <KnownBook params={params} />
    </Suspense>
  );
}

async function KnownBook({ params }: { params: PageProps<"/book/[slug]">["params"] }) {
  const { slug } = await params;
  const found = await findBook(slug);
  if (!found) notFound();
  if (found.moved) permanentRedirect(`/book/${found.book.slug}`);
  const { book } = found;
  // The detail is worth having, not worth a failed page: without it, the browser fetches it.
  const [detail, site, shelves] = await Promise.all([getBookDetail(book.id).catch(() => null), getSiteSettings(), getShelves()]);
  const shelf = book.shelf ? shelfBySlug(book.shelf, shelves) : undefined;
  return (
    <>
      <BookDetailSeed bookId={book.id} detail={detail} />
      {/* What search engines read about the book: the book (a product on sale: price, stock) and its breadcrumb. */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(bookJsonLd(site, book, { detail, shelf })) }} />
    </>
  );
}
