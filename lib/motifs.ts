import { MARK_ARM, MARK_DOT, MARK_WIDTH } from "./coralMark";

/*
 * The reef's creatures: one per shelf (lib/sanho/shelves.ts), drawn like the
 * San Hô coral on the endpapers — bold strokes with round ends in unit space
 * (radius 1, y down), so they share its hand and its growing animation. Each
 * stroke knows when it starts growing (`at`, seconds), so a creature draws
 * itself in an order that says something about it: the pearl from its grain
 * of sand outwards, the nautilus chamber by chamber.
 */

export type MotifId = "coral" | "pearl" | "starfish" | "twofish" | "nautilus" | "octopus" | "seahorse";

export interface MotifShape {
  strokes: { d: string; at: number }[];
  dots: { x: number; y: number; r: number; at: number }[];
  /** Stroke width (unit space). */
  width: number;
  /** Named points on the drawing, for captions pointing at its parts (the nautilus's chambers, the octopus's arms). */
  anchors?: Record<string, { x: number; y: number }>;
}

type P = [number, number];

const f = (n: number) => (Math.abs(n) < 5e-4 ? "0" : n.toFixed(3).replace(/\.?0+$/, ""));
const line = (pts: P[]) => pts.map(([x, y], i) => `${i ? "L" : "M"}${f(x)} ${f(y)}`).join("");
const rad = (deg: number) => (deg * Math.PI) / 180;
const polar = (r: number, deg: number, c: P = [0, 0]): P => [c[0] + r * Math.cos(rad(deg)), c[1] + r * Math.sin(rad(deg))];
const xy = ([x, y]: P) => ({ x, y });
const cubic = (a: P, b: P, c: P, d: P, n = 24): P[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n;
    const u = 1 - t;
    return [u * u * u * a[0] + 3 * u * u * t * b[0] + 3 * u * t * t * c[0] + t * t * t * d[0], u * u * u * a[1] + 3 * u * u * t * b[1] + 3 * u * t * t * c[1] + t * t * t * d[1]];
  });
const quad = (a: P, b: P, c: P, n = 24): P[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n;
    const u = 1 - t;
    return [u * u * a[0] + 2 * u * t * b[0] + t * t * c[0], u * u * a[1] + 2 * u * t * b[1] + t * t * c[1]];
  });
/** A circle as a path (an arc from `from`° round `sweep`°). */
const arc = (c: P, r: number, from: number, sweep: number, n = 32): P[] => Array.from({ length: n + 1 }, (_, i) => polar(r, from + (sweep * i) / n, c));
/** The runs of `pts` outside a disc (a line passing behind something round). */
function outside(pts: P[], c: P, r: number): P[][] {
  const runs: P[][] = [];
  let run: P[] = [];
  for (const p of pts) {
    if (Math.hypot(p[0] - c[0], p[1] - c[1]) > r) run.push(p);
    else if (run.length) {
      runs.push(run);
      run = [];
    }
  }
  if (run.length) runs.push(run);
  return runs.filter((r) => r.length > 1);
}
const rot = ([x, y]: P, deg: number): P => {
  const c = Math.cos(rad(deg));
  const s = Math.sin(rad(deg));
  return [x * c - y * s, x * s + y * c];
};

/** The San Hô coral: the endpaper's mark (four arms of six strokes, a dot between each arm's two long strokes). */
function coral(): MotifShape {
  const GROW_AT = [0, 0.42, 0.06, 0.48, 0.24, 0.3];
  const strokes: MotifShape["strokes"] = [];
  const dots: MotifShape["dots"] = [];
  [0, 90, 180, 270].forEach((deg, k) => {
    MARK_ARM.forEach(([x0, y0, qx, qy, x1, y1], i) => {
      const [a, b, c] = [rot([x0, y0], deg), rot([qx, qy], deg), rot([x1, y1], deg)];
      strokes.push({ d: `M${f(a[0])} ${f(a[1])}Q${f(b[0])} ${f(b[1])} ${f(c[0])} ${f(c[1])}`, at: GROW_AT[i] + k * 0.07 });
    });
    const [x, y] = rot([MARK_DOT.x, MARK_DOT.y], deg);
    dots.push({ x, y, r: MARK_DOT.r, at: 0.95 + k * 0.07 });
  });
  return { strokes, dots, width: MARK_WIDTH };
}

