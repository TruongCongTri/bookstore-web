import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { getBooks } from "@/lib/sanho/catalog";
import { jsonLd, OG_BASE } from "@/lib/site";
import { bookJsonLd, bookSummary } from "@/lib/structuredData";

/** The book at `/book/<slug>`; `moved` when the slug is the book's old (store) one. */
async function findBook(slug: string) {
  const key = decodeURIComponent(slug);
  const books = await getBooks();
  const book = books.find((b) => b.slug === key);
  if (book) return { book, moved: false };
  const old = books.find((b) => b.storeSlug === key);
  return old ? { book: old, moved: true } : null;
}

/** Every book in the store is prerendered; the layout's experience draws the page. */
export async function generateStaticParams() {
  const books = await getBooks();
  return books.map((b) => ({ slug: b.slug }));
}

export async function generateMetadata({ params }: PageProps<"/book/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const found = await findBook(slug);
  if (!found) return {};
  const { book } = found;
  // "Title — Author" (the layout's template adds the shop's name); its English title helps searches in English.
  const title = book.author ? `${book.title} — ${book.author}` : book.title;
  const description = bookSummary(book);
  const path = `/book/${book.slug}`;
  const image = { url: book.cover.lg || book.cover.src, alt: `Bìa sách ${book.title}` };
  return {
    title,
    description,
    keywords: [book.title, book.englishTitle, book.author, book.translator, book.tag, book.genre, "San Hô Books"].filter((k): k is string => !!k),
    alternates: { canonical: path },
    openGraph: {
      ...OG_BASE,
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
 * page only answers unknown books with a 404 and sends old addresses (the
 * store's product slugs) on to the title-only ones. The slug is read inside
 * a Suspense boundary so every book link shares one prefetched shell.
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
  // What search engines read about the book: the book (a product on sale: price, stock) and its breadcrumb.
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(bookJsonLd(found.book)) }} />;
}
