import * as THREE from "three";
import { drawLeafEdges } from "./canvasTextures";
import type { CanvasUploads } from "./canvasUpload";
import { freePicture, loadImage, sized } from "./imageTools";
import { paintPage, PAPER, type ReaderFace } from "./readerPages";

/*
 * Reading a book in 3D (Stripe Press's look-inside), laid open the way a
 * hardcover lies on a desk: both boards flat, the spine's width between them
 * and the text block parted in two stacks — the leaves read so far on the
 * left, every leaf still to come on the right (so the end of the sample still
 * sits on the rest of the book). Each stack's top page curves down into the
 * fold, paper all the way into the gutter; the thicker the stack, the steeper
 * its curve and the further its leaves fan back from the fore-edge, showing
 * their edges. Round the stacks the boards show their turn-ins.
 *
 * A turning leaf is a sheet of paper, bent without ever stretching: it folds
 * along straight lines across it (rulings), each strip between two of them
 * flat — a developable surface, as paper is. Taken by the middle of its edge,
 * the rulings run parallel to the fold and it rolls over like a cylinder;
 * taken by a corner, they fan out from beyond that corner, so the corner held
 * curls most and the far one lags, lying back on the page longer. The edge
 * goes ahead of the fold on the way up (the fold holds back) and drops behind
 * it coming down: the fold lands first and the edge after, slapping down, and
 * the paper springs a moment. Let go, a leaf falls the rest of the way (or
 * back), the air holding it back. Under the pointer — or a finger — a page's
 * edge lifts where it is, at a corner or the middle, more when pressed, and a
 * turn takes it on from there. Page images load, and are painted onto paper,
 * as they come near.
 */

/** The book being read, as the reader needs it (centimetres, the book's own frame). */
export interface ReaderBookGeom {
  group: THREE.Group;
  /** The front board's hinge (the left stack rides on the opened board). */
  hinge: THREE.Group;
  /** The closed page block (the two stacks stand in for it while the book is open). */
  block: THREE.Object3D;
  W: number;
  H: number;
  T: number;
  board: number;
  squares: number;
  hollow: number;
  /** How far apart the open boards lie: the spine's width, laid flat under the fold. */
  gap: number;
  /** Leaves in the printed book (half its pages). */
  leaves: number;
  /** The free endpaper's printed face, and the endpaper's colour (its back). */
  flyleaf: THREE.Texture | null;
  endpaper: string;
  /** The case's cloth: the inside of the spine, seen between the boards at head and tail. */
  cloth: string;
  /** The page edges as the closed block shows them: along the fore-edge, and at head and tail. */
  edgeFore: THREE.MeshStandardMaterial;
  edgeEnds: THREE.MeshStandardMaterial;
}

export type ReaderEvent =
  /** A page taken up to turn, by a corner (`corner` 1) or the middle of its edge (0). */
  | { type: "lift"; dir: 1 | -1; corner: number }
  /** Each frame a page turns: how fast it moves (0..1). */
  | { type: "paper"; speed: number }
  /** A page come down on a stack (`speed` 0..1: how hard). */
  | { type: "land"; speed: number }
  | { type: "spread"; spread: number };

/** Where on its page a point is: out from the fold (0) to the edge (1), and up from the foot (0) to the head (1). */
export interface PagePlace {
  u: number;
  v: number;
}

/** Any page: the free endpaper, its back, or one of the sample's pages. */
type Face = ReaderFace | { kind: "flyleaf" } | { kind: "endpaper" };

// Points along a page, fold to fore-edge: closer together at the fold, where it curves down into the gutter, and at
// the edge, where a corner curls.
const N = 56;
const SEG_Y = 12; // rows down a stack's top page
const SEG_LEAF = 24; // rows down the turning leaf (a corner's curl runs across them)
const TURN_S = 0.8; // s: a page turned by a click or a key
// A page turned by a click or a key: how fast its edge starts off, and how fast it still is as it comes down (of its
// average speed) — it drops onto the others and slaps, rather than gliding to a stop.
const START_V = 0.5;
const LAND_V = 0.9;
// Let go, a leaf falls the rest of the way (or back): pulled (turns/s²), held back by the air (/s).
const FALL_G = 11;
const FALL_AIR = 2.6;
// How long the fold holds back while the edge goes ahead (and comes down ahead of it): the steepness of its curve.
const HOLD = 3.2;
// Taken by a corner, the leaf's rulings fan out from a point this far beyond that corner's edge (of the page's height)
// — further when its curl is all at the tip, so they cross that corner aslant, as a turned-up corner folds.
const APEX = 0.3;
const APEX_TIP = 0.2;
// rad: a corner lifted under the pointer, curled over at its tip (the middle of the edge lifts about a third of that).
const PEEK = 2;
// The room's light is soft, so the bend is shaded in as well: a page in a turning leaf's shadow darkens by up to this
// much where the leaf hangs close over it (falling off over SHADOW_CM), and the leaf by up to LEAF_SHADE as it turns
// from lying flat.
const SHADOW = 0.4;
const SHADOW_CM = 1.6;
const LEAF_SHADE = 0.16;
const LIFT = 0.012; // cm a turning leaf keeps above the page under it
const DIP = 0.16; // cm the fold sinks below the boards, into the spine
const REST = 0.01; // cm between a board and its stack (as in the closed block)
const FOLD_OVERLAP = 0.03; // cm each page reaches past the fold
// Open, a stack is drawn this much of its height: a thick book's pages, much nearer the camera than its boards,
// would otherwise loom past the boards' edges and hide the case's outline.
const STACK_OPEN = 0.7;
const FLEX_LAG = 0.02; // s: how far the outer part bends back per rad/s of turn
const FLEX_HZ = 1.9; // how quickly the paper springs back
const FLEX_DAMP = 0.3;
const TAU = Math.PI * 2;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const smoothstep = (a: number, b: number, x: number) => {
  const k = clamp((x - a) / (b - a), 0, 1);
  return k * k * (3 - 2 * k);
};
/** How far over the fold is while the edge is `p` over: behind it on the way up, ahead of it coming down. */
const foldAt = (p: number) => {
  const a = p ** HOLD;
  return a / (a + (1 - p) ** HOLD);
};
/** The corner taken (1 the foot, −1 the head; 0 the middle of the edge), from how far up the page (0 = foot). */
const tiltAt = (v: number) => Math.sign(0.5 - v) * smoothstep(0.08, 0.44, Math.abs(v - 0.5));
/** How far the edge goes ahead of the fold, from how far out the page was taken (1 = by its edge). */
const leadAt = (u: number) => 0.25 + 0.75 * smoothstep(0.2, 0.9, u);

