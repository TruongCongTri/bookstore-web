"use client";

import { useRef, type ReactNode } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";

gsap.registerPlugin(ScrollTrigger, useGSAP);

/**
 * Its paragraphs marked `data-ink` (their words in <InkWords>) ink in word
 * by word as they scroll through the screen, as the footer's manifesto does
 * on every page: the same pale start, stagger and scrub. Still for readers
 * who ask for less motion.
 */
export function InkReveal({ children, className, lang }: { children: ReactNode; className?: string; lang?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useGSAP(
    () => {
      const root = ref.current;
      if (!root || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      root.querySelectorAll<HTMLElement>("[data-ink]").forEach((p) => {
        const words = p.querySelectorAll<HTMLElement>(".ink-w");
        if (!words.length) return;
        // The pale start is put on every word first, in one go. A tween then finds its word's start on the word;
        // left to ask the browser for it, each did so just after the one before had written its own, and the page
        // was restyled once a word: seventy times as a shelf's page came in, a second and more of a weak phone's time.
        words.forEach((w) => (w.style.opacity = "0.16"));
        gsap.fromTo(
          words,
          { opacity: 0.16 },
          {
            opacity: 1,
            stagger: 0.08,
            ease: "none",
            scrollTrigger: {
              trigger: p,
              start: "top 82%",
              end: "bottom 55%",
              scrub: 0.6,
            },
          },
        );
      });
    },
    { scope: ref },
  );
  return (
    <div ref={ref} className={className} lang={lang}>
      {children}
    </div>
  );
}
