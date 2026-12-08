import type { Book } from "./sanho/types";
import { absolute, SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "./site";

/*
 * Structured data (schema.org JSON-LD) for search engines: the shop and its
 * search box on the home page, with the books on its shelf; and on a book's
 * page the book itself — a book and a product on sale, with its price and
 * stock — and where it sits in the site.
 */

const STORE = { "@type": "BookStore", "@id": `${SITE_URL}/#store`, name: SITE_NAME, url: absolute("/") } as const;

const plain = (s: string, max: number) => {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length <= max ? t : `${t.slice(0, max - 1).replace(/\s+\S*$/, "")}…`;
};

/** A book's short description: its blurb, else its description's first paragraph, about a snippet long. */
export function bookSummary(book: Book, max = 160) {
  const text = book.blurb || book.detail.description[0] || book.subtitle || book.title;
  return plain(text, max);
}

/** The home page: the shop, its search (the shelf's `?q=`) and the books on the shelf, in order. */
export function homeJsonLd(books: Book[]) {
  return {
    "@context": "https://schema.org",
    "@graph": [
      { ...STORE, description: SITE_DESCRIPTION, sameAs: ["https://sanhobooks.com"] },
      {
        "@type": "WebSite",
        "@id": `${SITE_URL}/#website`,
        url: absolute("/"),
        name: SITE_NAME,
        inLanguage: "vi",
        publisher: { "@id": STORE["@id"] },
        potentialAction: {
          "@type": "SearchAction",
          target: { "@type": "EntryPoint", urlTemplate: `${absolute("/")}?q={search_term_string}` },
          "query-input": "required name=search_term_string",
        },
      },
      {
        "@type": "ItemList",
        name: "Tủ sách San Hô Books",
        numberOfItems: books.length,
        itemListElement: books.map((b, i) => ({ "@type": "ListItem", position: i + 1, url: absolute(`/book/${b.slug}`), name: b.title })),
      },
    ],
  };
}

const availability = (b: Book) =>
  b.comingSoon ? "https://schema.org/PreOrder" : b.inStock ? "https://schema.org/InStock" : "https://schema.org/OutOfStock";

/** A book's page: the book (also a product on sale) and the breadcrumb to it. */
export function bookJsonLd(book: Book) {
  const url = absolute(`/book/${book.slug}`);
  const isbn = book.isbn?.replace(/[^0-9Xx]/g, "") || null;
  const names = [...new Set([book.englishTitle, book.subtitle].filter((n): n is string => !!n && n !== book.title))];
  const people = (s: string | null) => (s ? s.split(/\s*,\s*/).filter(Boolean).map((name) => ({ "@type": "Person", name })) : undefined);
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": ["Book", "Product"],
        "@id": `${url}#book`,
        url,
        name: book.title,
        ...(names.length ? { alternateName: names } : {}),
        description: bookSummary(book, 500),
        image: [book.cover.src, ...book.gallery.slice(0, 3).map((g) => g.src)],
        inLanguage: "vi",
        ...(book.author ? { author: people(book.author) } : {}),
        ...(book.translator ? { translator: people(book.translator) } : {}),
        ...(isbn ? { isbn, ...(isbn.length === 13 ? { gtin13: isbn } : {}) } : {}),
        ...(book.pages ? { numberOfPages: book.pages } : {}),
        ...(book.format ? { bookFormat: book.format === "hardcover" ? "https://schema.org/Hardcover" : "https://schema.org/Paperback" } : {}),
        ...(book.year ? { datePublished: book.year } : {}),
        ...(book.genre || book.tag ? { genre: book.genre || book.tag } : {}),
        publisher: { "@type": "Organization", name: book.publisher || SITE_NAME },
        brand: { "@type": "Brand", name: SITE_NAME },
        sku: String(book.id),
        offers: {
          "@type": "Offer",
          url,
          priceCurrency: "VND",
          price: book.price,
          availability: availability(book),
          itemCondition: "https://schema.org/NewCondition",
          seller: { "@id": STORE["@id"] },
        },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: SITE_NAME, item: absolute("/") },
          { "@type": "ListItem", position: 2, name: book.title, item: url },
        ],
      },
    ],
  };
}
