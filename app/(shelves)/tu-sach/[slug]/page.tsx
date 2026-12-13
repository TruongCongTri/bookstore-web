import { Suspense } from "react";
import type { Metadata } from "next";
import { PageLink } from "@/components/transitions/PageLink";
import { notFound } from "next/navigation";
import { ShelfBrowser } from "@/components/bookshelf/ShelfBrowser";
import { Footer } from "@/components/home/Footer";
import { MotifMark } from "@/components/marks/MotifMark";
import { InkReveal } from "@/components/shelves/InkReveal";
import { InkWords } from "@/components/shelves/InkWords";
import { ArmList, NautilusArt, OctopusArt, PearlArt, SeahorseArt, StarfishArt, TwoFishArt } from "@/components/shelves/ShelfArt";
import { ShelfHeader } from "@/components/shelves/ShelfHeader";
import { ReturnHere } from "@/components/shelves/ShelfScroll";
import { ReefRow } from "@/components/shelves/ReefRow";
import { copy } from "@/lib/copy";
import { upper } from "@/lib/format";
import { getBooks } from "@/lib/sanho/catalog";
import { SHELF_PAGES, shelfBooks, type ShelfPageCopy } from "@/lib/sanho/shelfPages";
import { booksOn, shelfBySlug, shelfPath, SHELF_SLUGS, SHELVES, SHELVES_PATH, type Shelf } from "@/lib/sanho/shelves";
import type { Book } from "@/lib/sanho/types";
import { jsonLd, OG_BASE } from "@/lib/site";
import { shelfJsonLd } from "@/lib/structuredData";
import { getCopyrightYear } from "@/lib/year";

/** Every shelf is prerendered (and refreshed with the catalogue); any other address is a 404. */
export function generateStaticParams() {
  return SHELF_SLUGS.map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: PageProps<"/tu-sach/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const shelf = shelfBySlug(slug);
  if (!shelf) return {};
  const books = booksOn(shelf, await getBooks());
  const page = SHELF_PAGES[shelf.slug];
  const path = shelfPath(shelf.slug);
  const title = `${shelf.title} — ${shelf.tagline.replace(/[.:]$/, "")}`;
  const cover = books[0]?.cover;
  const images = cover ? [{ url: cover.lg || cover.src, alt: `Bìa sách ${books[0].title}` }] : undefined;
  return {
    title,
    description: page.seo,
    keywords: [
      shelf.title,
      shelf.name,
      shelf.english,
      `sách ${shelf.name.toLowerCase()}`,
      "San Hô Books",
      ...books.slice(0, 8).map((b) => b.title),
    ],
    alternates: { canonical: path },
    openGraph: {
      ...OG_BASE,
      type: "website",
      url: path,
      title,
      description: page.seo,
      images,
    },
    twitter: {
      card: "summary_large_image",
      title,
      description: page.seo,
      images: images?.map((i) => i.url),
    },
  };
}

/**
 * The page's shell (the bar, the footer) is the same for every shelf, so one
 * prefetch serves every link to a shelf; the shelf itself is read inside the
 * boundary (each is prerendered whole for a first visit).
 */
export default async function ShelfPage({ params }: PageProps<"/tu-sach/[slug]">) {
  const year = await getCopyrightYear();
  return (
    <div className="shelf">
      <Suspense fallback={<ShelfWaiting />}>
        <ShelfBody params={params} />
      </Suspense>
      <Footer year={year} />
    </div>
  );
}

/** Until the shelf arrives: the bar, and the opening's space. */
function ShelfWaiting() {
  return (
    <>
      <ShelfHeader current={null} />
      <div className="shelf-hero shelf-pad min-h-[min(calc(100svh-84px),940px)]" aria-busy="true" />
    </>
  );
}

