import type { CSSProperties } from "react";
import type { Metadata } from "next";
import { PageLink } from "@/components/transitions/PageLink";
import { BookShelf } from "@/components/bookshelf/BookShelf";
import { CoralMark } from "@/components/home/CoralMark";
import { Footer } from "@/components/home/Footer";
import { MotifMark } from "@/components/marks/MotifMark";
import { ShelfHeader } from "@/components/shelves/ShelfHeader";
import { ReturnHere } from "@/components/shelves/ShelfScroll";
import { upper } from "@/lib/format";
import { getBooks } from "@/lib/sanho/catalog";
import { SHELVES_INDEX, shelfBooks } from "@/lib/sanho/shelfPages";
import { booksOn, shelfPath, SHELVES, SHELVES_PATH } from "@/lib/sanho/shelves";
import { jsonLd, OG_BASE } from "@/lib/site";
import { shelvesJsonLd } from "@/lib/structuredData";
import { getCopyrightYear } from "@/lib/year";

const title = `Tủ sách — ${SHELVES_INDEX.title}`;

export const metadata: Metadata = {
  title,
  description: SHELVES_INDEX.description,
  alternates: { canonical: SHELVES_PATH },
  openGraph: { ...OG_BASE, type: "website", url: SHELVES_PATH, title, description: SHELVES_INDEX.description },
  twitter: { card: "summary_large_image", title, description: SHELVES_INDEX.description },
};

/**
 * Every shelf: the reef as a picture (the coral in the middle, the six
 * creatures round it), then each shelf in turn, its books on a 3D shelf as
 * the home page's (a book opened from one reads on through that shelf).
 */
export default async function ShelvesPage() {
  const [all, year] = await Promise.all([getBooks(), getCopyrightYear()]);
  const shelves = SHELVES.map((shelf) => ({ shelf, books: booksOn(shelf, all) }));

  return (
    <div className="shelf" data-shelf="coral">
      <ShelfHeader current={null} />
      <main>
        <section className="shelf-hero reef-hero shelf-pad" aria-labelledby="reef-title">
          <div className="shelf-hero-text">
            <p className="t-label text-[11px]">
              [ {upper(SHELVES_INDEX.label)} · {SHELVES.length} {upper("tủ")} ]
            </p>
            <h1 id="reef-title" className="t-display shelf-title">
              {SHELVES_INDEX.title}
            </h1>
            <p className="shelf-tagline">{SHELVES_INDEX.intro[0]}</p>
            <p className="max-w-[46ch] text-[17px] leading-[1.5]">{SHELVES_INDEX.intro[1]}</p>
          </div>
          <nav aria-label="Rạn san hô" className="reef-ring">
            <div className="reef-ring-coral" aria-hidden>
              <CoralMark grow="now" sway />
            </div>
            {SHELVES.map((s, k) => {
              const a = ((-90 + k * 60) * Math.PI) / 180;
              return (
                <PageLink
                  key={s.slug}
                  href={shelfPath(s.slug)}
                  data-shelf={s.slug}
                  className="reef-ring-item"
                  style={
                    {
                      left: `${(50 + 37 * Math.cos(a)).toFixed(2)}%`,
                      top: `${(50 + 37 * Math.sin(a)).toFixed(2)}%`,
                      "--grow-delay": `${0.5 + k * 0.18}s`,
                    } as CSSProperties
                  }
                >
                  <MotifMark motif={s.motif} grow="now" redrawOnHover />
                  <span>{s.name}</span>
                </PageLink>
              );
            })}
          </nav>
        </section>

        {/* Each shelf: its creature and name (to its page), then its books on a 3D shelf. */}
        <section className="shelf-section" aria-labelledby="reef-list">
          <div className="shelf-pad">
            <div className="border-t border-ink/35 pt-[9px]">
              <h2 id="reef-list" className="t-label text-[11px]">
                [ {SHELVES.length} {upper("tủ sách")} ]
              </h2>
            </div>
          </div>
          <ol className="reef-list reef-shelves mt-4">
            {shelves.map(({ shelf: s, books }, k) => (
              <li key={s.slug} data-shelf={s.slug}>
                <div className="shelf-pad">
                  <PageLink href={shelfPath(s.slug)} className="reef-entry reef-entry--head">
                    <MotifMark motif={s.motif} grow redrawOnHover />
                    <div>
                      <p className="t-label text-[11px] text-ink-soft">
                        [ {k + 1}/{SHELVES.length} · {upper(s.creature)} ·{" "}
                        <span className="whitespace-nowrap">
                          {books.length} {upper("cuốn")} ]
                        </span>
                      </p>
                      <h3 className="t-display reef-entry-name mt-2">{s.title}</h3>
                      <p className="mt-2 text-[15px] leading-[1.35] text-ink-soft">{s.tagline}</p>
                    </div>
                    <span className="reef-entry-go">{SHELVES_INDEX.enter} →</span>
                  </PageLink>
                </div>
                <BookShelf books={shelfBooks(s, books)} shelf={s.slug} label={s.title} backTitle={SHELVES_INDEX.backTitle} compact />
              </li>
            ))}
          </ol>
          <div className="shelf-pad pb-32">
            <p className="shelf-note mt-6 flex max-w-[60ch] items-start gap-3">
              <CoralMark className="mt-0.5 h-6 w-6 shrink-0 text-coral" />
              {SHELVES_INDEX.coral}
            </p>
          </div>
        </section>
      </main>
      <ReturnHere />
      <Footer year={year} />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: jsonLd(
            shelvesJsonLd(
              shelves.map(({ shelf, books }) => ({ shelf, count: books.length })),
              SHELVES_INDEX.description,
            ),
          ),
        }}
      />
    </div>
  );
}
