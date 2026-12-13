"use client";

import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect } from "react";
import { prepareTransitions, transitionArrived } from "@/lib/pageTransition";

/**
 * Tells a page transition the router has arrived (lib/pageTransition.ts).
 * In the root layout after the page, so its layout effect runs after the
 * page's own (and the router's scroll to the top): the new page is captured
 * where it will be. Once, when the browser is idle, it readies what the
 * transitions draw.
 */
export function TransitionDriver() {
  const pathname = usePathname();
  useLayoutEffect(() => {
    transitionArrived(pathname);
  }, [pathname]);
  useEffect(() => {
    if (typeof requestIdleCallback === "function") {
      const id = requestIdleCallback(prepareTransitions, { timeout: 4000 });
      return () => cancelIdleCallback(id);
    }
    const id = window.setTimeout(prepareTransitions, 1500);
    return () => window.clearTimeout(id);
  }, []);
  return null;
}