async function ShelfBody({ params }: { params: PageProps<"/tu-sach/[slug]">["params"] }) {
  const { slug } = await params;
  const shelf = shelfBySlug(slug);
  if (!shelf) notFound();
  const all = await getBooks();
  const books = booksOn(shelf, all);
  const page = SHELF_PAGES[shelf.slug];
  const counts = Object.fromEntries(SHELVES.map((s) => [s.slug, booksOn(s, all).length]));

  return (
    <div data-shelf={shelf.slug}>
      <ShelfHeader current={shelf.slug} />
      <main>
        {shelf.slug === "song-ngu" ? (
          <SplitHero shelf={shelf} page={page} count={books.length} />
        ) : (
          <Hero shelf={shelf} page={page} books={books} />
        )}
        <Why shelf={shelf} page={page} counts={counts} />

        {/* The books on a 3D shelf, as the home page's, with "Tìm sách"'s search, filters and sort under it. */}
        <section className="shelf-section" aria-labelledby="shelf-books">
          <div className="shelf-pad">
            <div className="border-t border-ink/35 pt-[9px]">
              <h2 id="shelf-books" className="t-label text-[11px]">
                [ {books.length} {upper("cuốn trong")} {upper(shelf.title)} ]
              </h2>
            </div>
          </div>
          <ShelfBrowser shelf={shelf.slug} books={shelfBooks(shelf, books)} label={shelf.title} backTitle={shelf.title} />
        </section>

        <section className="shelf-section shelf-pad pb-32" aria-labelledby="shelf-others">
          <div className="flex flex-wrap items-baseline justify-between gap-3 border-t border-ink/35 pt-[9px]">
            <h2 id="shelf-others" className="t-label text-[11px]">
              [ {upper("Các tủ sách khác của rạn")} ]
            </h2>
            <PageLink href={SHELVES_PATH} className="t-label text-[11px] underline underline-offset-4 hover:decoration-2">
              {upper(copy.catalog.allShelves)} →
            </PageLink>
          </div>
          <ReefRow counts={counts} except={shelf.slug} />
        </section>
      </main>
      <ReturnHere />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: jsonLd(shelfJsonLd(shelf, books, page.seo)),
        }}
      />
    </div>
  );
}

const number = (shelf: Shelf) => `${SHELVES.indexOf(shelf) + 1}/${SHELVES.length}`;

/** The opening: the shelf's name in its creature's water, and the creature, drawn to say what it means. */
function Hero({ shelf, page, books }: { shelf: Shelf; page: ShelfPageCopy; books: Book[] }) {
  const art =
    shelf.slug === "gioi" ? (
      <SeahorseArt />
    ) : shelf.slug === "van-hoc" ? (
      <PearlArt />
    ) : shelf.slug === "thieu-nhi" ? (
      <StarfishArt />
    ) : shelf.slug === "phi-hu-cau" && page.plate ? (
      <NautilusArt plate={page.plate} />
    ) : shelf.slug === "bach-khoa" && page.arms ? (
      <OctopusArt books={books} arms={page.arms} />
    ) : (
      <div className="shelf-art" aria-hidden>
        <MotifMark motif={shelf.motif} grow="now" />
      </div>
    );
  return (
    <section className="shelf-hero shelf-pad" aria-labelledby="shelf-title">
      <div className="shelf-hero-text">
        <p className="t-label text-[11px]">
          [ {upper("Tủ sách")} {number(shelf)} · {upper(shelf.creature)} ]
        </p>
        <h1 id="shelf-title" className="t-display shelf-title">
          {shelf.title}
        </h1>
        <p lang="en" className="t-label">
          {shelf.english}
        </p>
        <p className="shelf-tagline">{shelf.tagline}</p>
        <HeroMeta count={books.length} />
        {shelf.slug === "bach-khoa" && page.arms && <ArmList books={books} arms={page.arms} />}
      </div>
      {art}
    </section>
  );
}

/** How many books, and down to them on the shelf's own 3D shelf. */
function HeroMeta({ count }: { count: number }) {
  return (
    <div className="shelf-hero-meta">
      <a href="#shelf-books" className="t-label underline-offset-4 hover:underline">
        [ {count} {upper("cuốn")} ↓ ]
      </a>
      <a href="#shelf-books" className="pill">
        <span>+ Xem trên kệ 3D +</span>
      </a>
    </div>
  );
}

