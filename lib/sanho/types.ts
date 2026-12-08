/** An image hosted on sanhobooks.com (served with `Access-Control-Allow-Origin: *`). */
export interface RemoteImage {
  /** Full-size original. */
  src: string;
  /** Pixel size of the original when it can be inferred, else 0. */
  width: number;
  height: number;
  alt: string;
  /** WordPress rendition ≥ 300px wide (thumbnails, WebGL spine sampling). */
  sm: string;
  /** WordPress rendition ≥ 768px wide (WebGL cover textures). */
  lg: string;
}

export type BookFormat = "paperback" | "hardcover";

export interface Book {
  id: number;
  /** The book page's address (`/book/<slug>`): the title alone, e.g. "thu-quan-anh-trang". */
  slug: string;
  /** The product's slug on sanhobooks.com (old addresses redirect from it). */
  storeSlug: string;
  title: string;
  subtitle: string | null;
  /** Its English title (the original, or its English edition's), from `englishTitles.ts`; searched too. */
  englishTitle: string | null;
  author: string | null;
  translator: string | null;
  genre: string | null;
  publisher: string | null;
  year: string | null;
  pages: number | null;
  isbn: string | null;
  format: BookFormat | null;
  /** Short label shown next to titles, e.g. "Bìa mềm" or a category. */
  tag: string;
  categories: { slug: string; name: string }[];
  isNew: boolean;
  isKids: boolean;
  comingSoon: boolean;
  inStock: boolean;
  /** Prices in VND. */
  price: number;
  regularPrice: number;
  blurb: string;
  /** The book page's copy, split into the sections the product description uses. */
  detail: BookDetail;
  permalink: string;
  /**
   * Physical size in centimetres: width, height, thickness. `exact` is false
   * when the width was guessed from the cover image's aspect ratio.
   */
  dims: { w: number; h: number; t: number; exact: boolean };
  cover: RemoteImage;
  back: RemoteImage | null;
  gallery: RemoteImage[];
  /** "Trang đọc thử": scans of the printed book's first pages, in order (often none). */
  samplePages: RemoteImage[];
  /** The printed design from `lib/sanho/designs.ts` (empty when the book has no entry). */
  design: BookDesign;
  /** Talks, podcasts and articles about the book (San Hô's posts, plus `lib/sanho/links.ts`). */
  links: BookLink[];
}

/**
 * Something about the book elsewhere: an event San Hô hosted, a podcast
 * episode, a recording, a review or news post, the author's own site.
 */
export interface BookLink {
  kind: "event" | "podcast" | "video" | "review" | "news" | "website";
  title: string;
  url: string;
  /** When it happened (events) or was published, `YYYY-MM-DD`. */
  date?: string;
  /** Where an event took place, e.g. "Hà Nội". */
  place?: string;
}

/** A book's long-form copy for its detail page. Any section may be empty. */
export interface BookDetail {
  /** "Giới thiệu nội dung": the description, in paragraphs. */
  description: string[];
  /** "Sách phù hợp với ai?": who the book is for. */
  audience: string[];
  /** "Trích …" / "Lời khen": quotations from or about the book, with who said them when given. */
  quotes: { text: string; by: string | null }[];
  /** "Về tác giả": the author's biography, in paragraphs. */
  aboutAuthor: string[];
  /** "⭐" lines and "Điểm nổi bật": short selling points. */
  highlights: string[];
  /** Print and edition facts from "Thông tin sách". */
  language: string | null;
  weight: string | null;
  /** Binding and paper ("Bìa mềm, giấy ivory; ruột giấy xốp …"). */
  materials: string | null;
  /** What comes with the book ("Tặng kèm 1 postcard …"). */
  gift: string | null;
}

/** A colour as `#rrggbb` (or `#rgb`). */
export type Hex = `#${string}`;

/**
 * A book's final printed design, as signed off for print. It drives the 3D
 * hardcover. Every field is optional: whatever is left out is worked out
 * from the cover photo, as for books without an entry.
 */
export interface BookDesign {
  /** Trim size and spine width, in cm. Overrides "Khổ" / "Số trang" from the store. */
  size?: { width: number; height: number; spine: number };
  /** Outside of the case: the cloth or printed paper on the spine and round the board edges. */
  case?: {
    color: Hex;
    /** Lettering and mark on the generated spine. Default: dark or light, whichever reads on `color`. */
    ink?: Hex;
  };
  endpaper?: {
    /** The endpaper sheet: plain inside the boards, printed with the San Hô logo on the free leaves. */
    color: Hex;
    /** Logo colour on the free leaves; `null` for plain endpapers with no logo. Default: cream (deeper tone on pale paper). */
    logo?: Hex | null;
  };
  /** Head, tail and fore-edge of the page block, e.g. for sprayed edges. Default: plain paper. */
  pageEdges?: Hex;
  /**
   * Artwork files: a path under `public/` (e.g. "/books/khi-co-the-noi-khong/spine.jpg")
   * or an image on sanhobooks.com.
   */
  art?: {
    /** The spine as printed, upright, letter tops towards the front cover. Default: generated from `case`. */
    spine?: string;
    /** Flat back cover. Default: the store's "bìa sau" photo, else typeset from the product copy. */
    back?: string;
  };
  /** Page colour for the "Màu sách" theme. Default: the colour that fills most of the front cover. */
  theme?: Hex;
  /** Featured books: the gallery image behind the book, matched against its URL (e.g. "/2.png"). */
  backdrop?: string;
}

export interface Post {
  id: number;
  title: string;
  excerpt: string;
  date: string;
  link: string;
  category: string | null;
  image: RemoteImage | null;
}

export interface FeaturedEntry {
  /** Index into `HomeData.books`. */
  index: number;
  backdrop: RemoteImage;
}

export interface HomeData {
  /** Shelf order. Featured books are consecutive, starting at index 0. */
  books: Book[];
  featured: FeaturedEntry[];
  /** Per book (same order as `books`): the artwork panel on its detail page, if it has a photo for one. */
  backdrops: (RemoteImage | null)[];
  posts: Post[];
}
