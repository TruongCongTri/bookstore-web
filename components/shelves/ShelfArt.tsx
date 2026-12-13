import Link from "next/link";
import type { CSSProperties } from "react";
import { MotifMark } from "@/components/marks/MotifMark";
import { MOTIFS } from "@/lib/motifs";
import type { ShelfPageCopy } from "@/lib/sanho/shelfPages";
import type { Book } from "@/lib/sanho/types";

/*
 * Each shelf's opening picture: its creature, set so that it shows what the
 * creature means for the books (lib/sanho/shelfPages.ts says it in words).
 * Drawn in the shelf's water colours (`--hero-*`, globals.css). Coordinates
 * are the marks' own: radius 1 round the centre, y down, in a box ±1.1.
 */

/** A point in mark space as a percentage of the box. */
const pct = (v: number) => `${(((v + 1.1) / 2.2) * 100).toFixed(2)}%`;
const vars = (o: Record<string, string | number>) => o as CSSProperties;

/** Giới: two seahorses face to face, in the suffragettes' white and green on their violet. */
export function SeahorseArt() {
  return (
    <div className="shelf-art art-seahorse" aria-hidden>
      <div>
        <MotifMark motif="seahorse" grow="now" />
      </div>
      <div>
        <MotifMark motif="seahorse" grow="now" />
      </div>
    </div>
  );
}

/** Văn học: the pearl in its shell, on nacre, its sheen of rose, lilac and sea-green turning slowly behind it. */
export function PearlArt() {
  return (
    <div className="shelf-art art-pearl" aria-hidden>
      <div className="nacre-sheen" />
      <MotifMark motif="pearl" grow="now" />
    </div>
  );
}

/** Thiếu nhi: starfish in a tide pool, each its own colour and size, drawing themselves one after another. */
const STARS = [
  { x: 54, y: 50, w: 60, r: -8, c: "var(--hero-mark)", t: 11, d: 0 },
  { x: 15, y: 17, w: 23, r: 24, c: "var(--hero-mark-2)", t: 8, d: 0.6 },
  { x: 87, y: 14, w: 18, r: -30, c: "var(--hero-mark-3)", t: 9.5, d: 0.9 },
  { x: 12, y: 82, w: 17, r: 12, c: "var(--hero-mark-4)", t: 7.5, d: 1.2 },
  { x: 87, y: 85, w: 25, r: 40, c: "var(--hero-mark-2)", t: 10, d: 1.5 },
] as const;

export function StarfishArt() {
  return (
    <div className="shelf-art art-starfish" aria-hidden>
      {STARS.map((s, i) => (
        <div
          key={i}
          style={vars({
            left: `${s.x}%`,
            top: `${s.y}%`,
            width: `${s.w}%`,
            color: s.c,
            "--r": `${s.r}deg`,
            "--t": `${s.t}s`,
            "--grow-delay": `${s.d}s`,
          })}
        >
          <MotifMark motif="starfish" grow="now" />
        </div>
      ))}
    </div>
  );
}

/** Song ngữ: the two fish going round across the seam between the opening's two waters (two copies, each clipped to one side). */
export function TwoFishArt() {
  return (
    <div className="art-fish" aria-hidden>
      <div>
        <MotifMark motif="twofish" grow="now" />
      </div>
      <div>
        <MotifMark motif="twofish" grow="now" />
      </div>
    </div>
  );
}

