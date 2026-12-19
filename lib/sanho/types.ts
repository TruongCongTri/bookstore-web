/*
 * What the site's pages and the 3D scene read: the API's resources
 * (lib/api/contracts.ts) put together by the server's data layer (lib/data).
 * A book comes in two parts: `Book`, what every listing, filter and 3D book
 * needs (its summary, offer and design), sent with the page; and
 * `BookDetail`, its page's long copy and photos, fetched when the page is
 * read.
 */
import type { BookFormat, BookLink, Hex, ImageAsset, PostBlock, PostImage, PostInline, PostKind } from "@/lib/api/contracts";
import type { ShelfSlug } from "./shelves";

export type { BookFormat, BookLink, Hex, PostBlock, PostImage, PostInline, PostKind };

/** A picture with the renditions the site uses (served with `Access-Control-Allow-Origin: *`, for WebGL). */
export type RemoteImage = ImageAsset;

export interface Book {
  id: number;
  /** The book page's address (`/book/<slug>`): the title alone, e.g. "thu-quan-anh-trang". */
  slug: string;
  /** The product's slug in the store (old addresses redirect from it). */
  storeSlug: string;
  title: string;
  subtitle: string | null;
  /** Its English title (the original, or its English edition's); searched too. */
  englishTitle: string | null;
  /** One or more names, comma-separated. */
  author: string | null;
  translator: string | null;
  genre: string | null;
  publisher: string | null;
  year: string | null;
  pages: number | null;
  isbn: string | null;
  format: BookFormat | null;
  /** Its category's name ("Thể loại"), shown next to titles: "Văn học". */
  tag: string;
  /** The shelf it wears (`/tu-sach/<slug>`): its creature on its pages; null for none (the coral). */
  shelf: ShelfSlug | null;
  isKids: boolean;
  /** Not out yet: shown, not sold. */
  comingSoon: boolean;
  inStock: boolean;
  /** Prices in VND. */
  price: number;
  regularPrice: number;
  /** The book in a paragraph: typeset on the 3D book's back cover when it has no picture of one. */
  blurb: string;
  /**
   * Physical size in centimetres: width, height, thickness. `exact` is false
   * when the width was guessed from the cover image's aspect ratio.
   */
  dims: { w: number; h: number; t: number; exact: boolean };
  cover: RemoteImage;
  /** The back cover's print file or photo (`design.art.back` says which: it is set for a print file). */
  back: RemoteImage | null;
  /** The printed design the 3D book is drawn with (empty: worked out from the cover). */
  design: BookDesign;
  /** The picture beside the book on its page; null for a plain panel. */
  backdrop: RemoteImage | null;
}

/** A book's page: its long copy, photos and sample pages (`GET /api/books/{id}/detail`). Any section may be empty. */
export interface BookDetail {
  bookId: number;
  /** "Giới thiệu nội dung": the description, in paragraphs. */
  description: string[];
  /** "Sách phù hợp với ai?": who the book is for. */
  audience: string[];
  /** Quotations from or about the book, with who said them when given. */
  quotes: { text: string; by: string | null }[];
  /** "Về tác giả": the author's biography, in paragraphs. */
  aboutAuthor: string[];
  /** Short selling points. */
  highlights: string[];
  language: string | null;
  weight: string | null;
  /** Binding and paper ("Bìa mềm, giấy ivory; ruột giấy xốp …"). */
  materials: string | null;
  /** What comes with the book ("Tặng kèm 1 postcard …"). */
  gift: string | null;
  gallery: RemoteImage[];
  /** "Trang đọc thử": scans of the printed book's first pages, in order (often none). */
  samplePages: RemoteImage[];
  /** Talks, podcasts and articles about the book. */
  links: BookLink[];
  /** The product's page in the store. */
  permalink: string;
}

/**
 * A book's printed design, which drives the 3D hardcover. Every field is
 * optional: whatever is left out is worked out from the cover picture.
 */
export interface BookDesign {
  /** Outside of the case: the cloth or printed paper on the spine and round the board edges. */
  case?: {
    color: Hex;
    /** Lettering and mark on the generated spine. Default: dark or light, whichever reads on `color`. */
    ink?: Hex;
  };
  endpaper?: {
    /** The endpaper sheet: plain inside the boards, printed with the San Hô coral on the free leaves. */
    color: Hex;
    /** The coral's colour; `null` for plain endpapers. Default: cream (a deeper tone on pale paper). */
    logo?: Hex | null;
  };
  /** Head, tail and fore-edge of the page block, e.g. for sprayed edges. Default: plain paper. */
  pageEdges?: Hex;
  /** Print files, drawn as they are. */
  art?: {
    /** The spine, upright, letter tops towards the front cover. Default: generated from `case`. */
    spine?: string;
    /** The flat back cover. Default: the photo of the back, else typeset from `blurb`. */
    back?: string;
  };
  /** Page colour for the "Màu sách" theme. Default: the colour that fills most of the front cover. */
  theme?: Hex;
  /**
   * The front cover's own colours, where the API has read them off its picture: `edge` along its spine side (the
   * case's, without `case`) and `main`, what fills most of it (the endpapers' and the theme's, without theirs).
   * Default: read off the cover in the browser.
   */
  coverColors?: { edge: Hex; main: Hex };
}

export interface Post {
  id: number;
  /** Its address here: `/diem-sach/<slug>`. */
  slug: string;
  title: string;
  excerpt: string;
  date: string;
  /** Where it was first published. */
  link: string;
  category: string | null;
  image: RemoteImage | null;
}

/** A post as the blog's lists show it. */
export interface PostSummary extends Post {
  kind: PostKind;
  modified: string;
  /** Minutes to read it. */
  minutes: number;
}

/** A post, whole: its page here (`/diem-sach/<slug>`), and the books it is about. */
export interface BlogPost extends PostSummary {
  body: PostBlock[];
  bookIds: number[];
}

/** Điểm sách's own words (its page, `GET /store/pages/diem-sach`): shown on the blog's page and the home page's section. */
export interface BlogPage {
  label: string;
  title: string;
  /** In paragraphs; the home page shows the first. */
  intro: string[];
  description: string;
}

export interface FeaturedEntry {
  /** Index into `HomeData.books`. */
  index: number;
  /** The shelf whose section of the tour this is. */
  shelf: ShelfSlug;
  /** The picture behind the book on the tour. */
  backdrop: RemoteImage;
}

export interface HomeData {
  /** Shelf order. Featured books are consecutive, starting at index 0. */
  books: Book[];
  featured: FeaturedEntry[];
  posts: Post[];
  /** Null if the API has no blog page (the section then goes by its name alone). */
  blog: BlogPage | null;
}
