import type { SiteSettingsDto } from "./api/contracts";
import { SHELVES_PATH, shelfPath, type Shelf } from "./sanho/shelves";
import type { BlogPost, Book, BookDetail, Post } from "./sanho/types";
import { absolute, BLOG_PATH, SITE_URL } from "./site";

/*
 * Structured data (schema.org JSON-LD) for search engines: the shop and its
 * search box on the home page, with the books on its shelf; on a book's
 * page the book itself — a book and a product on sale, with its price and
 * stock — and where it sits in the site (on its shelf); on the shelves'
 * pages, each shelf and its books; on Điểm sách, the blog and each post.
 * Who the shop is comes from the API's site settings (`GET /store/site`).
 */

type Site = Pick<SiteSettingsDto, "name" | "description" | "storeUrl">;

const STORE_ID = `${SITE_URL}/#store`;
const store = (site: Site) => ({ "@type": "BookStore", "@id": STORE_ID, name: site.name, url: absolute("/") }) as const;

const plain = (s: string, max: number) => {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length <= max ? t : `${t.slice(0, max - 1).replace(/\s+\S*$/, "")}…`;
};

/** A book's short description: its blurb, else its description's first paragraph, about a snippet long. */
export function bookSummary(book: Book, max = 160, detail?: BookDetail | null) {
  const text = book.blurb || detail?.description[0] || book.subtitle || book.title;
  return plain(text, max);
}

/** The home page: the shop, its search (the shelf's `?q=`) and the books on the shelf, in order. */
export function homeJsonLd(site: Site, books: Book[]) {
  return {
    "@context": "https://schema.org",
    "@graph": [
      { ...store(site), description: site.description, sameAs: [site.storeUrl] },
      {
        "@type": "WebSite",
        "@id": `${SITE_URL}/#website`,
        url: absolute("/"),
        name: site.name,
        inLanguage: "vi",
        publisher: { "@id": STORE_ID },
        potentialAction: {
          "@type": "SearchAction",
          target: { "@type": "EntryPoint", urlTemplate: `${absolute("/")}?q={search_term_string}` },
          "query-input": "required name=search_term_string",
        },
      },
      {
        name: `Tủ sách ${site.name}`,
        ...bookList(books),
      },
    ],
  };
}

const availability = (b: Book) =>
  b.comingSoon ? "https://schema.org/PreOrder" : b.inStock ? "https://schema.org/InStock" : "https://schema.org/OutOfStock";

/** A book's page: the book (also a product on sale) and the breadcrumb to it (by its shelf, when it is on one). */
export function bookJsonLd(site: Site, book: Book, { detail, shelf }: { detail?: BookDetail | null; shelf?: Shelf }) {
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
        description: bookSummary(book, 500, detail),
        image: [book.cover.src, ...(detail?.gallery ?? []).slice(0, 3).map((g) => g.src)],
        inLanguage: "vi",
        ...(book.author ? { author: people(book.author) } : {}),
        ...(book.translator ? { translator: people(book.translator) } : {}),
        ...(isbn ? { isbn, ...(isbn.length === 13 ? { gtin13: isbn } : {}) } : {}),
        ...(book.pages ? { numberOfPages: book.pages } : {}),
        ...(book.format ? { bookFormat: book.format === "hardcover" ? "https://schema.org/Hardcover" : "https://schema.org/Paperback" } : {}),
        ...(book.year ? { datePublished: book.year } : {}),
        ...(book.genre || book.tag ? { genre: book.genre || book.tag } : {}),
        publisher: { "@type": "Organization", name: book.publisher || site.name },
        brand: { "@type": "Brand", name: site.name },
        sku: String(book.id),
        offers: {
          "@type": "Offer",
          url,
          priceCurrency: "VND",
          price: book.price,
          availability: availability(book),
          itemCondition: "https://schema.org/NewCondition",
          seller: { "@id": STORE_ID },
        },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: crumbs([
          [site.name, absolute("/")],
          ...(shelf ? ([[shelf.title, absolute(shelfPath(shelf.slug))]] as const) : []),
          [book.title, url],
        ]),
      },
    ],
  };
}

