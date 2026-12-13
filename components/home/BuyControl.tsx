"use client";

import { useEffect, useRef, useState } from "react";
import { MAX_QTY } from "@/lib/cart";
import { copy } from "@/lib/copy";
import { formatPrice, upper } from "@/lib/format";
import type { Book } from "@/lib/sanho/types";

type BuyableBook = Pick<Book, "id" | "title" | "price" | "regularPrice" | "inStock" | "comingSoon">;
import { Price } from "./Price";
import { QtyMenu } from "./QtyMenu";

/**
 * A bar's buy control: "[+] TITLE (price)" adds the book, and the quantity after it says how many copies (one, unless
 * changed; back to one for each new book: give it `key={book.id}`). Added, the price pill says so for a moment in its
 * own place: the pill keeps its size, so the bar doesn't jump.
 */
export function BuyControl({ book, onAdd }: { book: BuyableBook; onAdd: (qty: number) => void }) {
  const [qty, setQty] = useState(1);
  const [justAdded, setJustAdded] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const canBuy = book.inStock && !book.comingSoon;

  const add = () => {
    if (!canBuy) return;
    onAdd(qty);
    setJustAdded(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setJustAdded(false), 1600);
  };

  return (
    <div className="art-label bar-buy-group flex min-w-0 items-center gap-2" data-pill={canBuy ? "" : undefined}>
      <button
        type="button"
        onClick={add}
        disabled={!canBuy}
        aria-label={canBuy ? `${copy.addToCart}: ${book.title}, ${qty} × ${formatPrice(book.price)}` : `${book.title}: ${copy.outOfStock}`}
        className="bar-buy t-label flex min-w-0 items-center gap-2 text-left disabled:cursor-not-allowed"
      >
        <span className="shrink-0">[{justAdded ? "✓" : canBuy ? "+" : "–"}]</span>
        <span className="flex min-w-0 animate-[label-in_0.5s_var(--ease-out-expo)_both] items-center gap-2.5">
          {/* On phones the marquee or strip already shows the title; keep just the price. */}
          <span className="hidden truncate sm:inline">{upper(book.title)}</span>
          {canBuy ? (
            // The price and "added" share one place: the pill keeps the price's size whichever shows.
            <span className="bar-slot shrink-0" data-added={justAdded ? "" : undefined}>
              <Price value={book.price} regular={book.regularPrice} className="bar-price" />
              <span className="bar-added" aria-hidden={!justAdded}>
                ✓ {upper(copy.added)}
              </span>
            </span>
          ) : (
            <span className="shrink-0 text-ink-soft">
              <span className="hidden sm:inline">— </span>
              {!book.inStock ? upper(copy.outOfStock) : upper(copy.comingSoon)}
            </span>
          )}
        </span>
      </button>
      {canBuy && (
        <span className="bar-qty t-label flex shrink-0 items-center">
          <span aria-hidden className="opacity-60">
            ×
          </span>
          <QtyMenu
            value={qty}
            max={MAX_QTY}
            onChange={setQty}
            label={`${copy.cartPage.quantity}: ${book.title}`}
            className="bar-qty-menu"
          />
        </span>
      )}
      {/* Said aloud once added (the pill's own text is only seen). */}
      <span className="sr-only" aria-live="polite">
        {justAdded ? `${copy.added}: ${book.title}${qty > 1 ? ` × ${qty}` : ""}` : ""}
      </span>
    </div>
  );
}
