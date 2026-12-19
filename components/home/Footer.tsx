"use client";

import { PageLink } from "@/components/transitions/PageLink";
import { useRef, useState, type FormEvent } from "react";
import { HOME_ANCHORS } from "@/lib/homeSections";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import { useGSAP } from "@gsap/react";
import { useSiteData } from "@/components/providers/SiteData";
import { copy } from "@/lib/copy";
import { upper } from "@/lib/format";
import { shelfPath, SHELVES_PATH } from "@/lib/sanho/shelves";
import { BLOG_PATH } from "@/lib/site";
import { MotifMark } from "@/components/marks/MotifMark";
import { CoralMark } from "./CoralMark";

gsap.registerPlugin(ScrollTrigger, SplitText, useGSAP);

export function Footer({ year }: { year: number }) {
  const { site, shelves, legal } = useSiteData();
  const rootRef = useRef<HTMLElement>(null);
  const [note, setNote] = useState<string | null>(null);

  useGSAP(
    () => {
      const manifesto = rootRef.current?.querySelector<HTMLElement>("[data-manifesto]");
      if (!manifesto || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const split = SplitText.create(manifesto, { type: "words" });
      // Words ink in as the paragraph scrolls through the viewport. (Their pale start is on them before the tweens
      // are made, so none asks the browser for it between the others' writes: see InkReveal.)
      for (const w of split.words) (w as HTMLElement).style.opacity = "0.16";
      gsap.fromTo(
        split.words,
        { opacity: 0.16 },
        {
          opacity: 1,
          stagger: 0.08,
          ease: "none",
          scrollTrigger: { trigger: manifesto, start: "top 82%", end: "bottom 55%", scrub: 0.6 },
        },
      );
    },
    { scope: rootRef },
  );

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    // No newsletter backend yet — say so instead of pretending to subscribe.
    setNote(copy.footer.submitPending);
  };

  return (
    // The page ends as a San Hô book does: on its endpaper, the coral running off the corner (`.endpaper` gives
    // everything inside the paper's colours).
    <footer ref={rootRef} id={HOME_ANCHORS.footer} className="endpaper relative z-20 px-2 pb-6 pt-[13px] md:px-4">
      <div className="coral-corner coral-corner--endpaper" aria-hidden>
        <div>
          <CoralMark grow whole />
        </div>
      </div>
      <div className="border-t border-ink/35 pt-[9px]">
        <p className="t-label text-[11px]">[ {upper(copy.sectionLabels.footer)} ]</p>
      </div>

      {/* The name, defined: set as the other sections' titles are, then glossed as in a dictionary. */}
      <dl>
        <dt
          className="t-display mb-[14px] mt-[18px] text-[clamp(64px,12vw,137.5px)] font-light leading-none tracking-[-0.02em]"
          style={{ fontVariationSettings: '"wdth" 82', fontStretch: "82%" }}
        >
          <dfn className="not-italic">{site.about.word}</dfn>:
        </dt>
        <dd className="min-[900px]:max-w-[calc(40vw-50px)]">
          <p className="t-label text-[11px]">[ {upper(site.about.gloss)} ]</p>
          <p className="mt-3 text-[15px] leading-[1.25] min-[900px]:text-[17px] min-[900px]:leading-[1.5]">{site.about.meaning}</p>
        </dd>
      </dl>

      <p data-manifesto className="t-serif mt-20 max-w-[54ch] text-[clamp(26px,2.75vw,42px)] leading-[1.14] md:mt-28">
        {site.about.manifesto}
      </p>

      <div className="mt-24 max-w-[620px] md:mt-32">
        <p className="t-label">[ {upper(copy.footer.updatesLabel)} ]</p>
        <p className="mt-3 text-[17px] md:text-[19px]">{copy.footer.updatesCopy(site.name)}</p>
        <form onSubmit={onSubmit} className="mt-8 flex items-end gap-5">
          <label htmlFor="footer-email" className="sr-only">
            Email
          </label>
          <input
            id="footer-email"
            type="email"
            required
            autoComplete="email"
            placeholder={copy.footer.emailPlaceholder}
            className="w-full max-w-[460px] border-b border-ink bg-transparent pb-2 font-mono text-[15px] outline-none placeholder:text-ink-faint focus:border-coral focus:shadow-[0_1px_0_var(--coral)]"
          />
          <button type="submit" className="pill shrink-0 text-ink">
            <span>+ {copy.footer.submit} +</span>
          </button>
        </form>
        <p className="mt-3 text-[13px] text-ink-soft" aria-live="polite">
          {note ?? copy.footer.finePrint}
        </p>
        <div className="mt-8 flex gap-5">
          {site.social.map((s) => (
            <a key={s.url} href={s.url} target="_blank" rel="noopener noreferrer" className="t-label underline-offset-4 hover:underline">
              [ {s.label} ↗ ]
            </a>
          ))}
        </div>
      </div>

      {/* The shelves, each with its creature. */}
      <nav aria-label="Tủ sách" className="mt-24 md:mt-32">
        <PageLink href={SHELVES_PATH} className="t-label underline-offset-4 hover:underline">
          [ {upper(copy.catalog.shelves(site.name))} ]
        </PageLink>
        <ul className="mt-4 flex max-w-[980px] flex-wrap gap-x-6 gap-y-3 text-[15px] md:text-[17px]">
          {shelves.map((s) => (
            <li key={s.slug}>
              <PageLink href={shelfPath(s.slug)} className="inline-flex items-center gap-2 underline underline-offset-4 hover:decoration-2">
                <MotifMark motif={s.motif} className="footer-shelf-mark" />
                {s.title}
              </PageLink>
            </li>
          ))}
        </ul>
      </nav>
      {/* And what San Hô writes about them. */}
      <p className="mt-10">
        <PageLink href={BLOG_PATH} className="t-label underline-offset-4 hover:underline">
          [ {upper(copy.nav.reviews)} → ]
        </PageLink>
      </p>

      <div className="mt-20 grid gap-y-6 border-t border-dotted border-rule pt-5 text-[13px] md:mt-28 md:grid-cols-2">
        <p className="max-w-[52ch] text-ink-soft">
          {site.company.name}.
          <br />
          Hotline <span className="whitespace-nowrap">{site.company.hotline}</span> · {site.company.email}
        </p>
        <nav aria-label="Chính sách" className="flex flex-wrap gap-x-3 gap-y-1 font-mono md:justify-end">
          {legal.map((l, i) => (
            <span key={l.slug} className="flex gap-3">
              {i > 0 && <span aria-hidden>|</span>}
              <PageLink href={`/${l.slug}`} className="underline underline-offset-2 hover:decoration-2">
                {l.label}
              </PageLink>
            </span>
          ))}
        </nav>
        <p className="font-mono leading-relaxed">
          © {year} {site.name}
          <br />
          {site.company.shortName}
        </p>
        <p className="font-mono leading-relaxed md:text-right">
          {site.company.address.map((line, i) => (
            <span key={i}>
              {i > 0 && <br />}
              {line}
            </span>
          ))}
        </p>
      </div>
    </footer>
  );
}
