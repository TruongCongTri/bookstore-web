"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  isFiltered,
  matchBooks,
  NO_FILTER,
  sameFilter,
  searchFromFilter,
  tagSlug,
  type Price,
  type ShelfFilter,
  type Sort,
  type Stock,
} from "@/lib/catalogFilter";
import { copy } from "@/lib/copy";
import { upper } from "@/lib/format";
import type { Book } from "@/lib/sanho/types";
import { shelfOrder } from "@/lib/shelf";
import { CoralMark } from "./CoralMark";
import { useHome, useHomeActions, useHomeStore } from "./store";

/**
 * "Tìm sách": search, filter and sort the shelf. The matching books are what
 * the 3D shelf above shows (the others sink out of the row); this section
 * only holds the controls and the count. Every change goes into the URL, so
 * Back steps through earlier filters (typing replaces the entry instead of
 * adding one per letter).
 */
export function Catalog({ books, featuredCount }: { books: Book[]; featuredCount: number }) {
  const store = useHomeStore();
  const actions = useHomeActions();
  const filter = useHome((s) => s.filter);
  const order = useMemo(() => shelfOrder(books.length, featuredCount).order, [books.length, featuredCount]);
  const matches = useMemo(() => matchBooks(books, order, filter), [books, order, filter]);
  const filtered = isFiltered(filter);

  // The search box types ahead of the shelf a little; the URL entry for it is replaced, not added.
  const [text, setText] = useState(filter.q);
  const typing = useRef(false);
  useEffect(() => {
    if (!typing.current) setText(filter.q);
  }, [filter.q]);

  const tags = useMemo(() => {
    const n = new Map<string, number>();
    for (const b of books) n.set(b.tag, (n.get(b.tag) ?? 0) + 1);
    return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "vi"));
  }, [books]);

  const apply = (patch: Partial<ShelfFilter>, how: "push" | "replace" = "push") => {
    const next = { ...store.get().filter, ...patch };
    if (sameFilter(next, store.get().filter)) return;
    store.set({ filter: next });
    const url = `${window.location.pathname}${searchFromFilter(next, window.location.search)}${window.location.hash}`;
    if (how === "push") window.history.pushState(null, "", url);
    else window.history.replaceState(null, "", url);
  };
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const onType = (value: string) => {
    setText(value);
    typing.current = true;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      typing.current = false;
      apply({ q: value }, "replace");
    }, 220);
  };
  useEffect(() => () => clearTimeout(timer.current), []);
  const reset = () => {
    setText("");
    apply(NO_FILTER);
  };

  const none = filtered && matches.length === 0;

  return (
    <section id="home-catalog" aria-labelledby="home-catalog-title" className="relative z-[25] bg-surface px-2 pb-20 pt-[13px] md:px-4">
      <div className="coral-corner coral-corner--catalog" aria-hidden>
        <div>
          <CoralMark grow sway />
        </div>
      </div>
      <div className="border-t border-ink/35 pt-[9px]">
        <p className="t-label text-[11px]">[ {upper(copy.catalog.label)} ]</p>
      </div>
      <h2
        id="home-catalog-title"
        className="t-display mb-[14px] mt-[18px] text-[clamp(64px,12vw,137.5px)] font-light leading-none tracking-[-0.02em]"
        style={{ fontVariationSettings: '"wdth" 82', fontStretch: "82%" }}
      >
        {copy.catalog.title}
      </h2>
      <p className="-mt-[10px] text-[15px] leading-[1.25] min-[900px]:max-w-[calc(40vw-50px)] min-[900px]:text-[17px] min-[900px]:leading-[1.5]">
        {copy.catalog.intro}
      </p>

      <form className="cat-tools" role="search" onSubmit={(e) => (e.preventDefault(), clearTimeout(timer.current), (typing.current = false), apply({ q: text }), actions.showShelf())}>
        <label className="cat-search">
          <span className="t-label text-[11px]">[ {upper(copy.catalog.search)} ]</span>
          <input type="search" value={text} onChange={(e) => onType(e.target.value)} placeholder={copy.catalog.placeholder} aria-label={copy.catalog.search} />
        </label>

        <div className="cat-row" role="group" aria-label={copy.catalog.category}>
          <span className="cat-key">[ {upper(copy.catalog.category)} ]</span>
          <div className="cat-chips">
            <Chip on={!filter.tag} onClick={() => apply({ tag: null })} label={copy.catalog.all} n={books.length} />
            {tags.map(([t, n]) => {
              const slug = tagSlug(t);
              return <Chip key={t} on={filter.tag === slug} onClick={() => apply({ tag: filter.tag === slug ? null : slug })} label={t} n={n} />;
            })}
          </div>
        </div>

        <div className="cat-row" role="group" aria-label={copy.catalog.stock}>
          <span className="cat-key">[ {upper(copy.catalog.stock)} ]</span>
          <div className="cat-chips">
            {(Object.keys(copy.catalog.stocks) as Stock[]).map((k) => (
              <Chip key={k} on={filter.stock === k} onClick={() => apply({ stock: k })} label={copy.catalog.stocks[k]} />
            ))}
          </div>
        </div>

        <div className="cat-row" role="group" aria-label={copy.catalog.price}>
          <span className="cat-key">[ {upper(copy.catalog.price)} ]</span>
          <div className="cat-chips">
            {(Object.keys(copy.catalog.prices) as Price[]).map((k) => (
              <Chip key={k} on={filter.price === k} onClick={() => apply({ price: k })} label={copy.catalog.prices[k]} />
            ))}
          </div>
        </div>

        <div className="cat-bar">
          <p className="t-label text-[11px]" aria-live="polite">
            {none ? (
              <span>
                [ {upper(copy.catalog.empty)} · 0/{books.length} {upper(copy.catalog.books)} ]
              </span>
            ) : (
              <>
                [ {filtered ? matches.length : books.length}/{books.length} {upper(copy.catalog.books)} {upper(copy.catalog.onShelf)} ]
              </>
            )}
            {filtered && (
              <button type="button" className="cat-reset" onClick={reset}>
                {copy.catalog.reset}
              </button>
            )}
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <SortMenu value={filter.sort} onChange={(sort) => apply({ sort })} />
            <button type="submit" className="cat-chip cat-go" disabled={none}>
              {upper(copy.catalog.show)} ↑
            </button>
          </div>
        </div>
      </form>
    </section>
  );
}

