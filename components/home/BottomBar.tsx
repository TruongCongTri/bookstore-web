"use client";

import { useEffect, useRef, useState } from "react";
import { copy } from "@/lib/copy";
import { formatPrice, upper } from "@/lib/format";
import { isFiltered, matchBooks } from "@/lib/catalogFilter";
import type { Book } from "@/lib/sanho/types";
import { Price } from "./Price";
import { useHome, useHomeActions, useHomeStore } from "./store";

export function BottomBar({ books }: { books: Book[] }) {
  const store = useHomeStore();
  const current = useHome((s) => s.current);
  const stageActive = useHome((s) => s.stageActive);
  const ready = useHome((s) => s.sceneReady);
  const detail = useHome((s) => s.detail);
  const cartView = useHome((s) => s.cartView);
  // The shelf with nothing matching shows no book, so there's none to buy or open.
  const emptyShelf = useHome((s) => s.phase === "shelf" && !s.detail && isFiltered(s.filter) && matchBooks(books, books.map((_, i) => i), s.filter).length === 0);
  const actions = useHomeActions();
  const book = books[current] as Book | undefined;
  const [justAdded, setJustAdded] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // A book page read past its introduction: "Đọc thử" asks where to open the book.
  const [askedFor, setAskedFor] = useState<number | null>(null);
  // (Asked for this book on this page only: another book, or off the page, and the question no longer stands.)
  const choosing = detail && askedFor === current;
  const setChoosing = (on: boolean | ((was: boolean) => boolean)) =>
    setAskedFor((typeof on === "function" ? on(choosing) : on) ? current : null);
  const choiceRef = useRef<HTMLDivElement>(null);

  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (!choosing) return;
    const onDown = (e: PointerEvent) => {
      if (!choiceRef.current?.contains(e.target as Node)) setChoosing(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setChoosing(false);
      }
    };
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey, true);
    };
    // setChoosing is rebuilt each render; what matters is whether the question is open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [choosing]);

  if (!book) return null;
  const visible = ready && stageActive && !cartView && !emptyShelf;
  const canBuy = book.inStock && !book.comingSoon;

  const add = () => {
    if (!canBuy) return;
    store.set((s) => ({ cart: [...s.cart, book.id] }));
    setJustAdded(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setJustAdded(false), 1600);
  };

  return (
    <div
      data-ui
      aria-hidden={!visible}
      inert={!visible}
      className="fixed inset-x-0 bottom-0 z-40 flex items-end justify-between gap-4 px-2 pb-3 transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform md:px-4 md:pb-4"
      style={{ transform: visible ? "none" : "translateY(calc(100% + 24px))" }}
    >
      <button
        type="button"
        onClick={add}
        disabled={!canBuy}
        aria-label={canBuy ? `${copy.addToCart}: ${book.title}, ${formatPrice(book.price)}` : `${book.title}: ${copy.outOfStock}`}
        className="bar-buy t-label flex min-w-0 items-center gap-2 text-left disabled:cursor-not-allowed"
      >
        <span className="shrink-0">[{justAdded ? "✓" : canBuy ? "+" : "–"}]</span>
        <span key={book.id} className="flex min-w-0 animate-[label-in_0.5s_var(--ease-out-expo)_both] items-center gap-2.5">
          {/* On phones the marquee already shows the title; keep just the price. */}
          <span className="hidden truncate sm:inline">{upper(book.title)}</span>
          {canBuy && !justAdded ? (
            <Price value={book.price} regular={book.regularPrice} className="bar-price shrink-0" />
          ) : (
            <span className="shrink-0 text-ink-soft">
              <span className="hidden sm:inline">— </span>
              {justAdded ? upper(copy.added) : !book.inStock ? upper(copy.outOfStock) : upper(copy.comingSoon)}
            </span>
          )}
        </span>
      </button>

      <div ref={choiceRef} className="relative flex shrink-0 items-center gap-3">
        <button
          type="button"
          className="t-label"
          aria-expanded={detail ? choosing : undefined}
          onClick={() => {
            if (detail && actions.readPlace(current) === "away") setChoosing((c) => !c);
            else actions.openBook(current);
          }}
        >
          {upper(copy.lookInside)} [+]
        </button>
        {choosing && (
          <div role="dialog" aria-label={copy.reader.where} className="read-choice">
            <p className="read-choice-q">{copy.reader.where}</p>
            <button
              type="button"
              className="read-choice-opt"
              autoFocus
              onClick={() => {
                setChoosing(false);
                actions.openAtIntro(current);
              }}
            >
              ↑ {upper(copy.reader.backToIntro)}
            </button>
            <button
              type="button"
              className="read-choice-opt"
              onClick={() => {
                setChoosing(false);
                actions.openBook(current, { center: true });
              }}
            >
              ◎ {upper(copy.reader.openCenter)}
            </button>
          </div>
        )}
        {!detail && (
          <>
            <span aria-hidden className="h-3 w-px bg-current opacity-30" />
            <button type="button" className="t-label" onClick={() => actions.openDetail(current)}>
              {upper(copy.details)} [+]
            </button>
          </>
        )}
      </div>
    </div>
  );
}
