/*
 * Page transitions (the View Transitions API): each way into a part of the
 * site has its own crossing. (A book and the cart have theirs already; going
 * to them is left alone.)
 *
 *  - To the reef (/tu-sach): the coral grows over the page from where you
 *    clicked, the reef showing through its branches as they thicken and
 *    close; it lands as the ring's centre coral. Leaving the reef by the
 *    site's own links: the coral draws back into the ring.
 *  - To a shelf: its water floods from the click and opens in its creature's
 *    own way, the creature you clicked lifting and growing into the shelf's
 *    opening art. Between shelves by their tabs: a drift in tab order. Back
 *    to the reef: the page closes into its creature, which goes back to its
 *    place in the ring.
 *  - To Điểm sách: a dive — the page rises away as the sea passes up the
 *    screen, and the deep page settles from below. Back to the sand: the
 *    same sea, surfacing.
 *  - To a review: its frame becomes the page (the picture grows into the
 *    page's picture, the title into its headline, the rest slides off like
 *    film). Back to the list: the picture shrinks into its frame. One review
 *    to the next: the reel advances.
 *  - Anything else: a quiet fade with a small rise. Reduced motion, or a
 *    weak device: a plain crossfade. Without view transitions: the page just
 *    changes.
 *
 * How: a link (components/transitions/PageLink.tsx) hands its navigation
 * here. We start a view transition whose update is the router's push and
 * hold it until the page has arrived — TransitionDriver, in the root layout,
 * says when the address has changed, and we wait on for the page's own
 * content when it streams in (a shelf's page does) — then dress the new page
 * (names for the shared picture and title, the overlay of water or flood)
 * and let it run. The page's own animations are in globals.css ("Page
 * transitions"), keyed on `html[data-vt]`; the overlays' are played here.
 */
import { weakDevice } from "@/components/three/quality";
import { MOTIFS, type MotifId } from "./motifs";
import { allShelves, type ShelfSlug } from "./sanho/shelves";

export type TransitionMode =
  | "to-reef"
  | "from-reef"
  | "to-shelf"
  | "along"
  | "shelf-return"
  | "leave-shelf"
  | "dive"
  | "surface"
  | "to-review"
  | "from-review"
  | "reel"
  | "page"
  | "fade";

/** How long each takes (ms); globals.css reads it as `--vt-d`. */
const DURATION: Record<TransitionMode, number> = {
  "to-reef": 950,
  "from-reef": 750,
  "to-shelf": 1050,
  along: 620,
  "shelf-return": 900,
  "leave-shelf": 720,
  dive: 1050,
  surface: 950,
  "to-review": 680,
  "from-review": 620,
  reel: 700,
  page: 400,
  fade: 220,
};

/** The flood covers the old page by this share of a "to-shelf" (globals.css switches pages under it there). */
const COVERED = 0.38;
/** The width of the flood's leading edge (px). */
const EDGE = 3;
/** Longest an arrival is waited for before the transition is let go (Chrome gives up on its own at 4 s). */
const WAIT_MS = 2400;

type Kind = "home" | "store" | "reef" | "shelf" | "deep" | "review" | "page";
interface Place {
  kind: Kind;
  slug: string | null;
  path: string;
}
type XY = { x: number; y: number };
type Box = { left: number; top: number; size: number };

const decode = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

function placeOf(rawPath: string): Place {
  const path = decode(rawPath.replace(/\/+$/, "") || "/");
  const place = (kind: Kind, slug: string | null = null): Place => ({ kind, slug, path });
  if (path === "/") return place("home");
  if (path === "/cart" || path.startsWith("/book/")) return place("store");
  if (path === "/tu-sach") return place("reef");
  if (path === "/diem-sach") return place("deep");
  const shelf = path.match(/^\/tu-sach\/([^/]+)$/)?.[1];
  if (shelf) return allShelves().some((s) => s.slug === shelf) ? place("shelf", shelf) : place("page");
  const review = path.match(/^\/diem-sach\/([^/]+)$/)?.[1];
  if (review) return place("review", review);
  return place("page");
}

/** Pages with the sticky bar (`.legal-nav`), which stays put across the crossing. */
const HEADED = new Set<Kind>(["reef", "shelf", "deep", "review", "page"]);

/** What says the page has come in: its own content, once streamed (null: the address is enough). */
function readyFor(to: Place): string | null {
  switch (to.kind) {
    case "reef":
      return ".reef-ring";
    case "shelf":
      return `[data-shelf="${to.slug}"] .shelf-hero`;
    case "deep":
      return "[data-deep-list]";
    case "review":
      return `[data-review="${CSS.escape(to.slug ?? "")}"]`;
    case "page":
      return "main";
    default:
      return null;
  }
}

/** The first match that is on the page (earlier pages are kept, hidden, by the router). */
function visible<E extends Element = HTMLElement>(selector: string, root: ParentNode = document): E | null {
  for (const el of root.querySelectorAll<E>(selector)) if (el.getClientRects().length) return el;
  return null;
}

const centreOf = (r: DOMRect): XY => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
const onScreen = (r: DOMRect) => r.width > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
/** A square around the middle of a box (the creatures are drawn in squares). */
const square = (r: DOMRect | { left: number; top: number; width: number; height: number }): Box => {
  const size = Math.min(r.width, r.height);
  return { left: r.left + (r.width - size) / 2, top: r.top + (r.height - size) / 2, size };
};
/** From a point to the farthest corner of the screen. */
const reach = ({ x, y }: XY) => Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)) + 2;

/** How a creature is drawn on the page: its own square (before any turn), the turn it has now, its colour and line, its cut. */
interface Drawn {
  box: Box;
  transform: string;
  ink: string;
  line: string;
  clip?: string;
}

