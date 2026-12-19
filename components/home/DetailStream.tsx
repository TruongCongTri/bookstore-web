"use client";

import Image from "next/image";
import { PageLink } from "@/components/transitions/PageLink";
import { memo, Suspense, use, useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@/components/providers/Query";
import { useSiteData } from "@/components/providers/SiteData";
import { bookDetailQuery } from "@/lib/api/browser";
import { copy } from "@/lib/copy";
import { upper } from "@/lib/format";
import type { MotifId } from "@/lib/motifs";
import { motifOf, shelfBySlug, shelfPath, SHELVES_PATH } from "@/lib/sanho/shelves";
import type { Book, BookDetail, RemoteImage } from "@/lib/sanho/types";
import { MotifMark } from "@/components/marks/MotifMark";
import { BookLinks, EditionRows, PhotoGallery } from "./DetailParts";
import { useHomeActions } from "./store";

/** Elements the stage reads every frame (by book index). */
export interface DetailRefs {
  articles: Map<number, HTMLElement>;
  rows: Map<number, HTMLElement>;
  panels: Map<number, HTMLElement>;
  cols: Map<number, HTMLElement>;
  /** Book `i`'s page (and the pages either side) filled in at once: it is about to be read (set by the stream). */
  want?: (i: number) => void;
}

export function createDetailRefs(): DetailRefs {
  return { articles: new Map(), rows: new Map(), panels: new Map(), cols: new Map() };
}

const keep = (map: Map<number, HTMLElement>, i: number) => (el: HTMLElement | null) => {
  if (el) map.set(i, el);
  else map.delete(i);
};

/**
 * Every book's detail page, one after another in shelf order (as on Stripe
 * Press): scroll past a book's details and the next book arrives as a new
 * sheet in its own colour. Each book reads as a sticky artwork panel on the
 * left (the 3D book is drawn over it by the scene) beside its copy on the
 * right, then full-width quotations and print details.
 */
export const DetailStream = memo(function DetailStream({
  books,
  order,
  refs,
  only = null,
  lead = null,
  seeded = null,
}: {
  books: Book[];
  order: number[];
  refs: DetailRefs;
  /** Render just this book's page (the server's HTML for a book URL); the rest follow in the browser. */
  only?: number | null;
  /** The book the page was opened at: its title is the page's heading (h1) and its artwork the first thing to load. */
  lead?: number | null;
  /** The book whose page is in the server's HTML, its detail with it (a book URL's): its copy waits for that detail. */
  seeded?: number | null;
}) {
  // Every book's sheet is there from the start (holding a place of about its height); what is on it is filled in a page
  // at a time between frames, from the book being read outward. All 62 at once (~10k elements) froze a slow phone for
  // seconds. A page about to be read (a book opened, or picked from the title strip) is filled there and then, with
  // the pages either side. Each page fetches its detail as it fills, so only the pages near the one being read are
  // filled (FILL_AHEAD either side), and the window follows the reader.
  const [filled, setFilled] = useState<ReadonlySet<number>>(() => around(new Set(), order, lead ?? only));
  const [focus, setFocus] = useState(lead ?? only);
  useEffect(
    () =>
      offer(refs, (i) => {
        setFocus(i);
        setFilled((f) => around(f, order, i));
      }),
    [refs, order],
  );
  useEffect(() => {
    // (Not while a single page is shown: the others' would all come in at once with the rest of the stream.)
    const next = only === null ? nearest(order, filled, focus) : undefined;
    if (next === undefined) return;
    const fill = () => setFilled((f) => new Set(f).add(next));
    if (typeof window.requestIdleCallback !== "function") {
      const t = window.setTimeout(fill, 16);
      return () => window.clearTimeout(t);
    }
    // Only when there is time to spare: a page about to be read is filled at once anyway (`want`).
    const id = window.requestIdleCallback(fill);
    return () => window.cancelIdleCallback(id);
  }, [filled, order, only, focus]);

  return (
    <div data-detail-stream>
      {order.map((i, slot) => (only !== null && i !== only ? null : (
        <DetailArticle
          key={books[i].id}
          book={books[i]}
          index={i}
          slot={slot}
          count={order.length}
          refs={refs}
          lead={i === lead}
          seeded={i === seeded}
          far={i !== lead && i !== only}
          body={filled.has(i)}
        />
      )))}
    </div>
  );
});

/** `refs.want` is `want` until the returned clean-up runs. */
function offer(refs: DetailRefs, want: (i: number) => void) {
  refs.want = want;
  return () => {
    if (refs.want === want) refs.want = undefined;
  };
}

/** `f` with book `i`'s page and those either side of it in the stream's `order`. */
function around(f: ReadonlySet<number>, order: number[], i: number | null): ReadonlySet<number> {
  const at = i === null ? -1 : order.indexOf(i);
  if (at < 0) return f;
  const add = [order[at - 1], order[at], order[at + 1]].filter((k): k is number => k !== undefined && !f.has(k));
  if (!add.length) return f;
  const out = new Set(f);
  for (const k of add) out.add(k);
  return out;
}

/** How many pages either side of the one being read are filled in ahead (each fetches its book's detail). */
const FILL_AHEAD = 3;

/** The page nearest book `focus` in the stream (FILL_AHEAD of it at most) not filled in yet. */
function nearest(order: number[], f: ReadonlySet<number>, focus: number | null): number | undefined {
  if (f.size >= order.length) return undefined;
  const at = Math.max(0, focus === null ? 0 : order.indexOf(focus));
  for (let d = 0; d <= FILL_AHEAD; d++) {
    for (const k of [order[at + d], order[at - d]]) if (k !== undefined && !f.has(k)) return k;
  }
  return undefined;
}

/** The store's paper line without its binding clause ("Bìa mềm, giấy ivory; …" → "Giấy ivory; …"): San Hô's editions are hardcovers. */
function paperOnly(materials: string | null) {
  const rest = materials?.replace(/^bìa[^,;]*[,;]\s*/i, "").trim();
  return rest ? rest[0].toLocaleUpperCase("vi") + rest.slice(1) : null;
}

function Label({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`t-label pb-1.5 text-[11px] ${className}`}>[ {children} ]</div>;
}

function Rule({ dashed = false }: { dashed?: boolean }) {
  return dashed ? <div className="detail-dash my-2" /> : <div className="mb-1.5 mt-1 border-t border-rule/35" />;
}

/** One reveal step of the column (staggered fade when the page opens). */
/**
 * The artwork panel's caption, on a frosted chip of the page's own colours
 * (.art-label), so it reads over dark artwork and light. A book without
 * artwork gets its creature instead, faint, behind the 3D book (as the coral
 * is printed behind a San Hô book's pages, on its endpaper).
 */
function PanelArt({ backdrop, label, lead = false, motif }: { backdrop: RemoteImage | null; label: string; lead?: boolean; motif: MotifId }) {
  return (
    <>
      {backdrop ? (
        <Image
          src={backdrop.src}
          alt=""
          fill
          sizes="(min-width: 900px) 60vw, 100vw"
          // The page's own book's artwork is its largest picture: fetched first; the others as they come near.
          loading={lead ? "eager" : "lazy"}
          fetchPriority={lead ? "high" : "auto"}
          className="object-cover"
          style={{ filter: "saturate(0.86) contrast(0.92) brightness(1.04)" }}
        />
      ) : (
        <>
          <div className="absolute inset-0 bg-ink/[0.06]" />
          <div className="panel-motif" aria-hidden>
            <MotifMark motif={motif} grow whole sway />
          </div>
        </>
      )}
      <div className="absolute inset-0 bg-[radial-gradient(120%_90%_at_50%_45%,transparent_40%,rgb(0_0_0/0.22))]" />
      <figcaption className="art-label t-label absolute left-3 top-3 text-[11px] md:left-4 md:top-4">{label}</figcaption>
    </>
  );
}

function Item({ i, children, className = "", intro }: { i: number; children: ReactNode; className?: string; intro?: boolean }) {
  return (
    <div className={`ditem ${className}`} style={{ "--i": i } as CSSProperties} data-detail-intro={intro ? "" : undefined}>
      {children}
    </div>
  );
}

/**
 * A book's detail (its page's long copy, photos and links), for the parts of its page that show it: fetched from the
 * site's API as the page fills (`GET /api/books/{id}/detail`) and kept for the tab. The page in the server's HTML
 * (`seeded`) waits for the detail the server put in the page (BookDetailSeed), under `<Suspense>`, so its HTML has the
 * copy and the browser hydrates it as it was. Null while it comes, or if it can't be had.
 */
function WithDetail({ book, seeded, children }: { book: Book; seeded: boolean; children: (d: BookDetail | null) => ReactNode }) {
  const query = bookDetailQuery(book.id);
  const client = useQueryClient();
  const { data } = useQuery(query);
  return children(seeded ? use(client.read(query)) : (data ?? null));
}

const DetailArticle = memo(function DetailArticle({
  book,
  index,
  slot,
  count,
  refs,
  lead = false,
  seeded = false,
  far = false,
  body = true,
}: {
  book: Book;
  index: number;
  slot: number;
  count: number;
  refs: DetailRefs;
  lead?: boolean;
  /** In the server's HTML: its copy waits for the detail the server sent with it (see WithDetail). */
  seeded?: boolean;
  /**
   * Mounted away from the book being read: skipped (not styled, laid out or painted) until the stage brings it near
   * (it removes `data-far` as the page comes within reach). Fixed at mount, so a later render never puts it back.
   */
  far?: boolean;
  /** What is on the page; without it, the bare sheet holding the page's place (see DetailStream). */
  body?: boolean;
}) {
  const [farAtMount] = useState(far);
  const { site } = useSiteData();
  // The detail, once here: the book's page in the store, and how long its description is (what comes after it in the
  // column comes in after it). Fetched when the page is filled.
  const known = useQuery(bookDetailQuery(book.id), { enabled: body }).data;
  const motif = motifOf(book);
  const shelf = book.shelf ? shelfBySlug(book.shelf) : undefined;
  // The column's items come in one after another (--i): the head, the description, buying, then the rest.
  const buyAt = DESCRIPTION_AT + (known?.description.length ?? 2);

  return (
    <article
      ref={keep(refs.articles, index)}
      id={`sach-${book.slug}`}
      data-detail-article={index}
      data-far={farAtMount ? "" : undefined}
      data-empty={body ? undefined : ""}
      aria-label={book.title}
      className="detail-article relative"
      style={{ backgroundColor: "var(--article-bg, var(--surface))" }}
    >
      {body && (
        <>
          <div ref={keep(refs.rows, index)} className="detail-row relative flex flex-col min-[900px]:flex-row">
            {/* Artwork panel: sticks under the title strip while the copy scrolls by. */}
            {/* Above the copy: while it opens from the tour, the artwork narrows over the copy and uncovers it. */}
            <div className="detail-left relative z-[1] min-[900px]:w-[60%]">
              <div className="detail-sticky">
                <figure
                  ref={keep(refs.panels, index)}
                  data-detail-panel={index}
                  className="detail-panel relative mx-2 overflow-hidden rounded-[10px] md:ml-4 md:mr-0"
                >
                  <PanelArt backdrop={book.backdrop} label={`[ ${slot + 1}/${count} · ${book.title} ]`} lead={lead} motif={motif} />
                </figure>
              </div>
            </div>

            {/* The copy. */}
            <div ref={keep(refs.cols, index)} data-detail-col={index} className="dcol relative px-4 pb-24 min-[900px]:w-[40%] min-[900px]:pl-6">
              <Item i={0}>
                <Rule />
                <Label>{copy.detail.manuscript}</Label>
              </Item>
              <Item i={1}>
                {lead ? <h1 className="detail-title t-display">{book.title}</h1> : <h2 className="detail-title t-display">{book.title}</h2>}
                {book.subtitle && <p className="detail-subtitle">{book.subtitle}</p>}
              </Item>
              <Item i={2}>
                {book.author && (
                  <p className="detail-author">
                    + <span className="italic">{book.author}</span> +
                  </p>
                )}
                {book.translator && (
                  <p className="t-label mt-2 pl-3.5 text-[11px] text-ink-soft">
                    {copy.detail.translator}: {upper(book.translator)}
                  </p>
                )}
              </Item>
              <Item i={3} className="mt-5">
                {/* Its shelf, with the shelf's creature (the coral and every shelf, for a book on none). */}
                <PageLink href={shelf ? shelfPath(shelf.slug) : SHELVES_PATH} className="shelf-chip">
                  <MotifMark motif={motif} />
                  {shelf ? shelf.title : copy.detail.allShelves(site.name)}
                </PageLink>
              </Item>

              <Item i={4} className="mt-14" intro>
                <Rule />
                <Label>{copy.detail.description}</Label>
              </Item>
              <Suspense fallback={null}>
                <WithDetail book={book} seeded={seeded}>
                  {(d) =>
                    d ? (
                      d.description.map((p, k) => (
                        <Item key={k} i={DESCRIPTION_AT + k} intro>
                          <p className="detail-body indent-[1.5em]">{p}</p>
                        </Item>
                      ))
                    ) : (
                      <div className="detail-waiting" />
                    )
                  }
                </WithDetail>
              </Suspense>

              {/* Buying doesn't wait for the detail. */}
              <Item i={buyAt} className="mt-6">
                <BuyRows book={book} index={index} storeUrl={known?.permalink ?? null} />
              </Item>

              <Suspense fallback={null}>
                <WithDetail book={book} seeded={seeded}>
                  {(d) => d && <AboutBook detail={d} from={buyAt + 1} />}
                </WithDetail>
              </Suspense>
            </div>
          </div>

          {/* Full width: quotations, then the colophon, with the book's creature running off the corner as on an endpaper. */}
          <div className="detail-wide px-2 md:px-4">
            <div className="detail-motif" aria-hidden>
              <MotifMark motif={motif} grow whole />
            </div>
            <Suspense fallback={null}>
              <WithDetail book={book} seeded={seeded}>
                {(d) => <Colophon book={book} detail={d} />}
              </WithDetail>
            </Suspense>
          </div>
        </>
      )}
    </article>
  );
});

/** Where the description's paragraphs start in the column's run of items (after the head and its label). */
const DESCRIPTION_AT = 5;

/** The column after buying: what the book offers, its author (with talks and articles about the book), who it's for. */
function AboutBook({ detail: d, from }: { detail: BookDetail; from: number }) {
  let step = from;
  return (
    <>
      {d.highlights.length > 0 && (
        <Item i={step++} className="mt-14">
          <Rule />
          <Label>{copy.detail.highlights}</Label>
          <ul className="detail-list">
            {d.highlights.map((h, k) => (
              <li key={k}>{h}</li>
            ))}
          </ul>
        </Item>
      )}

      {/* About the author (Stripe Press), with the talks, podcasts and articles about the book. */}
      {(d.aboutAuthor.length > 0 || d.links.length > 0) && (
        <Item i={step++} className="mt-14">
          <Rule />
          <Label>{d.aboutAuthor.length > 0 ? copy.detail.aboutAuthor : copy.detail.links}</Label>
          {d.aboutAuthor.map((p, k) => (
            <p key={k} className="detail-body indent-[1.5em]">
              {p}
            </p>
          ))}
          <BookLinks links={d.links} />
        </Item>
      )}

      {d.audience.length > 0 && (
        <Item i={step++} className="mt-14">
          <Rule />
          <Label>{copy.detail.audience}</Label>
          <ul className="detail-list">
            {d.audience.map((a, k) => (
              <li key={k}>{a}</li>
            ))}
          </ul>
        </Item>
      )}
    </>
  );
}

/** Quotations, then the colophon: the print details (the book's own; its detail's once here) and the store's photos. */
function Colophon({ book, detail: d }: { book: Book; detail: BookDetail | null }) {
  const specs: Array<[string, string | null]> = [
    [copy.detail.size, book.dims.exact ? `${fmtCm(book.dims.w)} × ${fmtCm(book.dims.h)} cm` : null],
    [copy.detail.pages, book.pages ? `${book.pages}` : null],
    [copy.detail.weight, d?.weight ?? null],
    [copy.detail.isbn, book.isbn],
    [copy.detail.year, book.year],
  ];
  const edition: Array<[string, string | null]> = [
    [copy.detail.author, book.author],
    [copy.detail.translator, book.translator],
    [copy.detail.publisher, book.publisher],
    [copy.detail.language, d?.language ?? null],
    [copy.detail.genre, book.genre],
  ];
  const materials = [copy.formats.hardcover, paperOnly(d?.materials ?? null)].filter(Boolean) as string[];
  return (
    <>
      {d && d.quotes.length > 0 && (
        <section className="pt-24 min-[900px]:pt-32">
          <Rule />
          <Label>{copy.detail.quotes}</Label>
          <div className="min-[900px]:columns-2 min-[900px]:gap-10">
            {d.quotes.map((q, k) => (
              <figure key={k} className="break-inside-avoid pb-3">
                <div aria-hidden className="detail-quote-mark">“</div>
                {q.by && <figcaption className="detail-quote-name">{q.by.split(",")[0]}</figcaption>}
                <blockquote className="detail-quote">{q.text}</blockquote>
                {q.by && q.by.includes(",") && <div className="detail-quote-role">{q.by.split(",").slice(1).join(",").trim()}</div>}
                <Rule dashed />
              </figure>
            ))}
          </div>
        </section>
      )}

      <section className="pb-28 pt-24 min-[900px]:pt-32">
        <Rule />
        <Label>{copy.detail.colophon}</Label>
        <div className="mt-6 grid gap-10 min-[900px]:grid-cols-[minmax(0,1fr)_minmax(0,40%)]">
          <div>
            <SpecGroup label={copy.detail.specs} rows={specs} />
            {materials.length > 0 && <SpecGroup label={copy.detail.materials} rows={materials.map((m) => [null, m])} />}
            <SpecGroup label={copy.detail.edition} rows={edition} />
            {d?.gift && <SpecGroup label={copy.detail.gift} rows={[[null, d.gift]]} />}
          </div>
          {d && d.gallery.length > 0 && <PhotoGallery book={book} gallery={d.gallery} />}
        </div>
      </section>
    </>
  );
}

const fmtCm = (n: number) => String(n).replace(".", ",");

function SpecGroup({ label, rows }: { label: string; rows: Array<[string | null, string | null]> }) {
  const shown = rows.filter((r): r is [string | null, string] => !!r[1]);
  if (!shown.length) return null;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] gap-4 border-t border-dashed border-rule/30 py-3">
      <div className="t-label pt-1 text-[11px]">[ {label} ]</div>
      <ul className="detail-specs">
        {shown.map(([k, v], i) => (
          <li key={i}>
            – {k ? `${k}: ` : ""}
            {v}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Buying: the editions (see EditionRows) and "Đọc thử". */
function BuyRows({ book, index, storeUrl }: { book: Book; index: number; storeUrl: string | null }) {
  const actions = useHomeActions();
  return (
    <div>
      <EditionRows book={book} storeUrl={storeUrl} />
      {/* Every book opens: to its sample pages where San Hô has scans, else to pages set from its copy. */}
      <button type="button" className="cover-pill detail-pill mt-5" onClick={() => actions.openBook(index)}>
        + {copy.reader.open} +
      </button>
    </div>
  );
}