function Chip({ on, onClick, label, n }: { on: boolean; onClick: () => void; label: string; n?: number }) {
  return (
    <button type="button" className="cat-chip" aria-pressed={on} onClick={onClick}>
      {upper(label)}
      {n !== undefined && <span className="cat-chip-n">{n}</span>}
    </button>
  );
}

/**
 * The sort menu: a pill like the filters that opens a list below it. Keyboard:
 * Enter/Space/↓ opens, ↑/↓ move, Home/End jump, Enter picks, Esc or Tab closes.
 */
function SortMenu({ value, onChange }: { value: Sort; onChange: (sort: Sort) => void }) {
  const keys = Object.keys(copy.catalog.sorts) as Sort[];
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(() => keys.indexOf(value));
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const show = (at: number) => {
    setActive(at);
    setOpen(true);
    requestAnimationFrame(() => listRef.current?.focus());
  };
  const close = (refocus = true) => {
    setOpen(false);
    if (refocus) buttonRef.current?.focus();
  };
  const pick = (k: Sort) => {
    onChange(k);
    close();
  };

  // A press anywhere else closes it.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) close(false);
    };
    window.addEventListener("pointerdown", onDown);
    return () => window.removeEventListener("pointerdown", onDown);
  }, [open]);

  const onListKey = (e: React.KeyboardEvent) => {
    const last = keys.length - 1;
    const move = (to: number) => {
      e.preventDefault();
      setActive(Math.max(0, Math.min(last, to)));
    };
    if (e.key === "ArrowDown") move(active + 1);
    else if (e.key === "ArrowUp") move(active - 1);
    else if (e.key === "Home") move(0);
    else if (e.key === "End") move(last);
    else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      pick(keys[active]);
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.key === "Tab") close(false);
  };

  return (
    <div ref={rootRef} className="cat-sort" data-open={open ? "" : undefined}>
      <span className="t-label text-[11px]" id="cat-sort-label">
        {upper(copy.catalog.sort)}:
      </span>
      <button
        ref={buttonRef}
        type="button"
        className="cat-chip cat-sort-button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-labelledby="cat-sort-label cat-sort-button"
        id="cat-sort-button"
        onClick={() => (open ? close() : show(keys.indexOf(value)))}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            show(keys.indexOf(value));
          }
        }}
      >
        {upper(copy.catalog.sorts[value])}
        <svg viewBox="0 0 10 6" aria-hidden className="cat-sort-caret">
          <path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.2" />
        </svg>
      </button>
      {open && (
        <ul
          ref={listRef}
          role="listbox"
          tabIndex={-1}
          aria-labelledby="cat-sort-label"
          aria-activedescendant={`cat-sort-${keys[active]}`}
          className="cat-sort-list"
          onKeyDown={onListKey}
        >
          {keys.map((k, i) => (
            <li
              key={k}
              id={`cat-sort-${k}`}
              role="option"
              aria-selected={k === value}
              data-active={i === active ? "" : undefined}
              onPointerEnter={() => setActive(i)}
              onClick={() => pick(k)}
            >
              <span>{upper(copy.catalog.sorts[k])}</span>
              {k === value && <span aria-hidden>●</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