/**
 * A mark as it is drawn now. Its box on screen is the turned one (a starfish
 * lies at an angle, the coral sways, a hovered creature tilts), so the turn
 * is taken back out of it: the square it was laid out in, and the turn.
 */
function drawnAs(mark: Element): Drawn {
  const r = mark.getBoundingClientRect();
  const cs = getComputedStyle(mark);
  let m = new DOMMatrix();
  if (cs.rotate && cs.rotate !== "none") m = m.rotate(parseFloat(cs.rotate) || 0);
  if (cs.scale && cs.scale !== "none") {
    const [sx, sy = sx] = cs.scale.split(" ").map(Number);
    m = m.scale(sx || 1, sy || 1);
  }
  if (cs.transform && cs.transform !== "none") m = m.multiply(new DOMMatrix(cs.transform));
  const size = Math.min(r.width / (Math.abs(m.a) + Math.abs(m.c) || 1), r.height / (Math.abs(m.b) + Math.abs(m.d) || 1));
  const x = r.left + r.width / 2 - m.e;
  const y = r.top + r.height / 2 - m.f;
  const clip = mark.parentElement ? getComputedStyle(mark.parentElement).clipPath : "none";
  return {
    box: { left: x - size / 2, top: y - size / 2, size },
    transform: m.isIdentity ? "none" : m.toString(),
    ink: cs.color,
    line: cs.strokeWidth,
    clip: clip && clip !== "none" ? clip : undefined,
  };
}

/** A creature at a point, unturned (when the link had no creature of its own to send). */
const at = (point: XY, size: number, ink: string): Drawn => ({
  box: { left: point.x - size / 2, top: point.y - size / 2, size },
  transform: "none",
  ink,
  line: "",
});

/**
 * The page's own creature, where one flies in to land: not drawn on (it is
 * there whole when the flight ends), and out of sight until then, so that
 * the one that flew becomes it (globals.css: `data-vt-landing` while it
 * flies, `data-vt-landed` after).
 */
function landOn(run: Run, mark: Element) {
  mark.setAttribute("data-vt-landing", "");
  run.landing.push(mark);
}

/* ------------------------------------------------------------------ */
/* Planning a crossing                                                 */
/* ------------------------------------------------------------------ */

export interface TransitionFrom {
  /** The link followed: its creature, picture and title travel with it. */
  link?: Element | null;
  /** Where it was clicked (viewport px); the middle of the link otherwise. */
  point?: XY | null;
  /** A review's picture and title when they aren't inside the link (the home page's reel). */
  pic?: Element | null;
  title?: Element | null;
  /** From one review to the next ("next": on along the reel, to an older one) or back. */
  reel?: "next" | "prev";
}

export interface TransitionPlan {
  mode: TransitionMode;
  href: string;
  from: Place;
  to: Place;
  point: XY;
  /** Where the old page closes to (the ring's coral, the shelf's creature). */
  centre: XY;
  /** The creature that travels: what it is, and how it is drawn where it is now. */
  creature: { motif: MotifId; from: Drawn } | null;
  pic: Element | null;
  title: Element | null;
  /** The shelf's water, for the band round a closing page. */
  fill: string | null;
  dir: 1 | -1;
}

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * The crossing for following `href` from this page, or null when there is
 * none to make (no view transitions here, another site, the same page, a
 * book or the cart).
 */
