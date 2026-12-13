"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, type ComponentProps } from "react";
import { planTransition, runTransition } from "@/lib/pageTransition";

type PageLinkProps = Omit<ComponentProps<typeof Link>, "href" | "onNavigate"> & {
  href: string;
  /** From one review to the next ("next") or back ("prev"): which way the reel advances. */
  reel?: "next" | "prev";
  /** A review's picture and title to travel with it, when they aren't inside the link (the home page's reel). */
  lend?: () => { pic?: Element | null; title?: Element | null };
};

/**
 * A link to another of the site's pages that crosses to it in that page's
 * own way (lib/pageTransition.ts): the click's point and the link itself
 * (its creature, its picture and title) go with it. A link the browser
 * handles itself (a new tab, a modified click) and browsers without view
 * transitions go as a plain link does.
 */
export function PageLink({ href, reel, lend, onClick, replace, scroll, ...rest }: PageLinkProps) {
  const router = useRouter();
  const clicked = useRef<{ link: HTMLAnchorElement; x: number; y: number } | null>(null);
  return (
    <Link
      href={href}
      replace={replace}
      scroll={scroll}
      {...rest}
      onClick={(e) => {
        clicked.current = { link: e.currentTarget, x: e.clientX, y: e.clientY };
        onClick?.(e);
      }}
      onNavigate={(e) => {
        const c = clicked.current;
        clicked.current = null;
        // A click from the keyboard has no point: the link's middle stands in.
        const plan = planTransition(href, { link: c?.link, point: c && (c.x || c.y) ? { x: c.x, y: c.y } : null, reel, ...lend?.() });
        if (!plan) return;
        e.preventDefault();
        const options = { scroll: scroll !== false };
        runTransition(plan, () => (replace ? router.replace(href, options) : router.push(href, options)));
      }}
    />
  );
}
