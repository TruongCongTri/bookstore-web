"use client";

import { useEffect, useId, useLayoutEffect, useRef, type RefObject } from "react";
import { createPortal } from "react-dom";
import { copy } from "@/lib/copy";
import { upper } from "@/lib/format";

/** "{n}" and "{title}" in one of the cart's sentences filled in. */
export const fillCopy = (text: string, n: number, title = "") => text.replaceAll("{n}", String(n)).replaceAll("{title}", title);

/**
 * Asked before a whole book goes out of the cart, all its copies at once (one copy taken out isn't asked about): a
 * small card beside what was pressed, the question, "take them all out" and "keep them" — focused first, so Enter
 * keeps them. Esc, a press anywhere else (which does nothing more) or "keep them" closes it, and the focus goes back
 * to where it was.
 */
export function ConfirmRemove({
  anchor,
  title,
  qty,
  onConfirm,
  onClose,
  fallback,
}: {
  /** What was pressed: the card stays beside it (above, or below when there's no room), following it if it moves. */
  anchor: HTMLElement;
  title: string;
  qty: number;
  onConfirm: () => void;
  onClose: () => void;
  /** Where the focus goes once the books are out, if what was pressed went with them. */
  fallback?: RefObject<HTMLElement | null>;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const keepRef = useRef<HTMLButtonElement>(null);
  const id = useId();

  useLayoutEffect(() => {
    let raf = 0;
    const place = () => {
      const el = ref.current;
      const a = anchor.getBoundingClientRect();
      if (el) {
        const w = el.offsetWidth;
        const h = el.offsetHeight;
        const above = a.top - h - 10 >= 8;
        // Running on from where it was pressed (into the summary beside it), unless that would leave the screen.
        const left = Math.max(8, Math.min(a.left - 12, window.innerWidth - w - 8));
        const top = above ? a.top - h - 10 : Math.min(a.bottom + 10, window.innerHeight - h - 8);
        el.style.transform = `translate3d(${left.toFixed(1)}px, ${top.toFixed(1)}px, 0)`;
      }
      raf = requestAnimationFrame(place);
    };
    place();
    return () => cancelAnimationFrame(raf);
  }, [anchor]);

  // The way to keep the books has the focus while it asks. Closed from inside (a choice, or Esc), the focus goes back
  // to what was pressed, or, if that has gone with the books, to `fallback`. (A layout effect: its cleanup still sees
  // the card, and where the focus is.)
  useLayoutEffect(() => {
    const card = ref.current;
    const otherwise = fallback?.current ?? null;
    keepRef.current?.focus({ preventScroll: true });
    return () => {
      if (!card?.contains(document.activeElement)) return;
      // Once the page has caught up (the books may be going out with what was pressed). If the card is still there,
      // it wasn't closed (asked again from elsewhere, or a development re-run of this effect): the focus stays in it.
      requestAnimationFrame(() => {
        if (card.isConnected) return;
        (anchor.isConnected ? anchor : otherwise)?.focus({ preventScroll: true });
      });
    };
  }, [anchor, fallback]);

  // Esc closes it (and only it, not the cart under it); so does a press anywhere else, which goes no further (its
  // click isn't taken as anything: not as opening a book in the pile, say).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      onClose();
    };
    const onDown = (e: PointerEvent) => {
      if (ref.current?.contains(e.target as Node)) return;
      e.stopPropagation();
      const eat = (ev: MouseEvent) => {
        ev.preventDefault();
        ev.stopPropagation();
        window.removeEventListener("click", eat, true);
      };
      window.addEventListener("click", eat, true);
      window.setTimeout(() => window.removeEventListener("click", eat, true), 800);
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("pointerdown", onDown, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("pointerdown", onDown, true);
    };
  }, [onClose]);

  return createPortal(
    <div ref={ref} role="alertdialog" aria-labelledby={id} className="confirm-pop" data-ui>
      <p id={id} className="confirm-pop-q">
        {fillCopy(copy.cartPage.removeAllAsk, qty, title)}
      </p>
      <div className="confirm-pop-acts">
        <button type="button" className="confirm-pop-yes" onClick={onConfirm}>
          {upper(fillCopy(copy.cartPage.removeAllYes, qty))}
        </button>
        <button ref={keepRef} type="button" onClick={onClose}>
          {upper(copy.cartPage.removeAllNo)}
        </button>
      </div>
    </div>,
    document.body,
  );
}