export function planTransition(href: string, from: TransitionFrom = {}): TransitionPlan | null {
  if (typeof document === "undefined" || typeof document.startViewTransition !== "function") return null;
  let url: URL;
  try {
    url = new URL(href, location.href);
  } catch {
    return null;
  }
  if (url.origin !== location.origin) return null;
  const here = placeOf(location.pathname);
  const there = placeOf(url.pathname);
  if (here.path === there.path || there.kind === "store") return null;
  if ((here.kind === "home" || here.kind === "store") && there.kind === "home") return null;

  const link = from.link ?? null;
  const linkBox = link?.getBoundingClientRect();
  const point = from.point ?? (linkBox ? centreOf(linkBox) : { x: innerWidth / 2, y: innerHeight / 2 });
  const index = (slug: string | null) => allShelves().findIndex((s) => s.slug === slug);

  let mode: TransitionMode;
  // A weak device (quality.ts) crosses as reduced motion does, by a plain crossfade: the masks, floods and
  // travelling creatures are more than it draws smoothly, and they play while it is busiest, making the new page.
  // (It is still a view transition: the page left stands still meanwhile, which leaves the device to the new one.
  // Changing page without one was tried: the old page's own frames then took the time, and the new page came later,
  // several times later on some runs.)
  if (reducedMotion() || weakDevice()) mode = "fade";
  else if (there.kind === "reef") mode = here.kind === "shelf" ? "shelf-return" : "to-reef";
  else if (there.kind === "shelf") mode = here.kind === "shelf" && link?.closest(".legal-tabs") ? "along" : "to-shelf";
  else if (there.kind === "deep") mode = here.kind === "review" ? "from-review" : "dive";
  else if (there.kind === "review") mode = here.kind === "review" ? "reel" : "to-review";
  else if (here.kind === "deep" || here.kind === "review") mode = "surface";
  else if (here.kind === "reef") mode = "from-reef";
  else if (here.kind === "shelf") mode = "leave-shelf";
  else mode = "page";

  const plan: TransitionPlan = {
    mode,
    href,
    from: here,
    to: there,
    point,
    centre: point,
    creature: null,
    pic: null,
    title: null,
    fill: null,
    dir: 1,
  };

  if (mode === "along") plan.dir = index(there.slug) < index(here.slug) ? -1 : 1;
  if (mode === "reel") plan.dir = from.reel === "prev" ? -1 : 1;

  if (mode === "to-shelf") {
    const shelf = allShelves().find((s) => s.slug === there.slug);
    const mark = link?.querySelector<SVGSVGElement>("svg.motif-mark");
    if (shelf) {
      plan.creature = mark?.getBoundingClientRect().width
        ? { motif: (mark.dataset.motif as MotifId) || shelf.motif, from: drawnAs(mark) }
        : { motif: shelf.motif, from: at(point, 28, "var(--shelf-mark)") };
    }
  }

  if (mode === "from-reef") {
    const coral = visible(".reef-ring-coral");
    const box = coral?.getBoundingClientRect();
    if (box && onScreen(box)) plan.centre = centreOf(box);
  }

  if (mode === "leave-shelf" || mode === "shelf-return") {
    const page = visible(`[data-shelf="${here.slug}"]`);
    plan.fill = page ? getComputedStyle(page).getPropertyValue("--hero-bg").trim() || null : null;
    const art = visible(".shelf-hero .shelf-art, .shelf-hero .art-fish");
    const box = art?.getBoundingClientRect();
    if (box && onScreen(box)) {
      plan.centre = centreOf(box);
      const shelf = allShelves().find((s) => s.slug === here.slug);
      // The opening's creature (the first, where there are more) goes back to the ring, and the page closes into it.
      const mark = art?.querySelector<SVGSVGElement>("svg.motif-mark");
      const markBox = mark?.getBoundingClientRect();
      if (mode === "shelf-return" && markBox?.width && onScreen(markBox)) plan.centre = centreOf(markBox);
      if (mode === "shelf-return" && shelf)
        plan.creature = { motif: shelf.motif, from: mark ? drawnAs(mark) : at(plan.centre, square(box).size, "var(--shelf-mark)") };
    }
  }

  if (mode === "to-review") {
    plan.pic = from.pic ?? link?.querySelector("[data-vt-pic]") ?? null;
    plan.title = from.title ?? link?.querySelector("[data-vt-title]") ?? null;
  }
  if (mode === "from-review") {
    plan.pic = visible("[data-review] [data-vt-pic]");
    plan.title = visible("[data-review] [data-vt-title]");
  }

  return plan;
}

/* ------------------------------------------------------------------ */
/* Running it                                                          */
/* ------------------------------------------------------------------ */

interface Run {
  plan: TransitionPlan;
  transition: ViewTransition | null;
  resolve: (() => void) | null;
  landed: boolean;
  timer: number;
  observer: MutationObserver | null;
  overlay: Overlay | null;
  named: Element[];
  landing: Element[];
  /** Work held until it ends (afterTransition). */
  after: Array<() => void>;
}

let current: Run | null = null;

/**
 * Resolves when no crossing is under way: at once if none is, else when it
 * ends. For work that would hold a crossing up as the new page comes in: a
 * 3D scene's first frames (its shaders compiled, its covers uploaded) take
 * the main thread for a moment the crossing needs.
 */
export function afterTransition(): Promise<void> {
  const run = current;
  if (!run) return Promise.resolve();
  return new Promise((resolve) => run.after.push(resolve));
}

let varsSheet: HTMLStyleElement | null = null;

/**
 * The crossing's numbers (where it starts, how long it takes, its colours), worn only by what reads them: the
 * transition's pseudo-elements and its overlay. (On <html> itself, a change to them restyles every element on the page,
 * as any of the root's inherited custom properties does. Chrome restyles the whole page as a crossing starts and as it
 * ends anyway, with `:active-view-transition` on <html>, so this doesn't shorten those moments: it only keeps the
 * numbers from adding a whole-page restyle of their own.)
 */
function wearVars(vars: Record<string, string> | null) {
  if (!vars) {
    if (varsSheet) varsSheet.textContent = "";
    return;
  }
  if (!varsSheet) {
    varsSheet = document.createElement("style");
    document.head.append(varsSheet);
  }
  varsSheet.textContent = `html::view-transition,.vt-overlay{${Object.entries(vars)
    .map(([k, v]) => `${k}:${v};`)
    .join("")}}`;
}

function nameIt(run: Run, el: Element | null, name: string) {
  if (!(el instanceof HTMLElement || el instanceof SVGElement)) return;
  el.style.viewTransitionName = name;
  run.named.push(el);
}

function unname(run: Run) {
  for (const el of run.named) (el as HTMLElement).style.viewTransitionName = "";
  run.named = [];
}

/**
 * Makes the crossing: `navigate` (the router's push) runs as the
 * transition's update, which is held until the page has arrived.
 */
