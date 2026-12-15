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
import { copy } from "@/lib/copy";
import { getCatalog } from "@/lib/data/books";
import { getPage, getShelfPage, getShelves, getSiteSettings } from "@/lib/data/site";
import { shelfBooks } from "@/lib/sanho/shelfPages";
import { booksOn, shelfPath, SHELVES_PATH } from "@/lib/sanho/shelves";
import { jsonLd, ogBase } from "@/lib/site";
import { shelvesJsonLd } from "@/lib/structuredData";
import { getCopyrightYear } from "@/lib/year";

/** The reef's own page (`GET /store/pages/tu-sach`): its title, words and the note on the coral. */
async function getReef() {
  const reef = await getPage("tu-sach");
  if (!reef) throw new Error("The API has no page \"tu-sach\" (the shelves' landing page)");
  return reef;
}

export async function generateMetadata(): Promise<Metadata> {
  const [reef, site] = await Promise.all([getReef(), getSiteSettings()]);
  const title = `Tủ sách — ${reef.title}`;
  return {
    title,
    description: reef.description,
    alternates: { canonical: SHELVES_PATH },
    openGraph: { ...ogBase(site), type: "website", url: SHELVES_PATH, title, description: reef.description },
    twitter: { card: "summary_large_image", title, description: reef.description },
  };
}

/**
 * Every shelf: the reef as a picture (the coral in the middle, the six
 * creatures round it), then each shelf in turn, its books on a 3D shelf as
 * the home page's (a book opened from one reads on through that shelf).
 */
export default async function ShelvesPage() {
  const [all, list, reef, site, year] = await Promise.all([getCatalog(), getShelves(), getReef(), getSiteSettings(), getCopyrightYear()]);
  // Each shelf's page says what its books are to it (the labels over them).
  const pages = await Promise.all(list.map((s) => getShelfPage(s.slug)));
  const shelves = list.map((shelf, k) => ({ shelf, books: booksOn(shelf, all), labels: pages[k]?.labels ?? {} }));

  return (
    <div className="shelf" data-shelf="coral">
      <ShelfHeader current={null} />
      <main>
        <section className="shelf-hero reef-hero shelf-pad" aria-labelledby="reef-title">
          <div className="shelf-hero-text">
            <p className="t-label text-[11px]">
              [ {upper(reef.label)} · {list.length} {upper("tủ")} ]
            </p>
            <h1 id="reef-title" className="t-display shelf-title">
              {reef.title}
            </h1>
            {reef.intro[0] && <p className="shelf-tagline">{reef.intro[0]}</p>}
            {reef.intro.slice(1).map((p, i) => (
              <p key={i} className="max-w-[46ch] text-[17px] leading-[1.5]">
                {p}
              </p>
            ))}
          </div>
          <nav aria-label="Rạn san hô" className="reef-ring">
            <div className="reef-ring-coral" aria-hidden>
              <CoralMark grow="now" sway />
            </div>
            {list.map((s, k) => {
              // Round the coral, evenly, the first at the top.
              const a = ((-90 + (k * 360) / list.length) * Math.PI) / 180;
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
                [ {list.length} {upper("tủ sách")} ]
              </h2>
            </div>
          </div>
          <ol className="reef-list reef-shelves mt-4">
            {shelves.map(({ shelf: s, books, labels }, k) => (
              <li key={s.slug} data-shelf={s.slug}>
                <div className="shelf-pad">
                  <PageLink href={shelfPath(s.slug)} className="reef-entry reef-entry--head">
                    <MotifMark motif={s.motif} grow redrawOnHover />
                    <div>
                      <p className="t-label text-[11px] text-ink-soft">
                        [ {k + 1}/{list.length} · {upper(s.creature)} ·{" "}
                        <span className="whitespace-nowrap">
                          {books.length} {upper("cuốn")} ]
                        </span>
                      </p>
                      <h3 className="t-display reef-entry-name mt-2">{s.title}</h3>
                      <p className="mt-2 text-[15px] leading-[1.35] text-ink-soft">{s.tagline}</p>
                    </div>
                    <span className="reef-entry-go">{copy.shelvesPage.enter} →</span>
                  </PageLink>
                </div>
                <BookShelf books={shelfBooks(s, books, labels)} shelf={s.slug} label={s.title} backTitle={copy.shelvesPage.backTitle} compact />
              </li>
            ))}
          </ol>
          <div className="shelf-pad pb-32">
            <p className="shelf-note mt-6 flex max-w-[60ch] items-start gap-3">
              <CoralMark className="mt-0.5 h-6 w-6 shrink-0 text-coral" />
              {reef.fields.coral}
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
              site,
              shelves.map(({ shelf, books }) => ({ shelf, count: books.length })),
              reef.description,
            ),
          ),
        }}
      />
    </div>
  );
}
