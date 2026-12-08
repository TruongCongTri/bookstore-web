"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import { useGSAP } from "@gsap/react";
import { copy, footerLinks, socialLinks } from "@/lib/copy";
import { upper } from "@/lib/format";
import { CoralMark } from "./CoralMark";

gsap.registerPlugin(ScrollTrigger, SplitText, useGSAP);

export function Footer({ year }: { year: number }) {
  const rootRef = useRef<HTMLElement>(null);
  const [note, setNote] = useState<string | null>(null);

  useGSAP(
    () => {
      const manifesto = rootRef.current?.querySelector<HTMLElement>("[data-manifesto]");
      if (!manifesto || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const split = SplitText.create(manifesto, { type: "words" });
      // Words ink in as the paragraph scrolls through the viewport.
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
    <footer ref={rootRef} id="home-footer" className="endpaper relative z-20 px-2 pb-6 pt-[13px] md:px-4">
      <div className="coral-corner coral-corner--endpaper" aria-hidden>
        <div>
          <CoralMark grow />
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
          <dfn className="not-italic">{copy.footer.coralWord}</dfn>:
        </dt>
        <dd className="min-[900px]:max-w-[calc(40vw-50px)]">
          <p className="t-label text-[11px]">[ {upper(copy.footer.coralGloss)} ]</p>
          <p className="mt-3 text-[15px] leading-[1.25] min-[900px]:text-[17px] min-[900px]:leading-[1.5]">{copy.footer.coralMeaning}</p>
        </dd>
      </dl>

      <p data-manifesto className="t-serif mt-20 max-w-[54ch] text-[clamp(26px,2.75vw,42px)] leading-[1.14] md:mt-28">
        {copy.footer.manifesto}
      </p>

      <div className="mt-24 max-w-[620px] md:mt-32">
        <p className="t-label">[ {upper(copy.footer.updatesLabel)} ]</p>
        <p className="mt-3 text-[17px] md:text-[19px]">{copy.footer.updatesCopy}</p>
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
          {socialLinks.map((s) => (
            <a key={s.href} href={s.href} target="_blank" rel="noopener noreferrer" className="t-label underline-offset-4 hover:underline">
              [ {s.label} ↗ ]
            </a>
          ))}
        </div>
      </div>

      <div className="mt-28 grid gap-y-6 border-t border-dotted border-rule pt-5 text-[13px] md:mt-40 md:grid-cols-2">
        <p className="max-w-[52ch] text-ink-soft">
          {copy.footer.company}.
          <br />
          Hotline <span className="whitespace-nowrap">{copy.footer.hotline}</span> · {copy.footer.email}
        </p>
        <nav aria-label="Chính sách" className="flex flex-wrap gap-x-3 gap-y-1 font-mono md:justify-end">
          {footerLinks.map((l, i) => (
            <span key={l.href} className="flex gap-3">
              {i > 0 && <span aria-hidden>|</span>}
              <Link href={l.href} className="underline underline-offset-2 hover:decoration-2">
                {l.label}
              </Link>
            </span>
          ))}
        </nav>
        <p className="font-mono leading-relaxed">
          © {year} San Hô Books
          <br />
          Sách &amp; Truyền thông San Hô
        </p>
        <p className="font-mono leading-relaxed md:text-right">
          {copy.footer.address[0]}
          <br />
          {copy.footer.address[1]}
        </p>
      </div>
    </footer>
  );
}