export function runTransition(plan: TransitionPlan, navigate: () => void) {
  const html = document.documentElement;
  const previous = current;
  if (previous) {
    // Cut short: its update goes at once (its own cleanup leaves this one alone).
    previous.landed = true;
    previous.observer?.disconnect();
    window.clearTimeout(previous.timer);
    previous.transition?.skipTransition();
    previous.resolve?.();
  }

  const run: Run = {
    plan,
    transition: null,
    resolve: null,
    landed: false,
    timer: 0,
    observer: null,
    overlay: null,
    named: [],
    landing: [],
    after: [],
  };
  current = run;

  html.dataset.vt = plan.mode;
  if (HEADED.has(plan.from.kind) && HEADED.has(plan.to.kind) && plan.mode !== "fade") html.dataset.vtHead = "";
  else delete html.dataset.vtHead;
  const vars: Record<string, string> = {
    "--vt-x": `${plan.point.x.toFixed(1)}px`,
    "--vt-y": `${plan.point.y.toFixed(1)}px`,
    "--vt-cx": `${plan.centre.x.toFixed(1)}px`,
    "--vt-cy": `${plan.centre.y.toFixed(1)}px`,
    // From the centre to the screen's farthest corner: a circle round the centre covers the screen at this size.
    "--vt-reach": `${Math.ceil(reach(plan.centre))}px`,
    "--vt-d": `${DURATION[plan.mode]}ms`,
    "--vt-dir": String(plan.dir),
  };
  if (plan.fill) vars["--vt-fill"] = plan.fill;
  if (plan.mode === "to-reef" || plan.mode === "from-reef") Object.assign(vars, coralMasks());
  wearVars(vars);

  // What the old page lends the new one: the review's picture and title.
  nameIt(run, plan.pic, "vt-review-pic");
  nameIt(run, plan.title, "vt-review-title");

  let transition: ViewTransition;
  try {
    transition = document.startViewTransition(
      () =>
        new Promise<void>((resolve) => {
          run.resolve = resolve;
          run.timer = window.setTimeout(() => giveUp(run), WAIT_MS);
          navigate();
        }),
    );
  } catch {
    finish(run);
    navigate();
    return;
  }
  run.transition = transition;
  transition.ready.then(() => run.overlay?.play()).catch(() => {});
  transition.finished.finally(() => finish(run));
}

/** The address has changed (TransitionDriver, after the page's own layout effects): land once its content is in. */
export function transitionArrived(pathname: string) {
  const run = current;
  if (!run || run.landed || !run.resolve || placeOf(pathname).path !== run.plan.to.path) return;
  const selector = readyFor(run.plan.to);
  const ready = () => !selector || !!visible(selector);
  if (ready()) return land(run);
  run.observer = new MutationObserver(() => {
    if (ready()) land(run);
  });
  run.observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["style", "hidden"] });
}

function land(run: Run) {
  if (run.landed) return;
  run.landed = true;
  run.observer?.disconnect();
  window.clearTimeout(run.timer);
  try {
    dress(run);
  } catch (err) {
    console.error(err);
  }
  run.resolve?.();
}

/** Too long: if the address has changed, go with what is there; else let the page change without a crossing. */
function giveUp(run: Run) {
  if (run.landed) return;
  if (placeOf(location.pathname).path === run.plan.to.path) return land(run);
  run.landed = true;
  run.observer?.disconnect();
  run.transition?.skipTransition();
  run.resolve?.();
}

function finish(run: Run) {
  run.overlay?.el.remove();
  run.overlay = null;
  for (const mark of run.landing) {
    mark.removeAttribute("data-vt-landing");
    mark.setAttribute("data-vt-landed", "");
  }
  run.landing = [];
  unname(run);
  run.observer?.disconnect();
  window.clearTimeout(run.timer);
  if (current === run) {
    current = null;
    const html = document.documentElement;
    delete html.dataset.vt;
    delete html.dataset.vtHead;
    wearVars(null);
  }
  const after = run.after;
  run.after = [];
  for (const go of after) go();
}

/** The new page, ready to be shown: its shared picture and title named, the overlay built. */
function dress(run: Run) {
  const { plan } = run;
  const D = DURATION[plan.mode];
  // The old page has been captured: its names go, so the new page's can be the same.
  unname(run);

  switch (plan.mode) {
    case "to-review": {
      const page = visible(`[data-review="${CSS.escape(plan.to.slug ?? "")}"]`);
      if (page && plan.pic) nameIt(run, visible("[data-vt-pic]", page), "vt-review-pic");
      if (page && plan.title) nameIt(run, visible("[data-vt-title]", page), "vt-review-title");
      break;
    }
    case "from-review": {
      const frame = visible(`[data-deep-list] [data-vt-frame="${CSS.escape(plan.from.slug ?? "")}"]`);
      if (frame) {
        const box = frame.getBoundingClientRect();
        if (box.top < 80 || box.bottom > innerHeight) window.scrollBy(0, box.top + box.height / 2 - innerHeight / 2);
        if (plan.pic) nameIt(run, visible("[data-vt-pic]", frame), "vt-review-pic");
        if (plan.title) nameIt(run, visible("[data-vt-title]", frame), "vt-review-title");
      }
      break;
    }
    case "to-reef": {
      const coral = visible(".reef-ring-coral .motif-mark");
      const box = coral?.getBoundingClientRect();
      if (coral && box && onScreen(box)) {
        const size = Math.max(24, Math.min(64, innerWidth * 0.04));
        run.overlay = overlay(null, [creature("coral", at(plan.point, size, "var(--coral)"), [drawnAs(coral)], D, false)]);
        landOn(run, coral);
      }
      break;
    }
    case "to-shelf": {
      const slug = plan.to.slug as ShelfSlug;
      const art = visible(`[data-shelf="${slug}"] .shelf-hero .shelf-art, [data-shelf="${slug}"] .shelf-hero .art-fish`);
      const artBox = art?.getBoundingClientRect();
      const shown = !!artBox && onScreen(artBox);
      const hole = shown ? centreOf(artBox) : { x: innerWidth / 2, y: innerHeight / 2 };
      const parts: Part[] = [flood(slug, plan.point, hole, D)];
      // It lands as the opening's creature: the first (the white seahorse, the big starfish); the two fish are
      // drawn twice, a copy for each water, and it lands as both.
      const marks = art ? [...art.querySelectorAll<SVGSVGElement>("svg.motif-mark")] : [];
      const lands = art?.matches(".art-fish") ? marks : marks.slice(0, 1);
      if (plan.creature && shown && lands.length) {
        parts.push(creature(plan.creature.motif, plan.creature.from, lands.map(drawnAs), D, true));
        lands.forEach((m) => landOn(run, m));
      }
      run.overlay = overlay(slug, parts);
      break;
    }
    case "shelf-return": {
      const slug = plan.from.slug ?? "";
      const mark = visible(`.reef-ring-item[data-shelf="${slug}"] .motif-mark`);
      const box = mark?.getBoundingClientRect();
      if (plan.creature && mark && box && onScreen(box)) {
        // It waits, over its own place in the page, till the page has closed into it (globals.css: half way).
        run.overlay = overlay(slug, [creature(plan.creature.motif, plan.creature.from, [drawnAs(mark)], D, false, 0.5)]);
        landOn(run, mark);
      }
      break;
    }
    case "dive":
    case "surface":
      run.overlay = overlay(null, [sea(plan.mode, D)]);
      break;
  }
  if (run.overlay) document.body.append(run.overlay.el);
}