/**
 * Văn học — the pearl in its shell: a scallop opened like a fan over its
 * lower valve, and in front the pearl with the light on it. It grows shell
 * first, then the pearl, then its shine (its layers of nacre are the
 * shelf's page's to show: a pearl drawn as rings reads as an eye).
 */
function pearl(): MotifShape {
  const hinge: P = [0, 0.14];
  const c: P = [0, 0.2];
  const R = 0.29;
  const strokes: MotifShape["strokes"] = [];
  // The fan's scalloped edge: one bump per gap between ribs, left to right.
  const ribs = [198, 216, 234, 252, 270, 288, 306, 324, 342];
  const edge: P[] = [];
  for (let i = 0; i < ribs.length - 1; i++) {
    for (let s = 0; s <= 8; s++) {
      const a = ribs[i] + ((ribs[i + 1] - ribs[i]) * s) / 8;
      edge.push(polar(0.86 + Math.sin((Math.PI * s) / 8) * 0.06, a, hinge));
    }
  }
  strokes.push({ d: line(edge), at: 0.15 });
  ribs.slice(1, -1).forEach((a, i) => strokes.push({ d: line([polar(0.46, a, hinge), polar(0.84, a, hinge)]), at: 0.25 + Math.abs(i - 3) * 0.06 }));
  // The lower valve (a bowl) and its lip, which runs behind the pearl.
  const l = polar(0.86, 198, hinge);
  const r = polar(0.86, 342, hinge);
  strokes.push({ d: line(cubic(l, [l[0] + 0.06, 0.8], [r[0] - 0.06, 0.8], r)), at: 0 });
  for (const run of outside(quad(l, [0, l[1] + 0.22], r, 40), c, R + 0.075)) strokes.push({ d: line(run), at: 0.1 });
  // The pearl, and the light on it: a crescent of shine up on its left, and a glint.
  strokes.push({ d: line(arc(c, R, -90, 359.9, 48)), at: 1.0 });
  strokes.push({ d: line(arc(c, 0.175, 192, 66, 16)), at: 1.45 });
  return { strokes, dots: [{ ...xy(polar(0.175, 285, c)), r: 0.03, at: 1.75 }], width: MARK_WIDTH };
}

/**
 * Thiếu nhi — a starfish as a child draws one: one line round five chubby
 * arms, a little uneven, then the dots on its arms.
 */
function starfish(): MotifShape {
  const c: P = [0, 0.05];
  const tips = [
    { a: -90, r: 0.98 },
    { a: -17, r: 0.95 },
    { a: 54, r: 0.97 },
    { a: 127, r: 0.93 },
    { a: 198, r: 0.96 },
  ];
  const valley = 0.33;
  const pts: P[] = [];
  const N = 220;
  for (let i = 0; i <= N; i++) {
    const a = -90 + (360 * i) / N;
    // The nearest arm, and how far round from it (0 at its tip, 1 at the valley).
    let best = tips[0];
    let off = 999;
    for (const t of tips) {
      const d = Math.abs(((a - t.a + 540) % 360) - 180);
      if (d < off) {
        off = d;
        best = t;
      }
    }
    const k = Math.min(1, off / 36);
    // Arms tapering to rounded tips, soft valleys.
    const g = Math.pow(Math.cos((k * Math.PI) / 2), 2.1);
    pts.push(polar(valley + (best.r - valley) * g, a, c));
  }
  const strokes = [{ d: line(pts), at: 0 }];
  const dots: MotifShape["dots"] = [{ x: c[0], y: c[1], r: 0.05, at: 1.1 }];
  tips.forEach((t, i) => {
    dots.push({ ...xy(polar(t.r * 0.4, t.a, c)), r: 0.04, at: 1.2 + i * 0.08 });
    dots.push({ ...xy(polar(t.r * 0.62, t.a, c)), r: 0.03, at: 1.28 + i * 0.08 });
  });
  return { strokes, dots, width: MARK_WIDTH };
}