/** Phi hư cấu: the nautilus as a figure in a natural history book, its parts numbered and named underneath. */
export function NautilusArt({ plate }: { plate: NonNullable<ShelfPageCopy["plate"]> }) {
  const a = MOTIFS.nautilus.anchors ?? {};
  // The shell is drawn at 82% of the box (see .art-nautilus); each part's number sits out in the margin.
  const S = 0.82;
  const parts = [
    { at: a.chamber, to: [-0.98, -0.5], name: plate.chamber },
    { at: a.septum, to: [-0.66, 1.0], name: plate.septum },
    { at: a.siphuncle, to: [1.0, -0.32], name: plate.siphuncle },
    { at: a.first, to: [0.9, 0.78], name: plate.first },
  ].filter((p): p is { at: { x: number; y: number }; to: number[]; name: string } => !!p.at);
  return (
    <figure className="shelf-art art-nautilus">
      <div className="art-box" aria-hidden>
        <MotifMark motif="nautilus" grow="now" />
        <svg className="art-callouts" viewBox="-1.1 -1.1 2.2 2.2">
          {parts.map((p, i) => {
            const [x, y] = [p.at.x * S, p.at.y * S];
            const [tx, ty] = p.to;
            // The leader stops at the number's ring.
            const len = Math.hypot(tx - x, ty - y);
            const [ex, ey] = [tx - ((tx - x) / len) * 0.06, ty - ((ty - y) / len) * 0.06];
            return (
              <g key={i}>
                <line x1={x} y1={y} x2={ex} y2={ey} />
                <circle cx={x} cy={y} r={0.014} style={{ fill: "currentColor", stroke: "none" }} />
                <circle cx={tx} cy={ty} r={0.06} />
                <text x={tx} y={ty}>
                  {i + 1}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
      <figcaption>
        <ol className="art-legend">
          {parts.map((p, i) => (
            <li key={i}>
              <span aria-hidden>{i + 1}</span>
              {p.name}
            </li>
          ))}
        </ol>
        <p className="art-caption">{plate.caption}</p>
      </figcaption>
    </figure>
  );
}

/**
 * Bách khoa: the octopus as a diagram, each arm reaching for one of the
 * shelf's books (its subject, linking to it); the last arm is left for the
 * child's next question. The labels stand on an oval round the octopus, each
 * at its arm's bearing, so no two leader lines cross.
 */
const ARM_ORDER = ["arm0", "arm2", "arm1", "arm4", "arm3", "arm6", "arm5", "arm7"];

export function OctopusArt({ books, arms }: { books: Book[]; arms: NonNullable<ShelfPageCopy["arms"]> }) {
  const a = MOTIFS.octopus.anchors ?? {};
  // The octopus is drawn at 76% of the box, centred, against its top (see .art-octopus).
  const S = 0.76;
  const toBox = (p: { x: number; y: number }) => ({
    x: p.x * S,
    y: p.y * S - 1.1 + 1.1 * S,
  });
  const centre = toBox({ x: 0, y: 0.1 });
  const reach = books.slice(0, ARM_ORDER.length - 1);
  const labels = ARM_ORDER.map((key, i) => {
    const tip = toBox(a[key] ?? { x: 0, y: 0 });
    const bearing = Math.atan2(tip.y - centre.y, tip.x - centre.x);
    const [ux, uy] = [Math.cos(bearing), Math.sin(bearing)];
    const at = { x: centre.x + 0.74 * ux, y: centre.y + 0.62 * uy };
    const book = reach[i];
    // Left of the octopus the words end at the line; right of it they start there; under it they hang below.
    const side = ux < -0.5 ? "left" : ux > 0.5 ? "right" : "below";
    return {
      key,
      tip,
      at,
      tx: side === "left" ? "calc(-100% - 6px)" : side === "right" ? "6px" : "-50%",
      ty: side === "below" ? "4px" : "-50%",
      text: book ? (arms.topics[book.id] ?? book.title) : i === ARM_ORDER.length - 1 ? arms.free : null,
      book,
    };
  }).filter((l) => l.text);
  return (
    <div className="shelf-art art-octopus">
      <div className="art-box">
        <MotifMark motif="octopus" grow="now" />
        <svg className="art-callouts" viewBox="-1.1 -1.1 2.2 2.2" aria-hidden>
          {labels.map((l) => (
            <g key={l.key}>
              <line x1={l.tip.x} y1={l.tip.y} x2={l.at.x} y2={l.at.y} />
              <circle cx={l.at.x} cy={l.at.y} r={0.012} style={{ fill: "var(--hero-ink)", stroke: "none" }} />
            </g>
          ))}
        </svg>
        {labels.map((l) => {
          const style = vars({
            left: pct(l.at.x),
            top: pct(l.at.y),
            "--tx": l.tx,
            "--ty": l.ty,
          });
          return l.book ? (
            <Link key={l.key} href={`/book/${l.book.slug}`} className="arm-label" style={style}>
              {l.text}
            </Link>
          ) : (
            <span key={l.key} className="arm-label" data-free="" style={style}>
              {l.text}
            </span>
          );
        })}
      </div>
    </div>
  );
}

/** Bách khoa, on narrow screens: the arms' subjects as a list (the labels round the octopus would crowd). */
export function ArmList({ books, arms }: { books: Book[]; arms: NonNullable<ShelfPageCopy["arms"]> }) {
  return (
    <ol className="arm-list">
      {books.slice(0, ARM_ORDER.length - 1).map((b) => (
        <li key={b.id}>
          <Link href={`/book/${b.slug}`}>{arms.topics[b.id] ?? b.title}</Link>
        </li>
      ))}
      <li className="italic opacity-80">{arms.free}</li>
    </ol>
  );
}
