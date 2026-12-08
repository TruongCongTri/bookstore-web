"use client";

import { useSyncExternalStore, type RefObject } from "react";
import { setSoundOn, soundOn, subscribeSound } from "@/lib/bookSound";
import { copy } from "@/lib/copy";
import { upper } from "@/lib/format";
import type { Book } from "@/lib/sanho/types";
import { useHome, useHomeActions } from "./store";

/**
 * The reader's controls (Stripe Press's look-inside bar), at the foot of the
 * open book: which book, back and forward a spread, where you are, the page
 * up close (to read it), the book's sounds on or off, and shutting it. And,
 * once the sample's last page is reached, "[ × ] Đóng sách" on that page
 * itself. The stage keeps both in place.
 */
export function ReaderBar({
  books,
  barRef,
  endRef,
}: {
  books: Book[];
  barRef: RefObject<HTMLDivElement | null>;
  endRef: RefObject<HTMLButtonElement | null>;
}) {
  const reading = useHome((s) => s.reading);
  const actions = useHomeActions();
  const sound = useSyncExternalStore(subscribeSound, soundOn, () => true);
  const book = reading ? books[reading.index] : null;
  const open = !!reading;
  const spread = reading?.spread ?? 0;
  const max = reading?.max ?? 1;
  const zoom = !!reading?.zoom;

  return (
    <>
      <div
        ref={barRef}
        data-ui
        data-open={open ? "" : undefined}
        role="toolbar"
        aria-label={copy.reader.label}
        aria-hidden={!open}
        inert={!open}
        className="reader-bar"
      >
        <span className="reader-title">
          [ {upper(copy.reader.label)}
          {book ? ` · ${upper(book.title)}` : ""} ]
        </span>
        <button
          type="button"
          className="reader-btn"
          onClick={() => actions.turnPage(-1)}
          disabled={spread <= 0}
          aria-label={copy.reader.prev}
        >
          ←
        </button>
        <span className="reader-count" aria-live="polite">
          {spread}/{max}
        </span>
        <button
          type="button"
          className="reader-btn"
          onClick={() => actions.turnPage(1)}
          disabled={spread >= max}
          aria-label={copy.reader.next}
        >
          →
        </button>
        <button
          type="button"
          className="reader-btn reader-zoom"
          aria-pressed={zoom}
          aria-label={zoom ? copy.reader.zoomOut : copy.reader.zoomIn}
          title={zoom ? copy.reader.zoomOut : copy.reader.zoomIn}
          onClick={() => actions.zoomBook(!zoom)}
        >
          <svg viewBox="0 0 16 16" aria-hidden className="size-3.5">
            <circle cx="6.8" cy="6.8" r="4.6" fill="none" stroke="currentColor" strokeWidth="1.3" />
            <path d="M10.3 10.3L14.2 14.2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            <path d="M4.6 6.8h4.4" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
            {!zoom && <path d="M6.8 4.6v4.4" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />}
          </svg>
        </button>
        <button
          type="button"
          className="reader-btn reader-sound"
          aria-pressed={sound}
          aria-label={sound ? copy.reader.soundOn : copy.reader.soundOff}
          title={sound ? copy.reader.soundOn : copy.reader.soundOff}
          onClick={() => setSoundOn(!sound)}
        >
          <svg viewBox="0 0 16 16" aria-hidden className="size-3.5">
            <path d="M2 6h3l4-3v10l-4-3H2z" fill="currentColor" />
            {sound ? (
              <path
                d="M11 5.5a3.5 3.5 0 0 1 0 5M12.8 3.8a6 6 0 0 1 0 8.4"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.2"
                strokeLinecap="round"
              />
            ) : (
              <path d="M11 6l4 4M15 6l-4 4" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
            )}
          </svg>
        </button>
        <button type="button" className="reader-btn reader-close" aria-label={copy.reader.close} onClick={() => actions.closeBook()}>
          <span aria-hidden>[ × ]</span>
          <span aria-hidden className="hidden sm:inline">
            {upper(copy.reader.close)}
          </span>
        </button>
      </div>
      {/* Shown (data-on) by the stage while the last page lies open. */}
      <button ref={endRef} type="button" data-ui data-on="0" className="reader-end" onClick={() => actions.closeBook()}>
        [ × ] {upper(copy.reader.close)}
      </button>
    </>
  );
}