/**
 * Song ngữ — two fish swimming one after the other round a circle, neither
 * leading: two languages side by side. Each fish: its body along the circle,
 * a forked tail, a gill, an eye.
 */
function twofish(): MotifShape {
  const strokes: MotifShape["strokes"] = [];
  const dots: MotifShape["dots"] = [];
  const R = 0.5;
  const L = 1.32; // the fish's length, so that each nose nearly meets the other's tail
  // One fish, nose along +x (unit length), then wrapped round the circle: x runs along it, y outwards.
  const body = [
    ...cubic([-0.3, -0.05], [-0.12, -0.24], [0.24, -0.25], [0.48, 0]),
    ...cubic([0.48, 0], [0.24, 0.25], [-0.12, 0.24], [-0.3, 0.05]).slice(1),
  ];
  const tail = [...[[-0.3, -0.05], [-0.52, -0.2]] as P[], ...quad([-0.52, -0.2], [-0.42, 0], [-0.52, 0.2], 12).slice(1), [-0.3, 0.05] as P];
  const gill = quad([0.17, -0.15], [0.08, 0], [0.17, 0.15], 12);
  [270, 90].forEach((mid, k) => {
    const wrap = (pts: P[]) => pts.map(([x, y]): P => polar(R - y * L * 0.82, mid + ((x * L) / R) * (180 / Math.PI)));
    const at = (s: number) => k * 0.25 + s;
    strokes.push({ d: line(wrap(body)), at: at(0) });
    strokes.push({ d: line(wrap(tail)), at: at(0.55) });
    strokes.push({ d: line(wrap(gill)), at: at(0.85) });
    const [ex, ey] = wrap([[0.3, -0.05]])[0];
    dots.push({ x: ex, y: ey, r: 0.042, at: at(1.1) });
  });
  return { strokes, dots, width: MARK_WIDTH };
}

/**
 * Phi hư cấu — the chambered nautilus in section: its shell winds out from
 * the centre, then the walls of its chambers appear one by one, the first
 * built first, and the thread that runs through them.
 */
function nautilus(): MotifShape {
  const b = Math.log(3) / (2 * Math.PI); // the shell widens three times each turn
  const t0 = -2.4 * Math.PI;
  const t1 = 1.25 * Math.PI;
  const turn = Math.PI * 0.15;
  const raw = (t: number): P => {
    const r = Math.exp(b * t);
    return [r * Math.cos(t + turn), r * Math.sin(t + turn)];
  };
  // Fit the shell (its outer whorl) into the circle, centred.
  const outer = Array.from({ length: 121 }, (_, i) => raw(t1 - 2 * Math.PI + (2 * Math.PI * i) / 120));
  const xs = outer.map((p) => p[0]);
  const ys = outer.map((p) => p[1]);
  const [cx, cy] = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
  const k = 1.86 / Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  const at = (t: number): P => {
    const [x, y] = raw(t);
    return [(x - cx) * k, (y - cy) * k];
  };
  const shell: P[] = [];
  for (let i = 0; i <= 200; i++) shell.push(at(t0 + ((t1 - t0) * i) / 200));
  const strokes: MotifShape["strokes"] = [{ d: line(shell), at: 0 }];
  // The aperture: the shell's lip, across to the whorl inside it.
  strokes.push({ d: line([at(t1), at(t1 - 2 * Math.PI)]), at: 1.0 });
  // Septa: walls from the outer whorl to the one inside, bowed back; the living chamber at the mouth left open.
  const dots: MotifShape["dots"] = [];
  const anchors: NonNullable<MotifShape["anchors"]> = {};
  const first = t1 - 2 * Math.PI * 1.45;
  const last = t1 - (95 * Math.PI) / 180;
  const n = 11;
  for (let j = 0; j < n; j++) {
    const t = first + ((last - first) * j) / (n - 1);
    const o = at(t);
    const i = at(t - 2 * Math.PI);
    const back = at(t - 0.5);
    const m: P = [(o[0] + i[0]) / 2, (o[1] + i[1]) / 2];
    const q: P = [m[0] + (back[0] - o[0]) * 0.45, m[1] + (back[1] - o[1]) * 0.45];
    strokes.push({ d: line(quad(o, q, i, 16)), at: 1.15 + j * 0.09 });
    // The siphuncle: the thread through every wall.
    const s = quad(o, q, i, 16)[10];
    dots.push({ x: s[0], y: s[1], r: 0.024, at: 1.3 + j * 0.09 });
    if (j === n - 2) anchors.septum = xy(m);
    if (j === n - 5) anchors.siphuncle = xy(s);
  }
  // The living chamber, between the last wall and the mouth; the first chamber, where the spiral begins.
  const mid = (a: P, b: P): P => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  anchors.chamber = xy(mid(at(t1 - 0.75), at(t1 - 0.75 - 2 * Math.PI)));
  anchors.first = xy([-cx * k, -cy * k]);
  return { strokes, dots, width: MARK_WIDTH, anchors };
}

