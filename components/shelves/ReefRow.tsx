import type { CSSProperties } from "react";
import { PageLink } from "@/components/transitions/PageLink";
import { MotifMark } from "@/components/marks/MotifMark";
import { copy } from "@/lib/copy";
import { upper } from "@/lib/format";
import { shelfPath, type Shelf, type ShelfSlug } from "@/lib/sanho/shelves";

/**
 * The rest of the reef (every shelf but `except`), read as the site's other lists are (the reef's own page, a
 * book's editions): a row per shelf on dotted rules, with its creature, its count, its name in the display serif and
 * its line, each to its page. The creatures grow in one after another. Pointed at, a row takes on its creature's
 * water from the left, the creature turns and draws itself again, the name steps in and "Vào tủ sách" types itself in.
 */
export function ReefRow({
  shelves: all,
  counts,
  except = null,
  bookColours = false,
}: {
  /** The reef (`GET /store/shelves`): the server's, or the site data's in the browser. */
  shelves: readonly Shelf[];
  counts: Partial<Record<ShelfSlug, number>>;
  except?: ShelfSlug | null;
  /** On a page that "Màu sách" dresses in a book's colours (the home page): the creatures are drawn in its ink. */
  bookColours?: boolean;
}) {
  const shelves = all.filter((s) => s.slug !== except);
  return (
    <ul className={bookColours ? "reef-row reef-row--book-colours" : "reef-row"}>
      {shelves.map((s, i) => (
        <li key={s.slug} data-shelf={s.slug} style={{ "--grow-delay": `${i * 0.12}s` } as CSSProperties}>
          <PageLink href={shelfPath(s.slug)} className="reef-line">
            <MotifMark motif={s.motif} grow redrawOnHover className="reef-line-mark" />
            <span className="reef-line-head">
              <span className="t-label text-[11px] text-ink-soft">
                [ {upper(s.creature)} ·{" "}
                <span className="whitespace-nowrap">
                  {counts[s.slug] ?? 0} {upper("cuốn")} ]
                </span>
              </span>
              <span className="t-display reef-line-name">{s.title}</span>
            </span>
            <span className="reef-line-tagline">{s.tagline}</span>
            <span className="reef-line-go" aria-hidden>
              <span className="reef-line-go-text">{upper(copy.catalog.enterShelf)}&nbsp;</span>→
            </span>
          </PageLink>
        </li>
      ))}
    </ul>
  );
}