interface Turn {
  dir: 1 | -1;
  /** Where its edge is: 0 = lying on the right, 1 = on the left. */
  p: number;
  /** `p` last frame (how fast it turns). */
  last: number;
  /** Let go: how fast it falls (p/s). */
  vel: number;
  /** Where it is heading (1 or 0); null while held. */
  goal: number | null;
  /** Turns by a click or a key run on a clock (0..1). */
  clock: number | null;
  /** The spread it was turned from. */
  from: number;
  /** Where it was taken: 1 the foot corner, −1 the head corner, 0 the middle of the edge (between, between). */
  tilt: number;
  /** How far its edge goes ahead of the fold (1: taken by the edge). */
  lead: number;
  /** How close to the edge its curl starts out (0: spread across the page … 1: curled at the tip; it eases as it rises). */
  tight: number;
  /** Held: how far from the fold the hand has it (cm) — the hand carries it round that. */
  reach: number;
  /** The paper's give: how far its outer part bends back from the turn (rad), and how fast that changes. */
  flex: number;
  flexVel: number;
  /** Seconds since it came down (the paper settles a moment); null while it moves. */
  settle: number | null;
  /** Only lifted, under the pointer (not turning): how far (0..1, past 1 when pressed), and how fast that changes. */
  peek: boolean;
  lifted: number;
  liftVel: number;
}

/** One side of the open book: its stack's top page, and the stack's edges. */
interface Side {
  which: "left" | "right";
  page: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  fore: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  ends: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  /** The top page's profile in its board's frame: along the board from the joint (h), up off it (z). */
  h: Float32Array;
  z: Float32Array;
  /** What the shape was last built for. */
  key: string;
  /** Whether its top page is shaded (a leaf over it). */
  shaded: boolean;
}

/** A colour for each of a geometry's points: white (unshaded). */
const unlit = (geo: THREE.BufferGeometry) => new THREE.BufferAttribute(new Float32Array(geo.getAttribute("position").count * 3).fill(1), 3);

export class PageReader {
  private faces: Face[] = [];
  /** The spread showing: 0 = just opened (endpaper | free endpaper), then 1, 2, … */
  spread = 0;
  /** Page textures' width in px (the device's tier sets it). */
  pageWidth = 1024;
  /** The scene's way of making a canvas a texture, once it has a renderer (see canvasUpload.ts). */
  uploads: CanvasUploads | null = null;
  private turn: Turn | null = null;
  private queue: Array<1 | -1> = [];
  /** The pointer over a page that turns: where on it, and whether pressed (its edge lifts there). */
  private hold: { side: "left" | "right"; u: number; v: number; pressed: boolean } | null = null;
  private geom: ReaderBookGeom | null = null;
  private textures = new Map<number, THREE.Texture>();
  private loading = new Set<number>();
  private paper: THREE.Texture;
  private aspect = 0.7;
  private abort = new AbortController();
  private onEvent: (e: ReaderEvent) => void;
  private requestDraw: () => void;
  private version = 0;

  /* The book's measures, set on attach. */
  private pw = 1;
  private ph = 1;
  /** A page's length from the fold, where along it each point lies, and its texture's u there. */
  private len = 1;
  private s = new Float32Array(N + 1);
  private u = new Float32Array(N + 1);
  private uFor = -1;
  private blockT = 0.5;
  private leaves = 100;
  private leafT = 0.005;
  /** The back board's inner face (the right stack lies on it). */
  private zBoard = 0;
  /** How far the book has opened (eased), this frame. */
  private m = 0;
  private profiles = new Map<string, { h: Float32Array; z: Float32Array }>();

  private right: Side;
  private left: Side;
  private leafFront: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  private leafBack: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  /** The inside of the spine, between the open boards. */
  private lining: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  private placeholder: THREE.MeshStandardMaterial;
  private edgeMats: THREE.MeshStandardMaterial[] = [];
  /** The fanned leaves' edges along a stack's fore-edge. */
  private leafEdges: THREE.Texture;
  // Scratch: the turning leaf's two resting shapes (board frames, then the book's) and their angles.
  private rh = new Float32Array(N + 1);
  private rz = new Float32Array(N + 1);
  private lh = new Float32Array(N + 1);
  private lz = new Float32Array(N + 1);
  private ax = new Float32Array(N + 1);
  private az = new Float32Array(N + 1);
  private bx = new Float32Array(N + 1);
  private bz = new Float32Array(N + 1);
  private aR = new Float32Array(N);
  private aL = new Float32Array(N);
  // Scratch: the turning leaf's strips (between one ruling and the next), each a rotation (3×3, by columns) and a
  // translation from the flat sheet to the book's frame.
  private stripR = new Float64Array(N * 9);
  private stripT = new Float64Array(N * 3);
  /** Scratch: the turning leaf's segments' angles along the row it was taken by. */
  private psi = new Float64Array(N);
  /** Scratch: its rulings — where each crosses the row it was taken by, and how far it leans a centimetre from there. */
  private rulingS = new Float64Array(N);
  private rulingLean = new Float64Array(N);

