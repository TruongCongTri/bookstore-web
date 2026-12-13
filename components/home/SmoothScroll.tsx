"use client";

import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import Lenis from "lenis";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(ScrollTrigger);

/** Holds the Lenis instance, which only exists in the browser after mount. */
function createLenisHolder() {
  let value: Lenis | null = null;
  const listeners = new Set<() => void>();
  return {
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
 * Lenis smooth scrolling, driven by GSAP's ticker so ScrollTrigger and the
 * WebGL frame read the same scroll value on every tick.
 *
 * The home page places the page itself (`restore` off): it always opens on
 * its intro, from the top (`fromTop`), and a book page positions itself on
 * its book. Other pages (`restore`) leave the scroll position to the
 * browser and the router.
 */
export function SmoothScroll({ children, fromTop = true, restore = false }: { children: ReactNode; fromTop?: boolean; restore?: boolean }) {
  const [holder] = useState(createLenisHolder);
  const [startAtTop] = useState(fromTop && !restore);
  const [manual] = useState(!restore);

  useEffect(() => {
    if (manual) history.scrollRestoration = "manual";
    if (startAtTop) window.scrollTo(0, 0);

    const lenis = new Lenis({ autoRaf: false, lerp: 0.085, smoothWheel: true, anchors: true });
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
  }, [holder, startAtTop, manual]);

  return <LenisContext value={holder}>{children}</LenisContext>;
}
