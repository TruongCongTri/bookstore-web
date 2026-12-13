import Image from "next/image";
import Link from "next/link";
import { Price } from "@/components/home/Price";
import { MotifMark } from "@/components/marks/MotifMark";
import { copy } from "@/lib/copy";
import { upper } from "@/lib/format";
import type { ShelfBook } from "@/lib/sanho/shelfBook";
import { shelfBySlug, type ShelfSlug } from "@/lib/sanho/shelves";

/**
 * A shelf's books, face out, where the 3D shelf can't stand (no WebGL, no
 * JavaScript): cover, what the book is to the shelf (its chamber, its
 * subject…), title, author and price, each to its page. A book that wears
 * another shelf's creature (a Giới pick on its category's shelf) shows it
 * on its cover.
 */
export function ShelfBooks({ shelf, books, hrefOf }: { shelf: ShelfSlug; books: ShelfBook[]; hrefOf: (b: ShelfBook) => string }) {
  return (
    <ol className="shelf-grid" data-shelf-list={shelf}>
      {books.map((b) => {
        const also = b.also ? shelfBySlug(b.also) : undefined;
        return (
          <li key={b.id}>
            <Link href={hrefOf(b)} className="shelf-card">
              <div className="shelf-card-cover">
                <Image
                  src={b.cover.src}
                  alt=""
                  fill
                  sizes="(min-width: 1440px) 18vw, (min-width: 1024px) 23vw, (min-width: 640px) 31vw, 47vw"
                />
                {also && (
                  <span data-shelf={also.slug} className="shelf-card-badge">
                    <MotifMark motif={also.motif} label={`Cũng trong ${also.title}`} />
                  </span>
                )}
              </div>
              <p className="t-label text-[11px] text-ink-soft">[ {upper(b.label)} ]</p>
              <h3 className="shelf-card-title">{b.title}</h3>
              {b.englishTitle && (
                <p lang="en" className="shelf-card-sub italic">
                  {b.englishTitle}
                </p>
              )}
              {b.author && <p className="shelf-card-sub">{b.author}</p>}
              {b.comingSoon ? (
                <p className="shelf-card-status">{copy.formats.soon}</p>
              ) : !b.inStock ? (
                <p className="shelf-card-status">{copy.catalog.stocks.soldOut}</p>
              ) : (
                <Price value={b.price} regular={b.regularPrice} className="text-[19px]" />
              )}
            </Link>
          </li>
        );
      })}
    </ol>
  );
}
