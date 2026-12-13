"use client";

import { useEffect, useRef, useState } from "react";
import { addCopies } from "@/lib/cart";
import { copy } from "@/lib/copy";
import { upper } from "@/lib/format";
import { isFiltered, matchBooks } from "@/lib/catalogFilter";
import type { Book } from "@/lib/sanho/types";
import { BuyControl } from "./BuyControl";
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
  // A book page read past its introduction: "Đọc thử" asks where to open the book.
  const [askedFor, setAskedFor] = useState<number | null>(null);
  // (Asked for this book on this page only: another book, or off the page, and the question no longer stands.)
  const choosing = detail && askedFor === current;
  const setChoosing = (on: boolean | ((was: boolean) => boolean)) =>
    setAskedFor((typeof on === "function" ? on(choosing) : on) ? current : null);
  const choiceRef = useRef<HTMLDivElement>(null);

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

  return (
    <div
      data-ui
      aria-hidden={!visible}
      inert={!visible}
      className="fixed inset-x-0 bottom-0 z-40 flex items-center justify-between gap-4 px-2 pb-3 transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform md:px-4 md:pb-4"
      style={{ transform: visible ? "none" : "translateY(calc(100% + 24px))" }}
    >
      {/* Buy the book in front (how many copies after it); text on frosted chips, so it reads over any artwork. */}
      <BuyControl key={book.id} book={book} onAdd={(n) => store.set((s) => ({ cart: addCopies(s.cart, book.id, n) }))} />

      <div ref={choiceRef} className="art-label relative flex shrink-0 items-center gap-3">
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
