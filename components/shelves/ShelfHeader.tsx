import { CoralMark } from "@/components/home/CoralMark";
import { MotifMark } from "@/components/marks/MotifMark";
import { PageLink } from "@/components/transitions/PageLink";
import { copy } from "@/lib/copy";
import { upper } from "@/lib/format";
import { getShelves, getSiteSettings } from "@/lib/data/site";
import { SHELVES_PATH, shelfBySlug, shelfPath, type ShelfSlug } from "@/lib/sanho/shelves";
import { BLOG_PATH } from "@/lib/site";
import { CartLink } from "./CartLink";
import { HeadHeight } from "./HeadHeight";

/** The shelves' pages' bar: the shop's name (home), Điểm sách, the cart, and every shelf, each with its creature. */
export async function ShelfHeader({ current }: { current: ShelfSlug | null }) {
  const [shelves, site] = await Promise.all([getShelves(), getSiteSettings()]);
  return (
    <header className="legal-nav shelf-head">
      <HeadHeight />
      <div className="legal-bar">
        <PageLink href="/" className="nav-brand font-mono text-[17px] uppercase leading-none tracking-[0.03em] md:text-[20px]">
          <CoralMark className="nav-mark" />
          {site.name}
        </PageLink>
        <div className="flex items-center gap-4">
          <PageLink href={BLOG_PATH} className="t-label hidden underline-offset-4 hover:underline min-[640px]:inline">
            {upper(copy.nav.reviews)}
          </PageLink>
          <PageLink href="/" className="t-label hidden min-[480px]:inline">
            ← {upper("Về trang chủ")}
          </PageLink>
          <CartLink backTitle={(current && shelfBySlug(current, shelves)?.title) || copy.shelvesPage.backTitle} />
        </div>
      </div>
      <nav aria-label="Tủ sách" className="legal-tabs">
        <PageLink href={SHELVES_PATH} className="t-label legal-tab" aria-current={current === null ? "page" : undefined}>
          [ {upper("Tủ sách")} ]
        </PageLink>
        <div className="flex flex-wrap gap-x-4 gap-y-1.5">
          {shelves.map((s) => (
            <PageLink
              key={s.slug}
              href={shelfPath(s.slug)}
              data-shelf={s.slug}
              className="t-label legal-tab shelf-tab"
              aria-current={s.slug === current ? "page" : undefined}
            >
              <MotifMark motif={s.motif} className="shelf-tab-mark" />
              {upper(s.name)}
            </PageLink>
          ))}
        </div>
      </nav>
    </header>
  );
}