/* ------------------------------------------------------------------ */
/* Overlays: the flood, the sea, the travelling creature               */
/* ------------------------------------------------------------------ */

/** A piece of an overlay: its element, and what it plays once the transition runs. */
interface Part {
  el: Element;
  play: () => void;
}
interface Overlay {
  el: HTMLElement;
  play: () => void;
}

/** The overlay: a layer of its own in the transition (`vt-flood`, over both pages, under the bar). */
function overlay(shelf: string | null, parts: Part[]): Overlay {
  const el = document.createElement("div");
  el.className = "vt-overlay";
  el.setAttribute("aria-hidden", "true");
  if (shelf) el.dataset.shelf = shelf;
  el.style.viewTransitionName = "vt-flood";
  el.append(...parts.map((p) => p.el));
  return { el, play: () => parts.forEach((p) => p.play()) };
}

const SVG_NS = "http://www.w3.org/2000/svg";
const svgEl = <K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}) => {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
};
const div = (className: string, style: Partial<CSSStyleDeclaration> = {}) => {
  const el = document.createElement("div");
  el.className = className;
  Object.assign(el.style, style);
  return el;
};

/** One of the reef's creatures as an SVG (as MotifMark draws it), in `currentColor`. */
function motifSvg(motif: MotifId): SVGSVGElement {
  const shape = MOTIFS[motif];
  const svg = svgEl("svg", {
    viewBox: "-1.1 -1.1 2.2 2.2",
    fill: "none",
    stroke: "currentColor",
    "stroke-width": shape.width,
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
  });
  for (const s of shape.strokes) svg.append(svgEl("path", { d: s.d }));
  for (const d of shape.dots) svg.append(svgEl("circle", { cx: d.x, cy: d.y, r: d.r, fill: "currentColor", stroke: "none" }));
  return svg;
}

/**
 * The creature you clicked, flying from where it was to where it lands
 * (drawn at its landing size, so it stays sharp as it grows), taking on the
 * colour, turn and line it has there. It lands before the end and holds;
 * when the crossing ends it goes, and the page's own (`landed`, whole, kept
 * out of sight till then) is in its place. A creature drawn as two cut
 * copies (the two fish, one for each water) lands as both.
 */
function creature(motif: MotifId, from: Drawn, to: Drawn[], D: number, lift: boolean, leaves = 0): Part {
  const land = to[0].box;
  const mid = (b: Box): XY => ({ x: b.left + b.size / 2, y: b.top + b.size / 2 });
  const place = (b: Box, k = 1, dy = 0) => {
    const [p, q] = [mid(b), mid(land)];
    return `translate(${(p.x - q.x).toFixed(1)}px, ${(p.y - q.y + dy).toFixed(1)}px) scale(${((b.size * k) / land.size).toFixed(4)})`;
  };
  // As it will start (the new page is captured before anything plays).
  const wrap = div("vt-creature", {
    left: `${land.left}px`,
    top: `${land.top}px`,
    width: `${land.size}px`,
    height: `${land.size}px`,
    transform: place(from.box),
  });
  const copies = to.map((d) => {
    const layer = div("vt-creature-copy", { color: from.ink, clipPath: d.clip ?? "" });
    const svg = motifSvg(motif);
    svg.style.transform = from.transform;
    if (d.line) svg.style.strokeWidth = d.line;
    layer.append(svg);
    wrap.append(layer);
    return { layer, svg, d };
  });
  // It sets off at `leaves` (after a lift, when it lifts), and is there by `lands`.
  const lands = lift ? 0.78 : Math.min(0.92, leaves + 0.82 * (1 - leaves));
  const off = lift ? 0.22 : leaves;
  return {
    el: wrap,
    play: () => {
      const flight: Keyframe[] = lift
        ? [
            { transform: place(from.box), offset: 0 },
            { transform: place(from.box, 1.5, -Math.max(16, from.box.size * 0.5)), offset: off, easing: "cubic-bezier(.5,0,.2,1)" },
            { transform: "none", offset: lands },
            { transform: "none", offset: 1 },
          ]
        : [
            { transform: place(from.box), offset: 0 },
            { transform: place(from.box), offset: off, easing: "cubic-bezier(.55,0,.25,1)" },
            { transform: "none", offset: lands },
            { transform: "none", offset: 1 },
          ];
      wrap.animate(flight, { duration: D, easing: "linear", fill: "both" });
      const o = { duration: D, fill: "both" as const };
      // Its colour turns as it goes; one that waits takes it while the page closes into it, so it leaves already in it.
      const [turn, turned] = lift ? [0.3, lands] : leaves ? [leaves * 0.6, leaves] : [0, lands];
      for (const { layer, svg, d } of copies) {
        layer.animate([{ color: from.ink }, { color: from.ink, offset: turn }, { color: d.ink, offset: turned }, { color: d.ink }], o);
        svg.animate(
          [
            { transform: from.transform },
            { transform: from.transform, offset: off },
            { transform: d.transform, offset: lands },
            { transform: d.transform },
          ],
          o,
        );
      }
    },
  };
}