/** Song ngữ: the opening in two waters, Vietnamese and English side by side, the two fish going round between them. */
function SplitHero({ shelf, page, count }: { shelf: Shelf; page: ShelfPageCopy; count: number }) {
  const en = page.en;
  return (
    <section className="shelf-hero shelf-hero--split" aria-labelledby="shelf-title">
      <div className="shelf-hero-text shelf-pad">
        <p className="t-label text-[11px]">
          [ {upper("Tủ sách")} {number(shelf)} · {upper(shelf.creature)} ]
        </p>
        <h1 id="shelf-title" className="t-display shelf-title">
          {shelf.title}
        </h1>
        <p className="shelf-tagline">{shelf.tagline}</p>
        <HeroMeta count={count} />
      </div>
      {en && (
        <div className="shelf-hero-text shelf-pad" lang="en">
          <p className="t-label text-[11px]">[ Shelf {number(shelf)} · Two fish ]</p>
          <p className="t-display shelf-title">{en.title}</p>
          <p className="shelf-tagline">{en.tagline}</p>
        </div>
      )}
      <TwoFishArt />
    </section>
  );
}

/** "Vì sao là …?": why the creature, beside the creature itself. */
function Why({ shelf, page, counts }: { shelf: Shelf; page: ShelfPageCopy; counts: Record<string, number> }) {
  const kin = shelf.kids ? SHELVES.filter((s) => s.kids && s.slug !== shelf.slug) : [];
  if (page.en) {
    return (
      <section className="shelf-why shelf-why--two shelf-pad" aria-labelledby="shelf-why">
        {[
          {
            lang: "vi",
            why: page.why,
            meaning: page.meaning,
            label: "Ý nghĩa",
            id: "shelf-why",
          },
          {
            lang: "en",
            why: page.en.why,
            meaning: page.en.meaning,
            label: "Meaning",
            id: undefined,
          },
        ].map((col) => (
          <InkReveal key={col.lang} lang={col.lang} className="shelf-why-body">
            <div className="border-t border-ink/35 pt-[9px]">
              <p className="t-label text-[11px]">[ {upper(col.label)} ]</p>
            </div>
            <h2 id={col.id} className="t-display mb-2 mt-3">
              {col.why}
            </h2>
            {col.meaning.map((p, i) => (
              <p key={i} data-ink>
                <InkWords text={p} />
              </p>
            ))}
            {col.lang === "vi" && <Kin kin={kin} counts={counts} />}
          </InkReveal>
        ))}
      </section>
    );
  }
  return (
    <section className="shelf-why shelf-pad" aria-labelledby="shelf-why">
      <div>
        <div className="border-t border-ink/35 pt-[9px]">
          <p className="t-label text-[11px]">[ {upper(shelf.creature)} ]</p>
        </div>
        <h2 id="shelf-why" className="t-display mt-4">
          {page.why}
        </h2>
        <MotifMark motif={shelf.motif} grow sway className="shelf-why-mark" />
      </div>
      <InkReveal className="shelf-why-body">
        <div className="border-t border-ink/35 pt-[9px]">
          <p className="t-label text-[11px]">[ {upper("Ý nghĩa")} ]</p>
        </div>
        {page.meaning.map((p, i) => (
          <p key={i} data-ink>
            <InkWords text={p} />
          </p>
        ))}
        {page.colors && (
          <div className="mt-4 grid gap-3">
            <ul className="shelf-swatches">
              {page.colors.swatches.map((c) => (
                <li key={c.name}>
                  <i style={{ "--c": c.css } as React.CSSProperties} aria-hidden />
                  <span>
                    <b className="font-medium">{c.name}</b> — {c.stands}
                  </span>
                </li>
              ))}
            </ul>
            <p className="shelf-note">{page.colors.note}</p>
          </div>
        )}
        <Kin kin={kin} counts={counts} />
      </InkReveal>
    </section>
  );
}

/** The children's shelves name each other. */
function Kin({ kin, counts }: { kin: Shelf[]; counts: Record<string, number> }) {
  if (!kin.length) return null;
  return (
    <p className="shelf-note mt-2">
      Cho bạn nhỏ còn có{" "}
      {kin.map((s, i) => (
        <span key={s.slug}>
          {i > 0 && " và "}
          <PageLink href={shelfPath(s.slug)} className="text-ink underline underline-offset-2 hover:decoration-2">
            {s.title}
          </PageLink>{" "}
          ({counts[s.slug] ?? 0} cuốn)
        </span>
      ))}
      .
    </p>
  );
}