/**
 * Bách khoa — an octopus, every arm reaching somewhere else: a dome of a
 * head, two eyes, eight arms that curl tighter towards their tips.
 */
function octopus(): MotifShape {
  const strokes: MotifShape["strokes"] = [];
  const anchors: NonNullable<MotifShape["anchors"]> = {};
  // The head: a dome open at the bottom.
  strokes.push({ d: "M-0.36 0.08C-0.46 -0.36 -0.3 -0.86 0 -0.88C0.3 -0.86 0.46 -0.36 0.36 0.08", at: 0 });
  // Arms: start along the head's foot, set off at a heading, curl one way or the other, tighter and tighter.
  const arms: { x: number; heading: number; len: number; curl: number }[] = [
    { x: -0.34, heading: 168, len: 0.78, curl: 1 },
    { x: -0.26, heading: 140, len: 0.82, curl: -1 },
    { x: -0.15, heading: 116, len: 0.84, curl: 1 },
    { x: -0.05, heading: 96, len: 0.8, curl: -1 },
    { x: 0.05, heading: 84, len: 0.8, curl: 1 },
    { x: 0.15, heading: 64, len: 0.84, curl: -1 },
    { x: 0.26, heading: 40, len: 0.82, curl: 1 },
    { x: 0.34, heading: 12, len: 0.78, curl: -1 },
  ];
  arms.forEach((arm, i) => {
    const pts: P[] = [[arm.x, 0.1]];
    let [x, y] = pts[0];
    let h = rad(arm.heading);
    const n = 48;
    const ds = arm.len / n;
    for (let s = 1; s <= n; s++) {
      const u = s / n;
      // Gentle at first, curling hard at the tip.
      h += arm.curl * (0.25 + 9 * Math.pow(u, 3)) * ds * 2.2;
      x += Math.cos(h) * ds;
      y += Math.sin(h) * ds;
      pts.push([x, y]);
    }
    strokes.push({ d: line(pts), at: 0.35 + Math.abs(i - 3.5) * 0.08 });
    anchors[`arm${i}`] = xy(pts[pts.length - 1]);
  });
  const dots: MotifShape["dots"] = [
    { x: -0.15, y: -0.22, r: 0.06, at: 1.2 },
    { x: 0.15, y: -0.22, r: 0.06, at: 1.25 },
  ];
  return { strokes, dots, width: MARK_WIDTH, anchors };
}

/**
 * Giới — the seahorse, whose father carries the young: head and snout, the
 * crown, the curve of the back and the brood pouch in front, the rings of
 * its body, a fin, and the tail curling under.
 */