/**
 * A shelf's water: it floods from the click (the octopus's as ink), then
 * opens in the creature's own way — the seahorse's colours part like a
 * banner, the pearl opens a circle with nacre's sheen, the nautilus goes
 * chamber by chamber, a starfish grows from the middle, the two fish's
 * waters slide past each other, the octopus's ink clears.
 */
function flood(slug: ShelfSlug, point: XY, hole: XY, D: number): Part {
  const cover = D * COVERED;
  const open = D - cover;
  const water = div("vt-water");
  const R = reach(point);
  const plays: Array<() => void> = [];
  const circle = (r: number) => `circle(${r.toFixed(1)}px at ${point.x.toFixed(1)}px ${point.y.toFixed(1)}px)`;
  // Its leading edge, a line of the creature's colour just ahead of the water (some waters are as pale as the page
  // they cover); once the water has covered, the edge is off the screen, and goes.
  const edge = slug === "bach-khoa" ? null : div("vt-edge", { clipPath: circle(0) });
  const holder = div("vt-water-holder");
  holder.append(...(edge ? [edge] : []), water);
  // Nothing of it shows until it plays (the new page is captured first).
  water.style.clipPath = slug === "bach-khoa" ? "none" : circle(0);
  const clipCover = () => {
    const o = { duration: cover, easing: "cubic-bezier(.55,0,.35,1)", fill: "both" as const };
    water.animate([{ clipPath: circle(0) }, { clipPath: circle(R) }], o);
    edge?.animate([{ clipPath: circle(EDGE) }, { clipPath: circle(R + EDGE) }], o);
    edge?.animate([{ opacity: 1 }, { opacity: 1, offset: 0.98 }, { opacity: 0 }], { duration: cover, fill: "both" });
  };

  switch (slug) {
    case "gioi": {
      // Violet, white and green bands; once they cover, they part to either side like a banner in the wind.
      const n = 9;
      const colours = ["var(--gioi-violet)", "var(--gioi-white)", "var(--gioi-green)"];
      const bands = Array.from({ length: n }, (_, i) =>
        div("vt-band", { top: `${(100 * i) / n}%`, height: `${100 / n + 0.2}%`, background: colours[i % 3] }),
      );
      water.append(...bands);
      plays.push(clipCover, () =>
        bands.forEach((b, i) => {
          const side = i % 2 ? 1 : -1;
          const lag = Math.abs(i - (n - 1) / 2) * 32;
          b.animate([{ transform: "none" }, { transform: `translateX(${side * 104}%) skewX(${side * -10}deg)` }], {
            delay: cover + lag,
            duration: open - 4 * 32,
            easing: "cubic-bezier(.6,0,.25,1)",
            fill: "both",
          });
        }),
      );
      break;
    }
    case "van-hoc": {
      // Nacre, its sheen turning; it opens in a circle from the pearl, the sheen on the circle's rim.
      const R2 = reach(hole);
      water.classList.add("vt-nacre");
      water.style.setProperty("--vt-hx", `${hole.x}px`);
      water.style.setProperty("--vt-hy", `${hole.y}px`);
      const sheen = div("vt-sheen");
      const rim = div("vt-rim", {
        left: `${hole.x - R2}px`,
        top: `${hole.y - R2}px`,
        width: `${2 * R2}px`,
        height: `${2 * R2}px`,
        transform: "scale(0)",
      });
      water.append(sheen);
      holder.append(rim);
      const ease = "cubic-bezier(.5,0,.2,1)";
      plays.push(clipCover, () => {
        sheen.animate([{ transform: "rotate(0deg) scale(1.5)" }, { transform: "rotate(140deg) scale(1.5)" }], {
          duration: D,
          fill: "both",
        });
        water.animate([{ "--vt-hole": "0px" }, { "--vt-hole": `${R2}px` }], { delay: cover, duration: open, easing: ease, fill: "both" });
        rim.animate(
          [
            { transform: "scale(0)", opacity: 1 },
            { transform: "scale(1)", opacity: 0.85 },
          ],
          { delay: cover, duration: open, easing: ease, fill: "both" },
        );
        rim.animate([{ rotate: "0deg" }, { rotate: "200deg" }], { delay: cover, duration: open, fill: "both" });
      });
      break;
    }
    case "phi-hu-cau": {
      // The plate's paper, cut into a nautilus's chambers round the shell; they go one by one, along the spiral.
      const R2 = reach(hole) * 1.05;
      const svg = svgEl("svg", {
        class: "vt-chambers",
        width: innerWidth,
        height: innerHeight,
        viewBox: `0 0 ${innerWidth} ${innerHeight}`,
      });
      const per = 12;
      const turns = 3;
      const n = per * turns;
      const r0 = Math.max(10, R2 / 30);
      const g = Math.pow(R2 / r0, 1 / (n - per));
      const radius = (k: number) => (k < 0 ? 0 : k >= n - per ? R2 * 3 : r0 * Math.pow(g, k));
      const p = (r: number, a: number) => `${(hole.x + r * Math.cos(a)).toFixed(1)} ${(hole.y + r * Math.sin(a)).toFixed(1)}`;
      const chambers: SVGPathElement[] = [];
      for (let k = 0; k < n; k++) {
        const a0 = -Math.PI / 2 + (k * 2 * Math.PI) / per;
        const a1 = a0 + (2 * Math.PI) / per;
        const ro = radius(k);
        const ri = radius(k - per);
        const d =
          ri > 0
            ? `M${p(ri, a0)}L${p(ro, a0)}A${ro} ${ro} 0 0 1 ${p(ro, a1)}L${p(ri, a1)}A${ri} ${ri} 0 0 0 ${p(ri, a0)}Z`
            : `M${p(0, 0)}L${p(ro, a0)}A${ro} ${ro} 0 0 1 ${p(ro, a1)}Z`;
        const path = svgEl("path", { d });
        chambers.push(path);
        svg.append(path);
      }
      water.append(svg);
      plays.push(clipCover, () =>
        chambers.forEach((c, k) =>
          c.animate([{ opacity: 1 }, { opacity: 0 }], {
            delay: cover + (k * (open - 110)) / n,
            duration: 110,
            easing: "ease-in",
            fill: "both",
          }),
        ),
      );
      break;
    }
    case "thieu-nhi": {
      // The tide pool's water, a five-armed star opening in it from the middle, turning as it grows.
      const R2 = reach(hole);
      const svg = svgEl("svg", { class: "vt-pool", width: innerWidth, height: innerHeight, viewBox: `0 0 ${innerWidth} ${innerHeight}` });
      const id = `vt-star-${Date.now().toString(36)}`;
      const mask = svgEl("mask", { id, maskUnits: "userSpaceOnUse", x: 0, y: 0, width: innerWidth, height: innerHeight });
      mask.append(svgEl("rect", { width: innerWidth, height: innerHeight, fill: "#fff" }));
      const star = svgEl("path", { d: starPath(), fill: "#000" });
      star.style.transformOrigin = "0 0";
      mask.append(star);
      const defs = svgEl("defs");
      defs.append(mask);
      // The star's edge drawn in the creature's colour (the pool and the page under it are one yellow).
      const rim = svgEl("path", {
        d: starPath(),
        fill: "none",
        "stroke-width": EDGE,
        "stroke-linejoin": "round",
        "vector-effect": "non-scaling-stroke",
      });
      rim.style.stroke = "var(--shelf-mark)";
      rim.style.transformOrigin = "0 0";
      svg.append(defs, svgEl("rect", { width: innerWidth, height: innerHeight, fill: "var(--hero-bg)", mask: `url(#${id})` }), rim);
      water.append(svg);
      const at = (s: number, deg: number) => `translate(${hole.x}px, ${hole.y}px) rotate(${deg}deg) scale(${s})`;
      star.style.transform = rim.style.transform = at(0, -18);
      plays.push(clipCover, () => {
        const o = { delay: cover, duration: open, easing: "cubic-bezier(.55,0,.3,1)", fill: "both" as const };
        star.animate([{ transform: at(0, -18) }, { transform: at(R2 * 2.6, 36) }], o);
        rim.animate([{ transform: at(0, -18) }, { transform: at(R2 * 2.6, 36) }], o);
      });
      break;
    }
    case "song-ngu": {
      // Two waters side by side, split at the fish; they slide past each other, one up and one down.
      const seam = `${((hole.x / innerWidth) * 100).toFixed(2)}%`;
      const left = div("vt-half", { left: "0", width: seam, background: "var(--hero-bg)" });
      const right = div("vt-half", { left: seam, right: "0", background: "var(--hero-bg-2)" });
      water.append(left, right);
      plays.push(clipCover, () => {
        const o = { delay: cover, duration: open, easing: "cubic-bezier(.6,0,.25,1)", fill: "both" as const };
        left.animate([{ transform: "none" }, { transform: "translateY(-102%)" }], o);
        right.animate([{ transform: "none" }, { transform: "translateY(102%)" }], o);
      });
      break;
    }
    case "bach-khoa": {
      // Ink: puffs of it billow out round the click, one after another, the cloud under them spreading till it
      // covers (its start slow, so the puffs lead and the edge stays ragged); then it clears.
      water.classList.add("vt-ink");
      const blobs: HTMLElement[] = [];
      const rnd = seeded(7);
      const n = 11;
      for (let i = 0; i < n; i++) {
        const a = (i / (n - 1)) * Math.PI * 2 + rnd() * 0.7;
        const d = i === 0 ? 0 : (0.16 + rnd() * 0.32) * R;
        const size = i === 0 ? R * 2.12 : R * (0.5 + rnd() * 0.55);
        const x = point.x + Math.cos(a) * d;
        const y = point.y + Math.sin(a) * d;
        blobs.push(
          div("vt-blob", {
            left: `${x - size / 2}px`,
            top: `${y - size / 2}px`,
            width: `${size}px`,
            height: `${size}px`,
            transform: "scale(0)",
          }),
        );
      }
      water.append(...blobs);
      plays.push(() => {
        blobs.forEach((b, i) =>
          b.animate(
            [{ transform: "scale(0)" }, { transform: "scale(1)" }],
            i === 0
              ? { duration: cover, easing: "cubic-bezier(.6,0,.5,1)", fill: "both" }
              : { delay: (i - 1) * 16, duration: cover * 0.6, easing: "cubic-bezier(.2,.65,.3,1)", fill: "both" },
          ),
        );
        water.animate([{ opacity: 1 }, { opacity: 0 }], { delay: cover, duration: open, easing: "cubic-bezier(.4,0,.6,1)", fill: "both" });
      });
      break;
    }
    default:
      water.style.background = "var(--hero-bg)";
      plays.push(clipCover, () =>
        water.animate([{ opacity: 1 }, { opacity: 0 }], { delay: cover, duration: open, easing: "ease-in", fill: "both" }),
      );
  }
  return { el: holder, play: () => plays.forEach((p) => p()) };
}