const crumbs = (items: readonly (readonly [string, string])[]) =>
  items.map(([name, item], i) => ({ "@type": "ListItem", position: i + 1, name, item }));

const bookList = (books: Book[]) => ({
  "@type": "ItemList",
  numberOfItems: books.length,
  itemListElement: books.map((b, i) => ({ "@type": "ListItem", position: i + 1, url: absolute(`/book/${b.slug}`), name: b.title })),
});

/** A shelf's page: a collection of books, and the breadcrumb to it. */
export function shelfJsonLd(site: Site, shelf: Shelf, books: Book[], description: string) {
  const url = absolute(shelfPath(shelf.slug));
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CollectionPage",
        "@id": `${url}#page`,
        url,
        name: shelf.title,
        alternateName: shelf.english,
        description,
        inLanguage: "vi",
        isPartOf: { "@type": "WebSite", "@id": `${SITE_URL}/#website`, name: site.name, url: absolute("/") },
        mainEntity: bookList(books),
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: crumbs([
          [site.name, absolute("/")],
          ["Tủ sách", absolute(SHELVES_PATH)],
          [shelf.title, url],
        ]),
      },
    ],
  };
}

/** The shelves' page: the list of shelves. */
export function shelvesJsonLd(site: Site, shelves: { shelf: Shelf; count: number }[], description: string) {
  const url = absolute(SHELVES_PATH);
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CollectionPage",
        "@id": `${url}#page`,
        url,
        name: `Tủ sách ${site.name}`,
        description,
        inLanguage: "vi",
        isPartOf: { "@type": "WebSite", "@id": `${SITE_URL}/#website`, name: site.name, url: absolute("/") },
        mainEntity: {
          "@type": "ItemList",
          numberOfItems: shelves.length,
          itemListElement: shelves.map(({ shelf }, i) => ({ "@type": "ListItem", position: i + 1, url: absolute(shelfPath(shelf.slug)), name: shelf.title })),
        },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: crumbs([
          [site.name, absolute("/")],
          ["Tủ sách", url],
        ]),
      },
    ],
  };
}

/** Điểm sách: the blog (its posts, newest first) and the breadcrumb to it. */
export function blogJsonLd(site: Site, posts: Post[], description: string) {
  const url = absolute(BLOG_PATH);
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Blog",
        "@id": `${url}#blog`,
        url,
        name: `Điểm sách — ${site.name}`,
        description,
        inLanguage: "vi",
        publisher: { "@id": STORE_ID },
        blogPost: posts.map((p) => ({ "@type": "BlogPosting", headline: p.title, url: absolute(`${BLOG_PATH}/${p.slug}`), datePublished: p.date })),
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: crumbs([
          [site.name, absolute("/")],
          ["Điểm sách", url],
        ]),
      },
    ],
  };
}

/** A post: the article (its words, its picture, when it was written and changed) and where it sits. */
export function blogPostJsonLd(site: Site, post: BlogPost) {
  const url = absolute(`${BLOG_PATH}/${post.slug}`);
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BlogPosting",
        "@id": `${url}#post`,
        url,
        headline: plain(post.title, 110),
        description: plain(post.excerpt, 300),
        datePublished: post.date,
        dateModified: post.modified,
        inLanguage: "vi",
        ...(post.image ? { image: post.image.src } : {}),
        ...(post.category ? { articleSection: post.category } : {}),
        timeRequired: `PT${post.minutes}M`,
        author: { "@id": STORE_ID, "@type": "Organization", name: site.name },
        publisher: { "@id": STORE_ID },
        isPartOf: { "@id": `${absolute(BLOG_PATH)}#blog` },
        sameAs: post.link,
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: crumbs([
          [site.name, absolute("/")],
          ["Điểm sách", absolute(BLOG_PATH)],
          [post.title, url],
        ]),
      },
    ],
  };
}
