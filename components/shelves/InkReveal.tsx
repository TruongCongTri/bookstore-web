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
        const words = p.querySelectorAll(".ink-w");
        if (!words.length) return;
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
