/*
 * The San Hô mark — the coral printed on the books' endpapers (traced from
 * the printed sheet), shared by the 3D endpapers and the page's own marks.
 * Four arms around an open centre; each arm is two long strokes that leave
 * the centre together and part, one forking at its tip and the other putting
 * out a twig, with a dot between them. A small bowed V fills each diagonal.
 * Bold strokes with round ends, in unit space (radius 1) along +x; the arm
 * repeats every quarter turn.
 */

/** A stroke: from (x0, y0), bowed towards (qx, qy), to (x1, y1) — a quadratic curve. */
export type MarkStroke = readonly [number, number, number, number, number, number];

export const MARK_ARM: readonly MarkStroke[] = [
  [0.075, 0, 0.42, 0.07, 1.03, 0.22], // upper stroke
  [0.6, 0.115, 0.8, 0.115, 0.95, 0.1], // its fork
  [0.075, 0, 0.42, -0.05, 0.96, -0.15], // lower stroke
  [0.33, -0.033, 0.47, -0.11, 0.63, -0.28], // its twig
  [0.13, 0.13, 0.24, 0.42, 0.45, 0.45], // diagonal V, outer
  [0.13, 0.13, 0.26, 0.17, 0.37, 0.27], // diagonal V, inner
];

/** The dot between an arm's two strokes, and its radius. */
export const MARK_DOT = { x: 0.48, y: 0.011, r: 0.017 } as const;

/** Stroke width (unit space). */
export const MARK_WIDTH = 0.068;