function seahorse(): MotifShape {
  const tail: P[] = [];
  // The tail: down from the body, then a spiral curling forward, tighter and tighter.
  tail.push(...cubic([-0.07, 0.5], [-0.02, 0.62], [-0.1, 0.76], [-0.02, 0.88], 16));
  const sc: P = [0.13, 0.78];
  for (let i = 1; i <= 40; i++) {
    const u = i / 40;
    const a = 160 - 400 * u;
    tail.push(polar(0.17 * (1 - 0.62 * u), a, sc));
  }
  const strokes: MotifShape["strokes"] = [
    // Back: crown, back of the head, the neck, the back, into the tail.
    { d: "M-0.04 -0.86C-0.2 -0.84 -0.3 -0.7 -0.26 -0.56C-0.22 -0.44 -0.14 -0.4 -0.18 -0.28C-0.3 -0.04 -0.3 0.22 -0.14 0.4C-0.1 0.44 -0.08 0.47 -0.07 0.5", at: 0 },
    // Forehead and the snout's top, the snout's end, its underside, the throat, chest and brood pouch.
    { d: "M-0.04 -0.86C0.1 -0.88 0.2 -0.8 0.22 -0.7C0.3 -0.64 0.4 -0.58 0.5 -0.52", at: 0.08 },
    { d: "M0.5 -0.52L0.47 -0.44C0.38 -0.48 0.28 -0.52 0.2 -0.54C0.12 -0.52 0.08 -0.44 0.1 -0.36C0.14 -0.24 0.32 -0.14 0.36 0.06C0.4 0.24 0.3 0.4 0.1 0.48C0.02 0.52 -0.04 0.5 -0.07 0.5", at: 0.16 },
    { d: line(tail), at: 0.55 },
    // Crown.
    { d: "M-0.12 -0.83L-0.1 -0.95L-0.03 -0.87L0.02 -0.98L0.06 -0.86", at: 0.75 },
    // Plates down the belly (the brood pouch), short of the back.
    { d: "M0.05 -0.1Q0.17 -0.12 0.29 -0.06", at: 0.9 },
    { d: "M0.06 0.08Q0.2 0.06 0.34 0.1", at: 0.98 },
    { d: "M0.04 0.26Q0.16 0.26 0.29 0.3", at: 1.06 },
    // The dorsal fin: a fan on the back.
    { d: "M-0.28 -0.06C-0.48 -0.04 -0.52 0.2 -0.27 0.26", at: 1.15 },
    { d: "M-0.29 0.02L-0.43 0.04M-0.29 0.12L-0.44 0.14", at: 1.25 },
  ];
  return { strokes, dots: [{ x: 0.06, y: -0.68, r: 0.045, at: 1.3 }], width: MARK_WIDTH };
}

/**
 * Numbers rounded so the server's markup and the browser's agree to the last
 * digit (sine, cosine and logarithms aren't bit-identical across JavaScript
 * engines, and the dots' positions are written out as numbers).
 */
const r4 = (n: number) => Math.round(n * 1e4) / 1e4;
const tidy = (shape: MotifShape): MotifShape => ({
  ...shape,
  dots: shape.dots.map((d) => ({ x: r4(d.x), y: r4(d.y), r: r4(d.r), at: r4(d.at) })),
  strokes: shape.strokes.map((st) => ({ d: st.d, at: r4(st.at) })),
  ...(shape.anchors ? { anchors: Object.fromEntries(Object.entries(shape.anchors).map(([k, p]) => [k, { x: r4(p.x), y: r4(p.y) }])) } : {}),
});

export const MOTIFS: Record<MotifId, MotifShape> = {
  coral: tidy(coral()),
  pearl: tidy(pearl()),
  starfish: tidy(starfish()),
  twofish: tidy(twofish()),
  nautilus: tidy(nautilus()),
  octopus: tidy(octopus()),
  seahorse: tidy(seahorse()),
};

export const MOTIF_IDS = Object.keys(MOTIFS) as MotifId[];
