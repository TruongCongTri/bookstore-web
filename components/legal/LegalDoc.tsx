import { PageLink } from "@/components/transitions/PageLink";
import { upper } from "@/lib/format";
import { LEGAL_PAGES, LEGAL_UPDATED, SELLER, type LegalPage } from "@/lib/legal";

/**
 * A policy page, set like the book pages' copy: mono labels, dotted rules,
 * a sticky contents list beside the text on wide screens.
 */
export function LegalDoc({ page }: { page: LegalPage }) {
  return (
    <div className="legal">
      <header className="legal-nav">
        <div className="legal-bar">
          <PageLink href="/" className="font-mono text-[17px] uppercase leading-none tracking-[0.03em] md:text-[20px]">
            San Hô Books
          </PageLink>
          <PageLink href="/" className="t-label">
            ← {upper("Về trang chủ")}
          </PageLink>
        </div>
        <nav aria-label="Chính sách" className="legal-tabs">
          <span className="t-label">[ {upper("Chính sách")} ]</span>
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {LEGAL_PAGES.map((p) => (
              <PageLink key={p.slug} href={`/${p.slug}`} className="t-label legal-tab" aria-current={p.slug === page.slug ? "page" : undefined}>
                {upper(p.label)}
              </PageLink>
            ))}
          </div>
        </nav>
      </header>

      <main className="legal-main">
        <h1 className="legal-title t-display">{page.title}</h1>
        <p className="t-label legal-meta">
          [ {upper("Cập nhật")}: {LEGAL_UPDATED} ]
        </p>

        <div className="legal-grid">
          <aside className="legal-toc" aria-label="Mục lục">
            <p className="t-label mb-2 text-[11px]">[ {upper("Mục lục")} ]</p>
            <ol>
              {page.blocks.map((b, i) => (
                <li key={i}>
                  <a href={`#muc-${i + 1}`}>{b.heading.replace(/^\d+\.\s*/, "")}</a>
                </li>
              ))}
            </ol>
          </aside>

          <article className="legal-body">
            <p className="legal-intro">{page.intro}</p>
            {page.blocks.map((b, i) => (
              <section key={i} id={`muc-${i + 1}`} className="legal-section">
                <h2>{b.heading}</h2>
                {b.body?.map((t, k) => (
                  <p key={k}>{t}</p>
                ))}
                {b.list && (
                  <ul>
                    {b.list.map((t, k) => (
                      <li key={k}>{t}</li>
                    ))}
                  </ul>
                )}
              </section>
            ))}
          </article>
        </div>
      </main>

      <footer className="legal-foot">
        <p>
          {SELLER.name} · MST {SELLER.taxCode}
          <br />
          {SELLER.address} · Hotline {SELLER.hotline} · {SELLER.email}
        </p>
        <p className="font-mono">
          {LEGAL_PAGES.map((p, i) => (
            <span key={p.slug}>
              {i > 0 && " | "}
              <PageLink href={`/${p.slug}`}>{upper(p.label)}</PageLink>
            </span>
          ))}
        </p>
      </footer>
    </div>
  );
}
