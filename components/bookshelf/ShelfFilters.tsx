"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useSiteData } from "@/components/providers/SiteData";
import { categoriesOf, isFiltered, NO_FILTER, peopleOf, stockOf, type FilterBook, type ShelfFilter } from "@/lib/catalogFilter";
import { copy } from "@/lib/copy";
import { upper } from "@/lib/format";

/**
 * "Tìm sách"'s controls, for any set of books: search (the title in
 * Vietnamese or English, the author, the translator), category (when the
 * books are of more than one), author and translator (a list to pick one
 * from), stock and price, the sort, and how many books
 * are left. The caller keeps the filter, and the URL with it: every change
 * comes back through `onChange`, the search box's a moment after the last
 * key ("replace", so the URL doesn't gain an entry per letter).
 */
export function ShelfFilters({
  books,
  filter,
  matches,
  onChange,
  onShow,
}: {
  books: readonly FilterBook[];
  filter: ShelfFilter;
  /** How many of the books the filter keeps. */
  matches: number;
  onChange: (patch: Partial<ShelfFilter>, how: "push" | "replace") => void;
  /** "Xem trên tủ sách ↑": take the reader to the shelf the filter is for. */
  onShow: () => void;
}) {
  const filtered = isFiltered(filter);

  // The search box types ahead of the shelf a little.
  const [text, setText] = useState(filter.q);
  const typing = useRef(false);
  useEffect(() => {
    if (!typing.current) setText(filter.q);
  }, [filter.q]);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const settle = () => {
    clearTimeout(timer.current);
    typing.current = false;
  };
  const onType = (value: string) => {
    setText(value);
    typing.current = true;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      typing.current = false;
      onChange({ q: value }, "replace");
    }, 220);
  };
  const reset = () => {
    settle();
    setText("");
    onChange(NO_FILTER, "push");
  };

  // Every option is read off these books (the categories, authors and translators among them, the most common first; a
  // shelf of one category has no row for them) or comes from the shop (stock, price ranges, sorts), with how many of
  // the books each would keep: worked out again only when the books or the options change.
  const { filters: options } = useSiteData();
  const tags = useMemo(() => categoriesOf(books), [books]);
  const authors = useMemo(() => peopleOf(books, "author"), [books]);
  const translators = useMemo(() => peopleOf(books, "translator"), [books]);
  const stockCounts = useMemo(() => {
    const n = new Map<string, number>();
    for (const b of books) n.set(stockOf(b), (n.get(stockOf(b)) ?? 0) + 1);
    return options.availability.map((o) => n.get(o.match) ?? 0);
  }, [books, options.availability]);
  const priceCounts = useMemo(
    () => options.priceRanges.map((r) => books.filter((b) => (r.min === null || b.price >= r.min) && (r.max === null || b.price <= r.max)).length),
    [books, options.priceRanges],
  );
  const sorts = useMemo(() => options.sorts.map((s) => ({ key: s.slug, label: s.label })), [options.sorts]);

  const none = filtered && matches === 0;

  return (
    <form
      className="cat-tools"
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        settle();
        onChange({ q: text }, "push");
        onShow();
      }}
    >
      <label className="cat-search">
        <span className="t-label text-[11px]">[ {upper(copy.catalog.search)} ]</span>
        <input
          type="search"
          value={text}
          onChange={(e) => onType(e.target.value)}
          placeholder={copy.catalog.placeholder}
          aria-label={copy.catalog.search}
        />
      </label>

      {tags.length > 1 && (
        <div className="cat-row" role="group" aria-label={copy.catalog.category}>
          <span className="cat-key">[ {upper(copy.catalog.category)} ]</span>
          <div className="cat-chips">
            <Chip on={!filter.tag} onClick={() => onChange({ tag: null }, "push")} label={copy.catalog.all} n={books.length} />
            {tags.map((t) => (
              <Chip key={t.slug} on={filter.tag === t.slug} onClick={() => onChange({ tag: filter.tag === t.slug ? null : t.slug }, "push")} label={t.name} n={t.n} />
            ))}
          </div>
        </div>
      )}

      {authors.length > 0 && (
        <PersonRow label={copy.catalog.author} people={authors} value={filter.author} total={books.length} onChange={(author) => onChange({ author }, "push")} />
      )}
      {translators.length > 0 && (
        <PersonRow
          label={copy.catalog.translator}
          people={translators}
          value={filter.translator}
          total={books.length}
          onChange={(translator) => onChange({ translator }, "push")}
        />
      )}

      <div className="cat-row" role="group" aria-label={copy.catalog.stock}>
        <span className="cat-key">[ {upper(copy.catalog.stock)} ]</span>
        <div className="cat-chips">
          <Chip on={!filter.stock} onClick={() => onChange({ stock: null }, "push")} label={copy.catalog.all} />
          {options.availability.map((o, k) => (
            <Chip key={o.slug} on={filter.stock === o.slug} onClick={() => onChange({ stock: o.slug }, "push")} label={o.label} n={stockCounts[k]} />
          ))}
        </div>
      </div>

      <div className="cat-row" role="group" aria-label={copy.catalog.price}>
        <span className="cat-key">[ {upper(copy.catalog.price)} ]</span>
        <div className="cat-chips">
          <Chip on={!filter.price} onClick={() => onChange({ price: null }, "push")} label={copy.catalog.anyPrice} />
          {options.priceRanges.map((r, k) => (
            <Chip key={r.slug} on={filter.price === r.slug} onClick={() => onChange({ price: r.slug }, "push")} label={r.label} n={priceCounts[k]} />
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
              [ {filtered ? matches : books.length}/{books.length} {upper(copy.catalog.books)} {upper(copy.catalog.onShelf)} ]
            </>
          )}
          {filtered && (
            <button type="button" className="cat-reset" onClick={reset}>
              {copy.catalog.reset}
            </button>
          )}
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <PickMenu
            label={copy.catalog.sort}
            options={sorts}
            value={filter.sort ?? options.defaultSort}
            onChange={(sort) => onChange({ sort: sort === options.defaultSort ? null : sort }, "push")}
          />
          <button type="submit" className="cat-chip cat-go" disabled={none}>
            {upper(copy.catalog.show)} ↑
          </button>
        </div>
      </div>
    </form>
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

/** "Tác giả" / "Dịch giả": one of the books' people, picked from a list ("Tất cả" for any). */
function PersonRow({
  label,
  people,
  value,
  total,
  onChange,
}: {
  label: string;
  people: { name: string; slug: string; n: number }[];
  value: string | null;
  total: number;
  onChange: (slug: string | null) => void;
}) {
  const options = [{ key: "", label: copy.catalog.all, n: total }, ...people.map((p) => ({ key: p.slug, label: p.name, n: p.n }))];
  // A name in the address that isn't among these books still shows as picked.
  if (value && !people.some((p) => p.slug === value)) options.push({ key: value, label: value, n: 0 });
  return (
    <div className="cat-row" role="group" aria-label={label}>
      <span className="cat-key">[ {upper(label)} ]</span>
      <div className="cat-chips">
        <PickMenu label={label} hideLabel align="start" on={!!value} options={options} value={value ?? ""} onChange={(k) => onChange(k || null)} />
      </div>
    </div>
  );
}

/**
 * A pill like the filters that opens a list below it (the sort, a book's author or translator). Keyboard:
 * Enter/Space/↓ opens, ↑/↓ move, Home/End jump, Enter picks, Esc or Tab closes.
 */
function PickMenu<K extends string>({
  label,
  hideLabel = false,
  align = "end",
  on = false,
  options,
  value,
  onChange,
}: {
  label: string;
  /** The row already says what it is: the label is for screen readers only. */
  hideLabel?: boolean;
  /** Which edge of the pill the list lines up with. */
  align?: "start" | "end";
  /** Narrowing the books (a name picked): filled, as a chosen chip is. */
  on?: boolean;
  options: { key: K; label: string; n?: number }[];
  value: K;
  onChange: (key: K) => void;
}) {
  const keys = options.map((o) => o.key);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(() => Math.max(0, keys.indexOf(value)));
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  // A page can hold more than one of these.
  const id = useId();
  const labelId = `${id}-label`;
  const buttonId = `${id}-button`;
  const optionId = (i: number) => `${id}-${i}`;
  const current = options.find((o) => o.key === value) ?? options[0];

  const show = (at: number) => {
    setActive(Math.max(0, at));
    setOpen(true);
    requestAnimationFrame(() => listRef.current?.focus());
  };
  const close = (refocus = true) => {
    setOpen(false);
    if (refocus) buttonRef.current?.focus();
  };
  const pick = (k: K) => {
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

  // A long list scrolls: the option the keys are on stays in sight.
  useEffect(() => {
    if (open) listRef.current?.querySelector<HTMLElement>("[data-active]")?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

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
      <span className={hideLabel ? "sr-only" : "t-label text-[11px]"} id={labelId}>
        {upper(label)}:
      </span>
      <button
        ref={buttonRef}
        type="button"
        className="cat-chip cat-sort-button"
        data-on={on ? "" : undefined}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-labelledby={`${labelId} ${buttonId}`}
        id={buttonId}
        onClick={() => (open ? close() : show(keys.indexOf(value)))}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            show(keys.indexOf(value));
          }
        }}
      >
        {upper(current.label)}
        <svg viewBox="0 0 10 6" aria-hidden className="cat-sort-caret">
          <path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.2" />
        </svg>
      </button>
      {open && (
        <ul
          ref={listRef}
          role="listbox"
          tabIndex={-1}
          aria-labelledby={labelId}
          aria-activedescendant={optionId(active)}
          className="cat-sort-list"
          data-align={align}
          // The page's smooth scrolling leaves a long list's own scroll alone.
          data-lenis-prevent
          onKeyDown={onListKey}
        >
          {options.map((o, i) => (
            <li
              key={o.key}
              id={optionId(i)}
              role="option"
              aria-selected={o.key === value}
              data-active={i === active ? "" : undefined}
              onPointerEnter={() => setActive(i)}
              onClick={() => pick(o.key)}
            >
              <span>{upper(o.label)}</span>
              {o.n !== undefined && <span className="cat-chip-n">{o.n}</span>}
              {o.key === value && <span aria-hidden>●</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
