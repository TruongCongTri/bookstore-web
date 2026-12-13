"use client";

import { Fragment, useLayoutEffect, useRef, useState, type ReactNode } from "react";

/**
 * Starts the shop over each time the reader comes back to it from another part of the site.
 *
 * Next keeps a route the reader has left in the page, hidden (React's `<Activity>`), and shows it again — state, DOM
 * and all — when they return, by Back or by a link. The shop starts from its URL: the 3D scene, the scroll, a book's
 * page rising in. Kept, it would come back mid-way through whatever it was doing as they left (a book's page flying
 * away towards a shelf's page, say). So it lets go of everything while hidden and mounts afresh when shown, as if
 * the page had just loaded at that address.
 */
export function FreshOnReturn({ children }: { children: ReactNode }) {
  const [run, setRun] = useState({ n: 0, away: false });
  const pending = useRef(0);
  useLayoutEffect(() => {
    // Shown again: mount afresh, before the browser paints. (Strict Mode's instant re-run in development lands
    // here too, and only cancels the hiding below.)
    window.clearTimeout(pending.current);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- only once shown again: one render, before paint
    if (run.away) setRun(({ n }) => ({ n: n + 1, away: false }));
    return () => {
      // Hidden (a moment later, so not Strict Mode's re-run): let go of it all — the scene, its canvas, the page.
      pending.current = window.setTimeout(() => setRun(({ n }) => ({ n, away: true })));
    };
  }, [run.away]);
  return run.away ? null : <Fragment key={run.n}>{children}</Fragment>;
}