/** A starfish (five round-ended arms) of radius 1 round the origin. */
function starPath(): string {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 ? 0.42 : 1;
    pts.push(`${(r * Math.cos(a)).toFixed(4)} ${(r * Math.sin(a)).toFixed(4)}`);
  }
  return `M${pts.join("L")}Z`;
}

/** A small repeatable random (the bubbles and the ink fall the same way each time). */
function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/**
 * The sea between the sand and the deep: from its surface (a wave) down
 * through teal to the night, then clear. Diving, it passes up the screen;
 * surfacing, down it. Bubbles rise through it either way.
 */
function sea(mode: "dive" | "surface", D: number): Part {
  const panel = div("vt-sea");
  const wave = svgEl("svg", { class: "vt-wave", viewBox: "0 0 1200 60", preserveAspectRatio: "none" });
  wave.append(svgEl("path", { d: "M0 60V30Q75 4 150 30T300 30T450 30T600 30T750 30T900 30T1050 30T1200 30V60Z" }));
  const bubbles: HTMLElement[] = [];
  const rnd = seeded(mode === "dive" ? 11 : 5);
  for (let i = 0; i < 22; i++) {
    const size = 5 + rnd() * 15;
    bubbles.push(div("vt-bubble", { left: `${4 + rnd() * 92}%`, top: `${12 + rnd() * 62}%`, width: `${size}px`, height: `${size}px` }));
  }
  panel.append(wave, ...bubbles);
  const down = mode === "surface";
  const vh = innerHeight;
  panel.style.transform = `translateY(${down ? -2 * vh : vh}px)`;
  return {
    el: panel,
    play: () => {
      panel.animate([{ transform: `translateY(${down ? -2 * vh : vh}px)` }, { transform: `translateY(${down ? vh : -2 * vh}px)` }], {
        duration: D,
        easing: "cubic-bezier(.5,0,.5,1)",
        fill: "both",
      });
      wave.animate([{ transform: "translateX(0)" }, { transform: "translateX(-25%)" }], { duration: D, fill: "both" });
      bubbles.forEach((b) => {
        const rise = (0.25 + rnd() * 0.5) * vh;
        const sway = (rnd() - 0.5) * 40;
        b.animate([{ transform: "translate(0, 0)" }, { transform: `translate(${sway}px, ${-rise}px)` }], {
          duration: D,
          easing: "cubic-bezier(.3,0,.6,1)",
          fill: "both",
        });
      });
    },
  };
}

