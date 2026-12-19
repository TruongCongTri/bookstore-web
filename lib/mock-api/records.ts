/*
 * What the stand-in backend keeps about each product and post: everything
 * it reads from the store, before its handlers (handlers.ts) cut it into the
 * API's resources. Nothing outside lib/mock-api reads these.
 */
import type { BookFormat, BookLink, Hex, ImageAsset, PostBlock, PostKind } from "@/lib/api/contracts";

export interface DetailRecord {
  description: string[];
  audience: string[];
  quotes: { text: string; by: string | null }[];
  aboutAuthor: string[];
  highlights: string[];
  language: string | null;
  weight: string | null;
  materials: string | null;
  gift: string | null;
}

/** A book's printed design, as the designers sign it off (seeds/designs.ts). */
export interface DesignRecord {
  /** Trim size and spine width, in cm. Overrides "Khổ" / "Số trang" from the store. */
  size?: { width: number; height: number; spine: number };
  case?: { color: Hex; ink?: Hex };
  endpaper?: { color: Hex; logo?: Hex | null };
  pageEdges?: Hex;
  /** Print files: a path under `public/` (e.g. "/books/khi-co-the-noi-khong/spine.jpg") or an image on sanhobooks.com. */
  art?: { spine?: string; back?: string };
  theme?: Hex;
  /** The gallery picture beside the book on its page, matched against its URL (e.g. "/2.png"). */
  backdrop?: string;
}

export interface ProductRecord {
  id: number;
  slug: string;
  storeSlug: string;
  title: string;
  subtitle: string | null;
  englishTitle: string | null;
  author: string | null;
  translator: string | null;
  genre: string | null;
  publisher: string | null;
  year: string | null;
  pages: number | null;
  isbn: string | null;
  format: BookFormat | null;
  /** The category it is filed under, by name ("Văn học"), worked out from the store's categories and its copy. */
  tag: string;
  categories: { slug: string; name: string }[];
  shelf: string | null;
  isNew: boolean;
  isKids: boolean;
  comingSoon: boolean;
  inStock: boolean;
  price: number;
  regularPrice: number;
  blurb: string;
  detail: DetailRecord;
  permalink: string;
  dims: { w: number; h: number; t: number; exact: boolean };
  cover: ImageAsset;
  back: ImageAsset | null;
  gallery: ImageAsset[];
  samplePages: ImageAsset[];
  design: DesignRecord;
  /** The colours read off its cover (seeds/coverColours.ts); null for a cover not read yet. */
  coverColors: { edge: Hex; main: Hex } | null;
  links: BookLink[];
}

export interface PostRecord {
  id: number;
  slug: string;
  title: string;
  excerpt: string;
  date: string;
  link: string;
  category: string | null;
  image: ImageAsset | null;
}

export interface BlogRecord extends PostRecord {
  kind: PostKind;
  modified: string;
  minutes: number;
  body: PostBlock[];
}
