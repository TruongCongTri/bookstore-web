"use client";

import { useState } from "react";
import { copy } from "@/lib/copy";
import { upper } from "@/lib/format";
import { CoralMark } from "./CoralMark";
import { useHome } from "./store";

/**
 * The shelf on a reef: a large coral behind the row's right end, growing each
 * time the shelf comes (and swaying while it shows). Only on the home shelf:
 * over the tour it would sit on the artwork, and on a book's page, the cart or
 * an open book it would only get in the way.
 */
export function StageReef() {
  const on = useHome((s) => s.phase === "shelf" && !s.detail && !s.cartView && s.reading === null);
  return (
    <div className="stage-reef" data-on={on ? "" : undefined} aria-hidden>
      <div>
        <CoralMark grow={on} sway />
      </div>
    </div>
  );
}

/**
 * While the 3D shelf is made ready: the coral grows in the middle of the
 * stage, then fades as the books come (and leaves the page). Not over a book's
 * page or the cart, which have their own text there.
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
      <CoralMark grow="now" />
      <p className="t-label text-[11px]">[ {upper(copy.stageLoading)} ]</p>
    </div>
  );
}
