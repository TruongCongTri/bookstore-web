"use client";

import { createContext, useContext, useEffect, useLayoutEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import Lenis, { type VirtualScrollData } from "lenis";
import { fragmentOf } from "@/lib/homeSections";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(ScrollTrigger);

/**
 * Wheel and touch input the page takes over before Lenis sees it (see `useScrollGuard`): false for input it has
 * dealt with, which Lenis then leaves alone.
 */
export type ScrollGuard = (data: VirtualScrollData) => boolean;

/** Holds the Lenis instance, which only exists in the browser after mount. */
function createLenisHolder() {
  let value: Lenis | null = null;
  const listeners = new Set<() => void>();
  return {
    guards: new Set<ScrollGuard>(),
    get: () => value,
    set(next: Lenis | null) {
      value = next;
      listeners.forEach((l) => l());
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

type LenisHolder = ReturnType<typeof createLenisHolder>;

const LenisContext = createContext<LenisHolder | null>(null);
const noopSubscribe = () => () => {};

export function useLenis(): Lenis | null {
  const holder = useContext(LenisContext);
  return useSyncExternalStore(
    holder?.subscribe ?? noopSubscribe,
    () => holder?.get() ?? null,
    () => null,
  );
}

/**
 * Wheel and touch input to the page goes through `guard` first. It returns false for input it has dealt with, which
 * Lenis then leaves alone; it prevents the event's default itself where the browser would otherwise scroll (a touch
 * that starts a pan). Keep `guard` stable (a callback): it is put in place again whenever it changes.
 */
export function useScrollGuard(guard: ScrollGuard) {
  const holder = useContext(LenisContext);
  useEffect(() => {
    if (!holder) return;
    holder.guards.add(guard);
    return () => {
      holder.guards.delete(guard);
    };
  }, [holder, guard]);
}

/**
 * Lenis smooth scrolling, driven by GSAP's ticker so ScrollTrigger and the
 * WebGL frame read the same scroll value on every tick.
 *
 * The home page places the page itself (`restore` off): it opens on its
 * intro, from the top (`fromTop`), unless its address names a place on it
 * (`/#tim-sach`, where the browser has put it); a book page positions itself
 * on its book. Other pages (`restore`) leave the scroll position to the
 * browser and the router. `anchors`: links to a place on the same page
 * (`#shelf-books`) glide there; off, they jump (and the page takes it from
 * there: the home page's sections).
 *
 * A link followed while the page is still easing opens the new page where the
 * router puts it (its top, or its #section): Lenis ignores the browser's
 * scroll events while it eases, so left alone it would carry the new page on
 * to where the old one was heading.
 */
export function SmoothScroll({
  children,
  fromTop = true,
  restore = false,
  anchors = true,
}: {
  children: ReactNode;
  fromTop?: boolean;
  restore?: boolean;
  anchors?: boolean;
}) {
  const [holder] = useState(createLenisHolder);
  const [startAtTop] = useState(fromTop && !restore);
  const [manual] = useState(!restore);
  const [glideToAnchors] = useState(anchors);
  const pathname = usePathname();

  // Made and taken down in the layout phase: a layout left for another stops scrolling in the commit that places the
  // new page (a passive cleanup would give its easing a frame or two to drag the new page along).
  useLayoutEffect(() => {
    if (manual) history.scrollRestoration = "manual";
    const id = fragmentOf(window.location.hash);
    if (startAtTop && !(id && document.getElementById(id))) window.scrollTo(0, 0);

    const lenis = new Lenis({
      autoRaf: false,
      lerp: 0.085,
      smoothWheel: true,
      anchors: glideToAnchors,
      virtualScroll: (data) => {
        for (const guard of holder.guards) if (!guard(data)) return false;
        return true;
      },
    });
    lenis.on("scroll", ScrollTrigger.update);
    const tick = (time: number) => lenis.raf(time * 1000);
    // Prioritised so Lenis updates before anything else reads the scroll position.
    gsap.ticker.add(tick, false, true);
    gsap.ticker.lagSmoothing(0);
    holder.set(lenis);

    return () => {
      gsap.ticker.remove(tick);
      lenis.destroy();
      holder.set(null);
      if (manual) history.scrollRestoration = "auto";
    };
  }, [holder, startAtTop, manual, glideToAnchors]);

  // A page of this layout opened while Lenis eases: the router has just placed it (see above), so Lenis stops there.
  // (Runs after the router's scroll, which sits below this. Lenis's own moves, a book page glided to with its address
  // following, leave the page where Lenis has it.)
  useLayoutEffect(() => {
    const lenis = holder.get();
    if (lenis?.isScrolling === "smooth" && Math.abs(window.scrollY - lenis.animatedScroll) > 2) lenis.reset();
  }, [holder, pathname]);

  return <LenisContext value={holder}>{children}</LenisContext>;
}
