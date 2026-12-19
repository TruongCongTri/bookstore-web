"use client";

import { useEffect, useState } from "react";
import { MotifMark } from "@/components/marks/MotifMark";
import { copy } from "@/lib/copy";
import { upper } from "@/lib/format";
import type { MotifId } from "@/lib/motifs";
import { CoralMark } from "./CoralMark";
import { useHome } from "./store";

/**
 * The shelf on a reef: a large creature behind the row's right end — the
 * chosen book's shelf's (lib/sanho/shelves.ts), or the coral for a book on
 * none — growing each time the shelf comes, and swaying while it shows. When
 * the choice settles on a book from another shelf, its creature takes over
 * (the old one fades as the new one grows). Only on the home shelf: over the
 * tour it would sit on the artwork, and on a book's page, the cart or an open
 * book it would only get in the way.
 */
export function StageReef({ motifs }: { motifs: readonly MotifId[] }) {
  const on = useHome((s) => s.phase === "shelf" && !s.detail && !s.cartView && s.reading === null);
  const want = useHome((s) => motifs[s.current] ?? "coral");
  return <Reef on={on} want={want} />;
}

/** The creature behind a shelf's row (`want`), shown while `on`: the home page's and the shelves' pages' 3D shelves. */
export function Reef({ on, want }: { on: boolean; want: MotifId }) {
  const [shown, setShown] = useState<MotifId>(want);
  // Each creature that has shown, kept (fading) so it can show again without being redrawn from nothing.
  const [seen, setSeen] = useState<MotifId[]>([want]);

  // Wait for the choice to settle: running along the shelf shouldn't flick through creatures.
  useEffect(() => {
    if (want === shown) return;
    const t = window.setTimeout(() => {
      setShown(want);
      setSeen((s) => (s.includes(want) ? s : [...s, want]));
    }, 520);
    return () => window.clearTimeout(t);
  }, [want, shown]);

  return (
    <div className="stage-reef" data-on={on ? "" : undefined} aria-hidden>
      {seen.map((id) => (
        <div key={id} data-active={id === shown ? "" : undefined}>
          <MotifMark motif={id} grow={on && id === shown} whole sway />
        </div>
      ))}
    </div>
  );
}

/**
 * While the 3D shelf is made ready: the coral grows in the middle of the
 * stage, then fades as the books come (and leaves the page). Not over a book's
 * page or the cart, which have their own text there. On a plate of the page's
 * surface: the first artwork is already there under it.
 */
export function StageLoader() {
  const done = useHome((s) => s.sceneReady || s.detail || s.cartView);
  // Done on the first render (a book's page or the cart): never shown.
  const [gone, setGone] = useState(done);
  if (gone) return null;
  return (
    <div
      className="stage-loader"
      data-done={done ? "" : undefined}
      role="status"
      onTransitionEnd={(e) => {
        if (done && e.target === e.currentTarget) setGone(true);
      }}
    >
      <div className="stage-loader-plate">
        <CoralMark grow="now" />
        <p className="t-label text-[11px]">[ {upper(copy.stageLoading)} ]</p>
      </div>
    </div>
  );
}
