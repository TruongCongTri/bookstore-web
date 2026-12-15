import { CoralMark } from "@/components/home/CoralMark";
import { CartLink } from "@/components/shelves/CartLink";
import { HeadHeight } from "@/components/shelves/HeadHeight";
import { PageLink } from "@/components/transitions/PageLink";
import { copy } from "@/lib/copy";
import { getSiteSettings } from "@/lib/data/site";
import { upper } from "@/lib/format";
import { SHELVES_PATH } from "@/lib/sanho/shelves";
import { BLOG_PATH } from "@/lib/site";

/** Điểm sách's bar, as the shelves' (the shop's name, home, the cart), in the deep sea's colours. */
export async function DeepHeader({ onList }: { onList: boolean }) {
  const site = await getSiteSettings();
  return (
    <header className="legal-nav shelf-head deep-head">
      <HeadHeight />
      <div className="legal-bar">
        <PageLink href="/" className="nav-brand font-mono text-[17px] uppercase leading-none tracking-[0.03em] md:text-[20px]">
          <CoralMark className="nav-mark" />
          {site.name}
        </PageLink>
        <div className="flex items-center gap-4">
          <PageLink href="/" className="t-label hidden min-[480px]:inline">
            ← {upper("Về trang chủ")}
          </PageLink>
          <CartLink backTitle={copy.blog.back} />
        </div>
      </div>
      <nav aria-label={copy.nav.reviews} className="legal-tabs">
        <PageLink href={BLOG_PATH} className="t-label legal-tab" aria-current={onList ? "page" : undefined}>
          [ {upper(copy.nav.reviews)} ]
        </PageLink>
        <PageLink href={SHELVES_PATH} className="t-label legal-tab">
          {upper(copy.blog.shelves)} →
        </PageLink>
      </nav>
    </header>
  );
}
