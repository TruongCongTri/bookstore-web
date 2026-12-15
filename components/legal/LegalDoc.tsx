import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageLink } from "@/components/transitions/PageLink";
import { getPage, getPages, getSiteSettings } from "@/lib/data/site";
import { formatDate, upper } from "@/lib/format";
import { ogBase } from "@/lib/site";

/** A policy page's title, description and address (`GET /store/pages/{slug}`). */
export async function legalMetadata(slug: string): Promise<Metadata> {
  const [page, site] = await Promise.all([getPage(slug), getSiteSettings()]);
  if (!page) return {};
  const path = `/${page.slug}`;
  return {
    title: page.title,
    description: page.description,
    alternates: { canonical: path },
    openGraph: { ...ogBase(site), type: "article", title: page.title, description: page.description, url: path },
  };
}

/**
 * A policy page (`GET /store/pages/{slug}`), set like the book pages' copy: mono
 * labels, dotted rules, a sticky contents list beside the text on wide
 * screens. Its tabs are the API's policies (`GET /store/pages?filter[group]=legal`), and
 * the seller under it is the site settings' (`GET /store/site`).
 */
export async function LegalDoc({ slug }: { slug: string }) {
  const [page, pages, site] = await Promise.all([getPage(slug), getPages("legal"), getSiteSettings()]);
  if (!page) notFound();
  const { company } = site;
  return (
    <div className="legal">
      <header className="legal-nav">
        <div className="legal-bar">
          <PageLink href="/" className="font-mono text-[17px] uppercase leading-none tracking-[0.03em] md:text-[20px]">
            {site.name}
          </PageLink>
          <PageLink href="/" className="t-label">
            ← {upper("Về trang chủ")}
          </PageLink>
        </div>
        <nav aria-label="Chính sách" className="legal-tabs">
          <span className="t-label">[ {upper("Chính sách")} ]</span>
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {pages.map((p) => (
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
          [ {upper("Cập nhật")}: {formatDate(page.updatedAt)} ]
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
            {page.intro.map((t, i) => (
              <p key={i} className="legal-intro">
                {t}
              </p>
            ))}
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
          {company.name} · MST {company.taxCode}
          <br />
          {company.address.join(", ")} · Hotline {company.hotline} · {company.email}
        </p>
        <p className="font-mono">
          {pages.map((p, i) => (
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