  constructor(onEvent: (e: ReaderEvent) => void, requestDraw: () => void) {
    this.onEvent = onEvent;
    this.requestDraw = requestDraw;
    const c = document.createElement("canvas");
    c.width = c.height = 4;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, 4, 4);
    this.paper = this.makeTexture(c);
    this.placeholder = new THREE.MeshStandardMaterial({ color: PAPER, roughness: 0.95, side: THREE.DoubleSide });
    this.leafEdges = this.makeTexture(drawLeafEdges());
    this.right = this.makeSide("right");
    this.left = this.makeSide("left");
    const leafGeo = new THREE.PlaneGeometry(1, 1, N, SEG_LEAF);
    leafGeo.setAttribute("color", unlit(leafGeo));
    // The leaf's back shares its shape (and shade), with the page's image the other way round.
    const backGeo = new THREE.BufferGeometry();
    backGeo.setIndex(leafGeo.index);
    backGeo.setAttribute("position", leafGeo.getAttribute("position"));
    backGeo.setAttribute("normal", leafGeo.getAttribute("normal"));
    backGeo.setAttribute("color", leafGeo.getAttribute("color"));
    backGeo.setAttribute("uv", leafGeo.getAttribute("uv").clone());
    this.leafFront = new THREE.Mesh(leafGeo, this.pageMaterial(THREE.FrontSide, true));
    this.leafBack = new THREE.Mesh(backGeo, this.pageMaterial(THREE.BackSide, true));
    for (const m of [this.leafFront, this.leafBack]) {
      m.castShadow = true;
      m.receiveShadow = true;
      m.frustumCulled = false;
    }
    this.lining = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({ color: 0x5f584e, roughness: 0.85, metalness: 0 }));
    this.lining.receiveShadow = true;
    this.setVisible(false);
  }

  private pageMaterial(side: THREE.Side, leaf: boolean) {
    // Drawn a touch nearer than they are: a page wins over the board it lies a hair above, and a turning leaf over
    // the page it lies on.
    // Shaded by vertex: a turning leaf as it bends, a page in the leaf's shadow.
    return new THREE.MeshStandardMaterial({
      map: this.paper,
      roughness: 0.93,
      metalness: 0,
      side,
      vertexColors: true,
      polygonOffset: true,
      polygonOffsetFactor: leaf ? -2 : -1,
      polygonOffsetUnits: leaf ? -6 : -2,
    });
  }

  private makeSide(which: "left" | "right"): Side {
    const pageGeo = new THREE.PlaneGeometry(1, 1, N, SEG_Y);
    pageGeo.setAttribute("color", unlit(pageGeo));
    const page = new THREE.Mesh(pageGeo, this.pageMaterial(THREE.FrontSide, false));
    const fore = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 1, 1), this.placeholder);
    // Head and tail: two strips, each the stack's profile down to its board (and the fanned fore-edge's end).
    const cols = N + 2;
    const ends = new THREE.BufferGeometry();
    ends.setAttribute("position", new THREE.BufferAttribute(new Float32Array(2 * cols * 2 * 3), 3));
    ends.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(2 * cols * 2 * 2), 2));
    const index: number[] = [];
    for (let k = 0; k < 2; k++) {
      for (let c = 0; c < cols - 1; c++) {
        const a = (k * cols + c) * 2;
        index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    ends.setIndex(index);
    const side: Side = { which, page, fore, ends: new THREE.Mesh(ends, this.placeholder), h: new Float32Array(N + 1), z: new Float32Array(N + 1), key: "", shaded: false };
    for (const m of [side.page, side.fore, side.ends]) {
      // Casting too, so a page lying just over its board is tested against itself, not the board (no acne).
      m.castShadow = true;
      m.receiveShadow = true;
      m.frustumCulled = false;
    }
    return side;
  }

  get active() {
    return this.geom !== null;
  }

  /** The last spread (its right page is the "end of the sample" page, on the rest of the book). */
  get maxSpread() {
    return Math.max(1, Math.ceil((this.faces.length - 1) / 2));
  }

  /** A leaf on its way over (not just settling, nor only lifted under the pointer). */
  get turning() {
    return this.turn !== null && !this.turn.peek && this.turn.settle === null;
  }

  /** A change worth drawing (a texture arrived). */
  get changes() {
    return this.version;
  }

  /** Open book `geom` at `spread` with these sample pages (after its free endpaper). */
  attach(geom: ReaderBookGeom, faces: ReaderFace[], spread: number) {
    this.detach();
    this.abort = new AbortController();
    this.geom = geom;
    this.faces = [{ kind: "flyleaf" }, { kind: "endpaper" }, ...faces];
    this.pw = geom.W - geom.squares - geom.hollow;
    this.ph = geom.H - 2 * geom.squares;
    this.aspect = this.pw / this.ph;
    // A page reaches from the fold (in the middle of the spine, a little past it) to the fore-edge.
    this.len = geom.W - geom.squares + geom.gap / 2 + FOLD_OVERLAP;
    for (let i = 0; i <= N; i++) {
      const x = i / N;
      this.s[i] = this.len * (x - (0.7 * Math.sin(TAU * x)) / TAU);
    }
    this.uFor = -1;
    this.blockT = Math.max(0.05, geom.T - 2 * geom.board - 0.02);
    this.leaves = Math.max(geom.leaves, this.maxSpread + 3);
    this.leafT = this.blockT / this.leaves;
    this.zBoard = -geom.T / 2 + geom.board;
    this.profiles.clear();
    this.right.key = this.left.key = "";
    this.spread = clamp(spread, 0, this.maxSpread);
    this.turn = null;
    this.queue = [];
    this.hold = null;
    // The book's own page edges (sprayed ones keep their colour), seen from either side; along the fore-edge, fanned.
    const fore = geom.edgeFore.clone();
    const ends = geom.edgeEnds.clone();
    fore.side = ends.side = THREE.DoubleSide;
    fore.map = this.leafEdges;
    this.edgeMats = [fore, ends];
    for (const side of [this.right, this.left]) {
      side.fore.material = fore;
      side.ends.material = ends;
    }
    this.lining.material.color.set(geom.cloth).multiplyScalar(0.6);
    geom.group.add(this.right.page, this.right.fore, this.right.ends, this.leafFront, this.leafBack, this.lining);
    geom.hinge.add(this.left.page, this.left.fore, this.left.ends);
    this.prefetch();
    this.version++;
  }

  /** Put the pages away (the book has shut). */
  detach() {
    this.abort.abort();
    if (this.geom) this.geom.block.visible = true;
    for (const o of this.meshes()) o.removeFromParent();
    this.setVisible(false);
    for (const t of this.textures.values()) t.dispose();
    this.textures.clear();
    this.loading.clear();
    for (const m of this.edgeMats) m.dispose();
    this.edgeMats = [];
    for (const side of [this.right, this.left]) side.fore.material = side.ends.material = this.placeholder;
    this.geom = null;
    this.turn = null;
    this.queue = [];
    this.hold = null;
  }

  dispose() {
    this.detach();
    this.paper.dispose();
    this.leafEdges.dispose();
    this.placeholder.dispose();
    for (const m of this.meshes()) {
      m.geometry.dispose();
      if (m.material !== this.placeholder) (m.material as THREE.Material).dispose();
    }
  }

  private meshes(): THREE.Mesh[] {
    const sides = [this.right, this.left].flatMap((s) => [s.page, s.fore, s.ends]);
    return [...sides, this.leafFront, this.leafBack, this.lining];
  }

  /** Show or hide everything (hidden while the book is shut). */
  setVisible(on: boolean) {
    if (on) return;
    for (const m of this.meshes()) m.visible = false;
  }

  /* ----------------------------- turning ----------------------------- */

  /**
   * Turn a page forward (1) or back (−1), taken at `at` on it (a click) or —
   * a key, a button — low on its edge, as a hand turns pages (never quite the
   * same place twice). Turns asked for while one is moving queue up (three at
   * most).
   */
  turnPage(dir: 1 | -1, at?: PagePlace) {
    if (!this.geom) return false;
    if (this.turning) {
      if (this.queue.length < 3) this.queue.push(dir);
      return true;
    }
    return this.startTurn(dir, null, at);
  }

  private startTurn(dir: 1 | -1, held: number | null, at?: PagePlace) {
    const was = this.turn;
    if (was && !was.peek) {
      if (was.settle === null) return false;
      this.finish();
    }
    const next = this.spread + dir;
    if (next < 0 || next > this.maxSpread) return false;
    // Lifted already under the pointer, it goes on from there: by that corner, curled as far (the curl easing off).
    const lifted = was?.peek && was.dir === dir ? was : null;
    const u = at?.u ?? 0.96;
    const tilt = lifted ? lifted.tilt : tiltAt(at?.v ?? 0.1 + Math.random() * 0.22);
    const p = held ?? (dir > 0 ? 0 : 1);
    this.turn = {
      dir,
      p,
      last: p,
      vel: 0,
      goal: held === null ? (dir > 0 ? 1 : 0) : null,
      clock: held === null ? 0 : null,
      from: this.spread,
      tilt,
      lead: leadAt(u),
      // Taken by a corner, its curl starts at the tip; by the middle of the edge, further in.
      tight: lifted ? 1 : 0.3 + 0.6 * Math.abs(tilt),
      reach: Math.max(0.3, u) * this.len,
      flex: 0,
      flexVel: 0,
      settle: null,
      peek: false,
      lifted: lifted?.lifted ?? 0,
      liftVel: lifted?.liftVel ?? 0,
    };
    this.hold = null;
    this.onEvent({ type: "lift", dir, corner: Math.abs(tilt) });
    this.prefetch();
    return true;
  }

  private finish() {
    this.turn = null;
    this.prefetch();
  }

  /** A lifted page's curl (rad): a corner up to PEEK, the middle of the edge about a third of that. */
  private liftCurl(t: Turn) {
    return t.dir * t.lifted * PEEK * (0.35 + 0.65 * Math.abs(t.tilt));
  }

  /** `lifted` towards `goal`, critically damped, as quick as `w` (/s). */
  private liftTo(t: Turn, goal: number, w: number, dt: number) {
    const x = w * dt;
    const exp = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
    const change = t.lifted - goal;
    const temp = (t.liftVel + w * change) * dt;
    t.liftVel = (t.liftVel - w * temp) * exp;
    t.lifted = goal + (change + temp) * exp;
  }

  /**
   * The pointer over a page that turns (`side`, at `at` on it), or off it
   * (null): that page's edge lifts there — the corner, or the middle — the
   * nearer the edge the more; `pressed`, further.
   */
  hover(side: "left" | "right" | null, at?: PagePlace, pressed = false) {
    this.hold = side && at ? { side, u: at.u, v: at.v, pressed } : null;
  }

  /** Take hold of the page on `side`, at `at` on it. Returns whether a page is there to turn. */
  grab(side: "left" | "right", at: PagePlace) {
    if (!this.geom || this.turning) return false;
    return this.startTurn(side === "right" ? 1 : -1, side === "right" ? 0 : 1, at);
  }

  /** Move the held page: `p` 0 = flat on the right … 1 = flat on the left. */
  drag(p: number) {
    const t = this.turn;
    if (!t || t.peek || t.goal !== null) return;
    t.p = clamp(p, 0, 1);
  }

  /** Let go (`v`: how fast it was moving, in page-turns per second, + = towards the left). */
  release(v: number) {
    const t = this.turn;
    if (!t || t.peek || t.goal !== null) return;
    // Flicked, it goes the way it was flicked; otherwise over half way it goes on, short of that it falls back.
    const over = t.dir > 0 ? v > 1.4 || (v > -1.4 && t.p > 0.42) : v < -1.4 || (v < 1.4 && t.p < 0.58);
    t.goal = over ? (t.dir > 0 ? 1 : 0) : t.dir > 0 ? 0 : 1;
    t.vel = v;
  }

  /**
   * The page under the pointer: its edge lifts as the pointer comes near it,
   * at the corner or the middle where the pointer is (following it along the
   * edge), further while pressed, and lies back down as it goes.
   */
  private updatePeek(dt: number, reduced: boolean): boolean {
    let t = this.turn;
    if (t && !t.peek) return false;
    const h = this.hold;
    const dir = h?.side === "left" ? -1 : 1;
    const here = !!h && !reduced && !this.queue.length && this.spread + dir >= 0 && this.spread + dir <= this.maxSpread && (!t || t.dir === dir);
    const goal = !here ? 0 : h.pressed ? 0.55 + 0.75 * smoothstep(0.3, 0.95, h.u) : smoothstep(0.62, 0.98, h.u);
    if (!t) {
      if (goal <= 0) return false;
      const p = dir > 0 ? 0 : 1;
      t = this.turn = {
        dir,
        p,
        last: p,
        vel: 0,
        goal: p,
        clock: null,
        from: this.spread,
        tilt: tiltAt(h!.v),
        lead: leadAt(h!.u),
        tight: 1,
        reach: this.len,
        flex: 0,
        flexVel: 0,
        settle: null,
        peek: true,
        lifted: 0,
        liftVel: 0,
      };
      this.prefetch();
    }
    if (here) {
      t.tilt += (tiltAt(h.v) - t.tilt) * (1 - Math.exp(-12 * dt));
      t.lead = leadAt(h.u);
    }
    this.liftTo(t, goal, 16, dt);
    if (goal <= 0 && t.lifted < 0.004) this.finish();
    return true;
  }

  /** Advance the turning (or lifted) leaf; returns whether anything moved. */
  update(dt: number, reduced: boolean): boolean {
    const lifting = this.updatePeek(dt, reduced);
    const t = this.turn;
    if (!t || t.peek) {
      if (!t && this.queue.length) this.turnPage(this.queue.shift()!);
      return lifting;
    }
    if (t.settle !== null) {
      // Down: the paper springs a moment before it lies still (a turn asked for cuts that short).
      if (this.queue.length || reduced) {
        this.finish();
        if (this.queue.length) this.turnPage(this.queue.shift()!);
        return true;
      }
      t.settle += dt;
      this.spring(t, 0, dt);
      if ((Math.abs(t.flex) < 0.004 && Math.abs(t.flexVel) < 0.08) || t.settle > 0.9) this.finish();
      return true;
    }
    // A lift it was taken with (under the pointer) eases off as it goes.
    if (reduced) t.lifted = t.liftVel = 0;
    else if (t.lifted !== 0) this.liftTo(t, 0, 9, dt);
    if (t.clock !== null) {
      // Taken up and swung over by the hand, then dropping: it comes down still moving.
      const next = t.clock + (reduced ? 1 : dt / TURN_S);
      t.clock = next > 0.99999 ? 1 : next;
      const c = t.clock;
      const e = c >= 1 ? 1 : (START_V + LAND_V - 2) * c * c * c + (3 - 2 * START_V - LAND_V) * c * c + START_V * c;
      t.p = t.dir > 0 ? e : 1 - e;
    } else if (t.goal !== null) {
      // Let go: it falls the rest of the way (or back), the air holding it back.
      if (reduced) t.p = t.goal;
      else {
        const to = t.goal > t.p ? 1 : -1;
        t.vel += (FALL_G * to - FALL_AIR * t.vel) * dt;
        t.p += t.vel * dt;
        if ((t.goal - t.p) * to <= 0) t.p = t.goal;
      }
    }
    const speed = dt > 0 ? (t.p - t.last) / dt : 0;
    // The paper lags behind as it swings, the more the faster, and springs back when it stops.
    if (!reduced && dt > 0) this.spring(t, -FLEX_LAG * Math.PI * speed, dt);
    t.last = t.p;
    const down = t.goal !== null && t.p === t.goal && (t.clock === null || t.clock >= 1);
    this.onEvent({ type: "paper", speed: down ? 0 : clamp(Math.abs(speed) / 3.2, 0, 1) });
    if (down) {
      // The edge comes down still moving: it slaps, and springs up off the stack a little.
      const hit = Math.min(4, Math.abs(speed));
      t.flexVel += (t.goal === 1 ? -1 : 1) * 0.6 * hit;
      this.onEvent({ type: "land", speed: clamp(0.3 + hit / 4.5, 0, 1) });
      const landed = (t.dir > 0 && t.goal === 1) || (t.dir < 0 && t.goal === 0);
      if (landed) {
        this.spread = t.from + t.dir;
        this.onEvent({ type: "spread", spread: this.spread });
      }
      t.settle = 0;
      if (reduced) this.finish();
    }
    return true;
  }

  /** The paper's own spring: its bend follows `target` (rad), overshooting a little. */
  private spring(t: Turn, target: number, dt: number) {
    const w = TAU * FLEX_HZ;
    const steps = Math.max(1, Math.ceil(dt / 0.008));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      t.flexVel += (w * w * (target - t.flex) - 2 * FLEX_DAMP * w * t.flexVel) * h;
      t.flex += t.flexVel * h;
    }
  }

  /* ------------------------------ pages ------------------------------ */

  /** Index of the face on the left / right of the still spread (null for none: the bare board). */
  private leftFace(): number | null {
    const t = this.turn;
    // Turning forward, the left shows the spread turned from until the leaf lands on it; back, the spread underneath.
    const s = t ? (t.dir > 0 ? t.from : t.from - 1) : this.spread;
    return s >= 1 ? 2 * s - 1 : null;
  }

  private rightFace(): number | null {
    const t = this.turn;
    const s = t ? (t.dir > 0 ? t.from + 1 : t.from) : this.spread;
    const i = 2 * s;
    return i < this.faces.length ? i : null;
  }

  /** The turning leaf's two faces. */
  private leafFaces(): [number, number] | null {
    const t = this.turn;
    if (!t) return null;
    const s = t.dir > 0 ? t.from : t.from - 1;
    return [2 * s, 2 * s + 1];
  }

  /** Page textures near the spread load first; ones far behind or ahead are let go (they repaint if wanted again). */
  private prefetch() {
    const s = this.spread;
    const lo = Math.max(0, 2 * s - 3);
    const hi = Math.min(this.faces.length - 1, 2 * s + 4);
    for (let i = lo; i <= hi; i++) this.texture(i);
    for (const [i, t] of this.textures) {
      if (i >= lo - 2 && i <= hi + 2) continue;
      t.dispose();
      this.textures.delete(i);
      this.loading.delete(i);
    }
  }

  private makeTexture(canvas: HTMLCanvasElement) {
    if (this.uploads) return this.uploads.make(canvas, 8);
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  }

  /** The texture for face `i`. */
  private texture(i: number): THREE.Texture {
    const face = this.faces[i];
    const g = this.geom;
    if (!face || !g) return this.paper;
    if (face.kind === "flyleaf") return g.flyleaf ?? this.paper;
    const have = this.textures.get(i);
    if (have) return have;
    let tex: THREE.Texture;
    if (face.kind === "endpaper") {
      const c = document.createElement("canvas");
      c.width = c.height = 4;
      const ctx = c.getContext("2d")!;
      ctx.fillStyle = g.endpaper;
      ctx.fillRect(0, 0, 4, 4);
      tex = this.makeTexture(c);
    } else {
      const w = this.pageWidth;
      const h = Math.round(w / this.aspect);
      const recto = i % 2 === 0;
      tex = this.makeTexture(paintPage(face, w, h, recto));
      if (face.kind === "scan" && !this.loading.has(i)) {
        this.loading.add(i);
        const mine = tex;
        loadImage(sized(face.src, w), this.abort.signal)
          .then((img) => {
            try {
              if (this.textures.get(i) !== mine) return;
              const page = paintPage(face, w, h, recto, img);
              if (this.uploads) this.uploads.repaint(mine, page);
              else {
                mine.image = page;
                mine.needsUpdate = true;
              }
            } finally {
              freePicture(img);
            }
            this.version++;
            this.requestDraw();
          })
          .catch(() => undefined);
      }
    }
    this.textures.set(i, tex);
    return tex;
  }

  /* ------------------------------ shape ------------------------------ */

  /**
   * Lay the book out for this frame: `open` is how far the front board has
   * swung (0..1), `m` the same eased, as the board moves.
   */
  pose(open: number, m: number) {
    const g = this.geom;
    if (!g) return;
    const shown = open > 0.003;
    // The stacks stand in for the page block while the book is open.
    g.block.visible = !shown;
    if (!shown) {
      this.setVisible(false);
      return;
    }
    this.m = clamp(m, 0, 1);
    if (this.uFor !== this.m) this.fillU();
    // The leaves turned lie on the left, the rest on the right; a turning leaf belongs to neither.
    const t = this.turn;
    const k = t ? (t.dir > 0 ? t.from : t.from - 1) : this.spread;
    this.shapeSide(this.right, (this.leaves - k - (t ? 1 : 0)) * this.leafT, this.rightFace());
    this.shapeSide(this.left, k * this.leafT, this.leftFace());
    // The inside of the spine, between the boards.
    this.lining.visible = this.m > 0.02;
    this.lining.position.set(-g.W / 2 - (g.gap / 2) * this.m, 0, -g.T / 2 + 0.03);
    this.lining.scale.set(Math.max(0.001, g.gap * this.m), g.H - 0.04, 1);
    const lf = this.leafFaces();
    const leaf = !!t && !!lf;
    this.leafFront.visible = this.leafBack.visible = leaf;
    if (!t || !lf) {
      this.unshade(this.right);
      this.unshade(this.left);
      return;
    }
    this.leafFront.material.map = this.texture(lf[0]);
    this.leafBack.material.map = this.texture(lf[1]);
    this.shapeLeaf(t);
    this.shadeUnder(this.right);
    this.shadeUnder(this.left);
  }

  /**
   * A stack's top page in the turning leaf's shadow: darker where the leaf
   * hangs closer over it than it does lying on the other stack — under a
   * corner as it lifts, the gutter as it goes over, the page it's coming
   * down on — and lit again as it moves away. (Lying on this stack, the leaf
   * hides it.)
   */
  private shadeUnder(side: Side) {
    const e = this.geom!.hinge.matrix.elements;
    const geo = side.page.geometry;
    const pos = geo.getAttribute("position") as THREE.BufferAttribute;
    const col = geo.getAttribute("color") as THREE.BufferAttribute;
    const leaf = this.leafFront.geometry.getAttribute("position") as THREE.BufferAttribute;
    const right = side.which === "right";
    // The leaf lying on the other stack (the book's frame, by point along the page).
    const restX = right ? this.bx : this.ax;
    const restZ = right ? this.bz : this.az;
    for (let iy = 0; iy <= SEG_Y; iy++) {
      // The leaf's row over this one (the left page's rows run foot to head, the leaf's head to foot).
      const row = ((right ? iy : SEG_Y - iy) * SEG_LEAF) / SEG_Y;
      for (let i = 0; i <= N; i++) {
        const j = iy * (N + 1) + i;
        let x = pos.getX(j);
        const y = pos.getY(j);
        let z = pos.getZ(j);
        if (!right) {
          // The left page lies on the opened board (turned about the joint, upright): into the book's frame.
          const hx = x;
          x = e[0] * hx + e[8] * z + e[12];
          z = e[2] * hx + e[10] * z + e[14];
        }
        const k = row * (N + 1) + i;
        const d = Math.hypot(leaf.getX(k) - x, leaf.getY(k) - y, leaf.getZ(k) - z);
        const rest = Math.hypot(restX[i] - x, restZ[i] - z);
        const c = 1 - SHADOW * Math.max(0, Math.exp(-d / SHADOW_CM) - Math.exp(-rest / SHADOW_CM));
        col.setXYZ(j, c, c, c);
      }
    }
    col.needsUpdate = true;
    side.shaded = true;
  }

  private unshade(side: Side) {
    if (!side.shaded) return;
    const col = side.page.geometry.getAttribute("color") as THREE.BufferAttribute;
    (col.array as Float32Array).fill(1);
    col.needsUpdate = true;
    side.shaded = false;
  }

  /** Each point's u on the page's image: the image lies on the last `pw` of the page, the rest goes down into the fold. */
  private fillU() {
    const m = this.m;
    for (let i = 0; i <= N; i++) {
      const shut = this.s[i] / this.len;
      const open = (this.s[i] - (this.len - this.pw)) / this.pw;
      this.u[i] = shut + (open - shut) * m;
    }
    this.uFor = m;
  }

  /**
   * The top page of a stack `t` thick, in its board's frame, as open as `m`:
   * shut, it lies flat on the block; open, it rises out of the fold.
   */
  private profileAt(t: number, m: number, outH: Float32Array, outZ: Float32Array) {
    const g = this.geom!;
    const shown = t * (1 - (1 - STACK_OPEN) * m);
    const top = REST + shown;
    const open = this.openProfile(shown);
    for (let i = 0; i <= N; i++) {
      const shut = g.hollow + (this.s[i] / this.len) * this.pw;
      outH[i] = shut + (open.h[i] - shut) * m;
      outZ[i] = top + (open.z[i] - top) * m;
    }
  }

  /**
   * The top page of an open stack `t` thick: from the fold, down in the
   * spine, it climbs out — clear of the board's edge, steeper and higher the
   * thicker the stack — and runs flat to its edge, which the climb has drawn
   * in from the fore-edge (the leaves fan, showing their edges). Sampled at
   * the page's points (equal lengths along it, so it never stretches).
   */
  private openProfile(t: number) {
    const key = t.toFixed(5);
    const hit = this.profiles.get(key);
    if (hit) return hit;
    const g = this.geom!;
    // From just past the middle of the spine (the two pages cross at the bottom of the fold, leaving no seam).
    const h0 = -g.gap / 2 - FOLD_OVERLAP;
    const z0 = -DIP;
    const rise = REST + t - z0;
    // Out of the spine by the board's edge (a thin stack's page is up by then, clear of the board's corner), then
    // on up, further the more there is to climb.
    const out = g.gap / 2 + FOLD_OVERLAP;
    const run = clamp(out + 0.6 * Math.max(0, rise - 0.2), out, 0.42 * this.len);
    const h = new Float32Array(N + 1);
    const z = new Float32Array(N + 1);
    h[0] = h0;
    z[0] = z0;
    const step = 0.01;
    let x = 0;
    let y = 0;
    let s = 0;
    let i = 1;
    while (i <= N) {
      const nx = x + step;
      const k = Math.min(1, nx / run);
      const ny = rise * (1 - (1 - k) ** 3);
      const ds = Math.hypot(step, ny - y);
      while (i <= N && s + ds >= this.s[i]) {
        const f = (this.s[i] - s) / ds;
        h[i] = h0 + x + step * f;
        z[i] = z0 + y + (ny - y) * f;
        i++;
      }
      s += ds;
      x = nx;
      y = ny;
    }
    const p = { h, z };
    this.profiles.set(key, p);
    return p;
  }

  /** Shape one side: its stack `t` thick, with face `face` on top (null: the bare board). */
  private shapeSide(side: Side, t: number, face: number | null) {
    const g = this.geom!;
    const stack = t > 0.0004;
    side.page.visible = face !== null;
    side.fore.visible = side.ends.visible = stack;
    if (face !== null) side.page.material.map = this.texture(face);
    const key = `${t.toFixed(5)}|${this.m.toFixed(4)}`;
    if (side.key === key) return;
    side.key = key;
    this.profileAt(t, this.m, side.h, side.z);
    const right = side.which === "right";
    // From the board's frame to the mesh's parent's: the book's for the right, the opened board's hinge for the left.
    const X = (h: number) => (right ? -g.W / 2 + h : h);
    const Z = (zz: number) => (right ? this.zBoard + zz : -g.board / 2 - zz);
    const { h, z } = side;
    const pos = side.page.geometry.getAttribute("position") as THREE.BufferAttribute;
    const uv = side.page.geometry.getAttribute("uv") as THREE.BufferAttribute;
    for (let iy = 0; iy <= SEG_Y; iy++) {
      // Rows run head to foot on the right, foot to head on the left, so each page's triangles face the reader
      // (the left lies on the opened board, turned over).
      const v = right ? 1 - iy / SEG_Y : iy / SEG_Y;
      const y = (v - 0.5) * this.ph;
      for (let i = 0; i <= N; i++) {
        const j = iy * (N + 1) + i;
        pos.setXYZ(j, X(h[i]), y, Z(z[i]));
        // The left page is a verso: its fold side is the image's right.
        uv.setXY(j, right ? this.u[i] : 1 - this.u[i], v);
      }
    }
    pos.needsUpdate = true;
    uv.needsUpdate = true;
    side.page.geometry.computeVertexNormals();
    // The fore-edge: from the top page's edge down to the bottom leaf's on the board, the leaves' edges between.
    const foreH = g.W - g.squares;
    const fp = side.fore.geometry.getAttribute("position") as THREE.BufferAttribute;
    const fu = side.fore.geometry.getAttribute("uv") as THREE.BufferAttribute;
    for (const [j, edge, y] of [
      [0, true, 1],
      [1, false, 1],
      [2, true, -1],
      [3, false, -1],
    ] as const) {
      fp.setXYZ(j, X(edge ? h[N] : foreH), (y * this.ph) / 2, Z(edge ? z[N] : REST));
      fu.setXY(j, edge ? 0 : 1, y > 0 ? 1 : 0);
    }
    fp.needsUpdate = true;
    fu.needsUpdate = true;
    side.fore.geometry.computeVertexNormals();
    // Head and tail: the stack's profile down to the board.
    const ep = side.ends.geometry.getAttribute("position") as THREE.BufferAttribute;
    const eu = side.ends.geometry.getAttribute("uv") as THREE.BufferAttribute;
    const cols = N + 2;
    for (let k = 0; k < 2; k++) {
      const y = k === 0 ? this.ph / 2 : -this.ph / 2;
      for (let c = 0; c < cols; c++) {
        const hh = c <= N ? h[c] : foreH;
        const zt = c <= N ? z[c] : REST;
        const zb = Math.min(zt, REST);
        const j = (k * cols + c) * 2;
        ep.setXYZ(j, X(hh), y, Z(zt));
        eu.setXY(j, hh / g.W, (zt - REST) / this.blockT);
        ep.setXYZ(j + 1, X(hh), y, Z(zb));
        eu.setXY(j + 1, hh / g.W, (zb - REST) / this.blockT);
      }
    }
    ep.needsUpdate = true;
    eu.needsUpdate = true;
    side.ends.geometry.computeVertexNormals();
  }

  /**
   * Shape the turning (or lifted) leaf: a flat sheet folded along its
   * rulings, each strip between two of them kept flat, so it never stretches.
   * Lying right it takes the right stack's curve, lying left the left's; in
   * between it turns about the fold, each part swinging from the one angle to
   * the other, the fold behind the edge on the way up and ahead of it coming
   * down, with the paper's give and any lift under the pointer on top. Along
   * the row it was taken by those are the angles; the other rows share the
   * folds along the rulings — parallel to the fold for the middle of the
   * edge, fanned out from beyond a corner taken (where the stacks' curves run
   * flat), so that corner curls most and the far one least.
   */
  private shapeLeaf(t: Turn) {
    const g = this.geom!;
    const k = t.dir > 0 ? t.from : t.from - 1;
    this.profileAt((this.leaves - k) * this.leafT, this.m, this.rh, this.rz);
    this.profileAt((k + 1) * this.leafT, this.m, this.lh, this.lz);
    g.hinge.updateMatrix();
    const e = g.hinge.matrix.elements;
    for (let i = 0; i <= N; i++) {
      this.ax[i] = -g.W / 2 + this.rh[i];
      this.az[i] = this.zBoard + this.rz[i];
      const lx = this.lh[i];
      const lz = -g.board / 2 - this.lz[i];
      this.bx[i] = e[0] * lx + e[8] * lz + e[12];
      this.bz[i] = e[2] * lx + e[10] * lz + e[14];
    }
    for (let i = 0; i < N; i++) {
      this.aR[i] = Math.atan2(this.az[i + 1] - this.az[i], this.ax[i + 1] - this.ax[i]);
      const a = Math.atan2(this.bz[i + 1] - this.bz[i], this.bx[i + 1] - this.bx[i]);
      this.aL[i] = a < 0 ? a + TAU : a;
    }
    // Rulings from `fan` on lie where both stacks' curves run flat (past their climb out of the fold): there they may
    // fan out — from a point on the last ruling before them, beyond the page, so they cross neither it nor each other.
    let fan = N;
    while (fan > 1 && Math.abs(this.aR[fan - 1] - this.aR[fan - 2]) < 1e-5 && Math.abs(this.aL[fan - 1] - this.aL[fan - 2]) < 1e-5) fan--;
    const sg = this.s[fan - 1];
    const p = t.p;
    // The fold's progress, while the edge is at `p`: behind it on the way up, ahead coming down (as far as the edge leads).
    const ahead = p - foldAt(p);
    const r = clamp(p - t.lead * ahead, 0, 1);
    // The edge's angle past the fold's: going ahead (or behind), the paper's give, a lift under the pointer. Bending
    // back towards a stack, it can't go into it.
    const curl = clamp(Math.PI * t.lead * ahead + t.flex + this.liftCurl(t), -2.2 * r, 2.2 * (1 - r));
    // Where the curl lies. Taken by the middle of the edge: along rulings parallel to the fold, more of it towards the
    // edge (a cylinder). By a corner: along rulings fanning out from a point beyond that corner's edge, as much on each
    // (a cone) — so that corner swings furthest, round towards the fold, and the far one least. Between, between. At
    // first (or only lifted) it is all near the edge, a corner's tip curling over; it spreads in as the page rises.
    const tight = t.peek ? 1 : t.tight * (1 - smoothstep(0, 0.45, t.dir > 0 ? p : 1 - p));
    const power = 1.5 + 4 * tight;
    const corner = Math.abs(t.tilt);
    // The row taken (the foot or the head), and which way along the page is away from it.
    const yRef = t.tilt >= 0 ? -this.ph / 2 : this.ph / 2;
    const away = t.tilt >= 0 ? 1 : -1;
    // The cone's point: on the last ruling before the fan, `apex` beyond the row taken; its rulings, evenly apart in
    // angle, run up to the corner's.
    const apex = this.ph * (APEX + APEX_TIP * tight);
    const span = N - fan + 1;
    const end = Math.atan((this.len - sg) / apex);
    const rs = this.rulingS;
    const rl = this.rulingLean;
    const psi = this.psi;
    for (let j = 0; j < N; j++) {
      // Ruling j (strip j's near side: where it crosses the row taken, and how far it leans a centimetre from it) and
      // strip j's share of the curl.
      const cyl = ((this.s[j] + this.s[j + 1]) / (2 * this.len)) ** power;
      let cone = 0;
      if (j >= fan) {
        const tan = Math.tan((end * (j - fan + 1)) / span);
        rs[j] = this.s[j] + (sg + apex * tan - this.s[j]) * corner;
        rl[j] = away * corner * tan;
        cone = ((j - fan + 1) / (span - 1)) ** (1 + 3 * tight);
      } else {
        rs[j] = this.s[j];
        rl[j] = 0;
      }
      psi[j] = this.aR[j] + (this.aL[j] - this.aR[j]) * r + curl * (cyl + (cone - cyl) * corner);
    }
    // The strips, fold to edge (each a rotation, by columns, and a translation from the flat sheet): the first at the
    // fold, at the first segment's angle; each next one folded from the last about the ruling between them.
    const R = this.stripR;
    const T = this.stripT;
    const c0 = Math.cos(psi[0]);
    const s0 = Math.sin(psi[0]);
    R[0] = c0;
    R[1] = 0;
    R[2] = s0;
    R[3] = 0;
    R[4] = 1;
    R[5] = 0;
    R[6] = -s0;
    R[7] = 0;
    R[8] = c0;
    T[0] = this.ax[0] + (this.bx[0] - this.ax[0]) * r;
    T[1] = 0;
    T[2] = this.az[0] + (this.bz[0] - this.az[0]) * r + LIFT;
    for (let j = 1; j < N; j++) {
      // The ruling: through (sj, yRef) on the flat sheet, along (dx, dy).
      const sj = rs[j];
      const py = yRef;
      let dx = rl[j];
      let dy = 1;
      const norm = Math.hypot(dx, dy);
      dx /= norm;
      dy /= norm;
      // Folded about it by the step in angle, its far side up off the sheet: a rotation about −(dx, dy, 0).
      const th = psi[j] - psi[j - 1];
      const c = Math.cos(th);
      const s = Math.sin(th);
      const ax = -dx;
      const ay = -dy;
      const m00 = c + (1 - c) * ax * ax;
      const m10 = (1 - c) * ax * ay;
      const m20 = -s * ay;
      const m01 = m10;
      const m11 = c + (1 - c) * ay * ay;
      const m21 = s * ax;
      const m02 = s * ay;
      const m12 = -s * ax;
      const m22 = c;
      const o = (j - 1) * 9;
      const q = j * 9;
      for (let row = 0; row < 3; row++) {
        const a0 = R[o + row];
        const a1 = R[o + 3 + row];
        const a2 = R[o + 6 + row];
        R[q + row] = a0 * m00 + a1 * m10 + a2 * m20;
        R[q + 3 + row] = a0 * m01 + a1 * m11 + a2 * m21;
        R[q + 6 + row] = a0 * m02 + a1 * m12 + a2 * m22;
        // So the ruling stays where it was: T_j = T_j−1 + (R_j−1 − R_j)·(sj, py, 0).
        T[j * 3 + row] = T[(j - 1) * 3 + row] + (a0 - R[q + row]) * sj + (a1 - R[q + 3 + row]) * py;
      }
    }
    const pos = this.leafFront.geometry.getAttribute("position") as THREE.BufferAttribute;
    const uvF = this.leafFront.geometry.getAttribute("uv") as THREE.BufferAttribute;
    const uvB = this.leafBack.geometry.getAttribute("uv") as THREE.BufferAttribute;
    for (let iy = 0; iy <= SEG_LEAF; iy++) {
      const v = 1 - iy / SEG_LEAF;
      const y = (v - 0.5) * this.ph;
      const off = y - yRef;
      let j = 0;
      for (let i = 0; i <= N; i++) {
        const x = this.s[i];
        // The strip this point lies on: past ruling j, short of the next.
        while (j < N - 1 && x >= rs[j + 1] + rl[j + 1] * off) j++;
        const o = j * 9;
        const q = j * 3;
        const idx = iy * (N + 1) + i;
        pos.setXYZ(idx, T[q] + R[o] * x + R[o + 3] * y, T[q + 1] + R[o + 1] * x + R[o + 4] * y, T[q + 2] + R[o + 2] * x + R[o + 5] * y);
        uvF.setXY(idx, this.u[i], v);
        uvB.setXY(idx, 1 - this.u[i], v);
      }
    }
    pos.needsUpdate = true;
    uvF.needsUpdate = true;
    uvB.needsUpdate = true;
    this.leafFront.geometry.computeVertexNormals();
    // Turned from lying flat — on either side — it darkens a little: the bend reads.
    const nrm = this.leafFront.geometry.getAttribute("normal") as THREE.BufferAttribute;
    const col = this.leafFront.geometry.getAttribute("color") as THREE.BufferAttribute;
    for (let i = 0; i <= N; i++) {
      const a = this.aR[Math.min(i, N - 1)];
      const b = this.aL[Math.min(i, N - 1)];
      const rx = -Math.sin(a);
      const rz = Math.cos(a);
      const lx = -Math.sin(b);
      const lz = Math.cos(b);
      for (let iy = 0; iy <= SEG_LEAF; iy++) {
        const j = iy * (N + 1) + i;
        const nx = nrm.getX(j);
        const nz = nrm.getZ(j);
        const c = 1 - LEAF_SHADE * smoothstep(0.04, 0.9, Math.min(1 - nx * rx - nz * rz, 1 - nx * lx - nz * lz));
        col.setXYZ(j, c, c, c);
      }
    }
    col.needsUpdate = true;
  }

  /** A point on the right-hand page, half way across it and `v` of the way up (the book's frame, cm), or null. */
  rightPagePoint(v: number, out: THREE.Vector3) {
    const g = this.geom;
    if (!g || !this.right.page.visible) return null;
    const { h, z } = this.right;
    let i = 0;
    while (i < N && this.u[i] < 0.5) i++;
    return out.set(-g.W / 2 + h[i], (v - 0.5) * this.ph, this.zBoard + z[i] + 0.02);
  }

  /** Whether a point on the spread (the book's frame, cm) is on the left page, the right page, or neither. */
  side(local: THREE.Vector3): "left" | "right" | null {
    const g = this.geom;
    if (!g) return null;
    if (Math.abs(local.y) > this.ph / 2 + 0.5) return null;
    const dx = local.x + g.W / 2 + g.gap / 2;
    const reach = this.len + 0.6;
    if (dx > 0 && dx < reach) return this.spread < this.maxSpread || this.turning ? "right" : null;
    if (dx < 0 && dx > -reach) return this.spread > 0 ? "left" : null;
    return null;
  }

  /** Where a point of the spread (the book's frame, cm) is on its page. */
  pagePlace(local: THREE.Vector3): PagePlace {
    const g = this.geom;
    if (!g) return { u: 1, v: 0.5 };
    const dx = Math.abs(local.x + g.W / 2 + g.gap / 2);
    return { u: clamp(dx / this.len, 0, 1), v: clamp(0.5 + local.y / this.ph, 0, 1) };
  }

  /** Progress (0..1) for a pointer at book-frame x: the held leaf follows the hand round the fold, at the reach it was taken. */
  progressAt(localX: number) {
    const g = this.geom!;
    const dx = localX + g.W / 2 + g.gap / 2;
    const reach = (this.turn?.reach ?? this.len) * 0.92;
    return Math.acos(clamp(dx / reach, -1, 1)) / Math.PI;
  }
}