/* ------------------------------------------------------------------ */
/* The coral, as masks                                                 */
/* ------------------------------------------------------------------ */

/**
 * The San Hô coral as mask images for globals.css: thin and thick strokes
 * (the branches thickening), and each a little bolder again for the coral-
 * coloured edge round them, drawn from the mark's own drawing (in a box of
 * ±1.3, so the strokes' ends fit).
 */
const CORAL_LINES = { "--vt-coral-a": 0.1, "--vt-coral-b": 0.24, "--vt-coral-c": 0.16, "--vt-coral-d": 0.3 } as const;
/** The bitmaps' size (px): the coral grows to several times this, where its branches are thick and quick. */
const CORAL_PX = 1024;

let coralBitmaps: Record<string, string> | null = null;
let coralVectors: Record<string, string> | null = null;

function coralMasks(): Record<string, string> {
  if (coralBitmaps) return coralBitmaps;
  if (coralVectors) return coralVectors;
  const shape = MOTIFS.coral;
  const svg = (width: number) => {
    const grow = (width - shape.width) / 2;
    const paths = shape.strokes.map((s) => `<path d="${s.d}"/>`).join("");
    const dots = shape.dots.map((d) => `<circle cx="${d.x}" cy="${d.y}" r="${(d.r + grow).toFixed(3)}"/>`).join("");
    const doc = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1.3 -1.3 2.6 2.6"><g fill="none" stroke="#000" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round">${paths}</g><g>${dots}</g></svg>`;
    return `url("data:image/svg+xml,${encodeURIComponent(doc)}")`;
  };
  coralVectors = Object.fromEntries(Object.entries(CORAL_LINES).map(([k, w]) => [k, svg(w)]));
  return coralVectors;
}

/**
 * Readies what the crossings draw, once the browser is idle (TransitionDriver
 * asks): the coral's masks as bitmaps. As SVG, a mask is drawn again at each
 * size the growing coral passes through, every frame, and the frames drop; a
 * bitmap is only scaled.
 */
export function prepareTransitions() {
  if (coralBitmaps || typeof document === "undefined" || typeof Path2D === "undefined") return;
  const shape = MOTIFS.coral;
  const draw = ([key, width]: [string, number]) =>
    new Promise<[string, string]>((resolve, reject) => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = CORAL_PX;
      const g = canvas.getContext("2d");
      if (!g) return reject(new Error("no 2d context"));
      g.scale(CORAL_PX / 2.6, CORAL_PX / 2.6);
      g.translate(1.3, 1.3);
      g.lineWidth = width;
      g.lineCap = "round";
      g.lineJoin = "round";
      for (const s of shape.strokes) g.stroke(new Path2D(s.d));
      const grow = (width - shape.width) / 2;
      for (const d of shape.dots) {
        g.beginPath();
        g.arc(d.x, d.y, d.r + grow, 0, Math.PI * 2);
        g.fill();
      }
      canvas.toBlob((blob) => (blob ? resolve([key, `url("${URL.createObjectURL(blob)}")`]) : reject(new Error("no blob"))), "image/png");
    });
  Promise.all(Object.entries(CORAL_LINES).map(draw)).then(
    (list) => {
      coralBitmaps = Object.fromEntries(list);
    },
    () => {},
  );
}
