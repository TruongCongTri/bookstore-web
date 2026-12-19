import * as THREE from "three";
import { hexToRgb } from "@/lib/color";
import type { BookDesign } from "@/lib/sanho/types";
import { shelfOrder } from "@/lib/shelf";
import { BookMaterial, bookGeometries } from "./bookMesh";
import { CanvasUploads } from "./canvasUpload";
import { coverColours, fitImage, freePicture, loadImage, scanCover, shade, sized, trimCover, type Picture, type RGB } from "./imageTools";
import { drawBack, drawBackCover, drawFlyleaf, drawPageEdges, drawPastedown, drawSpine, withHinge } from "./canvasTextures";
import { PageReader, type ReaderEvent } from "./pageReader";
import { guessQuality, refineQuality, type Quality } from "./quality";
import { readerFaces, type ReaderBook } from "./readerPages";
import { roomLight } from "./roomLightMap";
import { borrowGl, returnGl, type SharedGl } from "./sharedGl";

/* ------------------------------------------------------------------ */
/* Public types                                                        */
/* ------------------------------------------------------------------ */

export interface SceneBook {
  id: number;
  title: string;
  author: string | null;
  /** Centimetres. `exact` = width came from the product data, not the image. */
  dims: { w: number; h: number; t: number; exact: boolean };
  coverSm: string;
  coverLg: string;
  /** Photo of the back cover, when the store has one. */
  backSm: string | null;
  /** What the typeset back cover says when there is no photo. */
  blurb: string;
  isbn: string | null;
  price: string | null;
  publisher: string | null;
  /** The printed design (case, endpapers, artwork); empty = derive from the cover. */
  design: BookDesign;
}

/** Screen-space layout (CSS px) the 3D scene has to line up with. */
export interface SceneLayout {
  width: number;
  height: number;
  /** Top of the content area, below the nav and title strip. */
  top: number;
  /** Space kept free at the bottom for the bottom bar. */
  bottom: number;
  /** Vertical centre and height of a featured artwork panel at rest. */
  panelCenter: number;
  panelHeight: number;
  /** Scroll distance between two featured books. */
  step: number;
}

/** Resolves once the GPU has done all the work asked of it so far, without waiting on it (a fence, looked at between frames). */
function gpuCaughtUp(gl: WebGLRenderingContext | WebGL2RenderingContext): Promise<void> {
  if (!("fenceSync" in gl)) return Promise.resolve();
  const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  if (!sync) return Promise.resolve();
  gl.flush();
  return new Promise((resolve) => {
    const look = () => {
      const state = gl.clientWaitSync(sync, 0, 0);
      if (state === gl.TIMEOUT_EXPIRED) {
        window.setTimeout(look, 8);
        return;
      }
      gl.deleteSync(sync);
      resolve();
    };
    look();
  });
}

export interface SceneFrame {
  /** Featured progress in book units (intro offset included); reaches featuredCount at the shelf. */
  t: number;
  /** Where the scroll is heading, in the same units (a smooth scroll's target); `t` if not given. */
  aim?: number;
  /** Scroll speed, viewport heights per second. Fast scrolling turns the featured books quicker. */
  speed: number;
  dt: number;
  /** A book's detail page is (partly) showing. */
  detail?: SceneDetail | null;
  /** A featured book dropping back in from above (returning from its detail page): extra offset, 1 → 0. */
  dropIn?: { index: number; amount: number } | null;
  /** The cart page is showing (or coming, or going): its books stack up on its card. */
  cart?: SceneCart | null;
}

/** One line of the cart: a book and how many copies of it. */
export interface CartStackLine {
  index: number;
  qty: number;
}

/**
 * The cart page (Stripe Press's cart): the chosen books lie one on another,
 * spines to the reader, on the page's card; whatever was on screen slides
 * away to make room.
 */
export interface SceneCart {
  /** 0 = the page underneath, 1 = the cart: the books on screen slide away to the left as it rises. */
  mix: number;
  /** Build the stack (false while leaving: the stack slides away). */
  stack: boolean;
  /** The cart's lines, top of the stack first. */
  lines: CartStackLine[];
  /** The card the books stack on (CSS px in the viewport); w = 0 for none (phones). */
  card: { cx: number; cy: number; w: number; h: number };
  /** Book whose line the reader points at (in the summary or on the stack): it slides out of the pile. −1 for none. */
  hover: number;
}

/** One book on a detail page: where its artwork panel is on screen and how far it has been read. */
export interface DetailItem {
  index: number;
  /** Panel centre and size, CSS px in the viewport. */
  cx: number;
  cy: number;
  w: number;
  h: number;
  /** Panel offset from its docked place, in panel heights: < 0 still below (arriving), > 0 gone above (leaving). */
  o: number;
  /** How much of the copy beside it has been read (0..1): the book turns to face the reader. */
  read: number;
}

export interface SceneDetail {
  /** 0 = the home page, 1 = the detail page. The book that was opened blends between its two poses. */
  mix: number;
  /** The book that was opened from the tour or the shelf (−1 for none). */
  origin: number;
  /** The rest of the home page's books sink away by this much (0..1). */
  sink: number;
  items: DetailItem[];
  /** The book that was opened came from another page's shelf: it sets off from where it stood there (see `handOver`). */
  from?: CarriedBook | null;
}

/**
 * A book handed over by another page's scene (a shelf's page opening the
 * book's): its cover's centre and height, CSS px in this scene's canvas, and
 * how it was turned (a quaternion: x, y, z, w).
 */
export interface CarriedBook {
  cx: number;
  cy: number;
  h: number;
  quat: readonly [number, number, number, number];
}

export type SceneTheme = "morning" | "color" | "night";

/** Where a book is read (CSS px in the viewport): the open spread is fitted inside. */
export interface ReadRect {
  cx: number;
  cy: number;
  w: number;
  h: number;
}

/** What happens while a book is read, for the page's sounds and controls. */
/**
 * Đọc thử events (sounds, controls): the cover starts to open, lies down open;
 * starts to come back over, shuts; the book has gone back.
 */
export type SceneReaderEvent = ReaderEvent | { type: "opening" } | { type: "opened" } | { type: "closing" } | { type: "shut" } | { type: "closed" };

/** An edition the book page points at: the 3D book shows it (see `setFormatHover`). */
export type SceneEdition = "hardcover" | "paperback" | "ebook" | "audiobook";

interface Pose {
  pos: THREE.Vector3;
  quat: THREE.Quaternion;
  scale: number;
}

/** Critically damped spring state (value + velocity). */
interface Spring {
  v: number;
  vel: number;
}

/**
 * A hardcover, built from parts: two boards and a rounded spine make the
 * case, the page block sits inside with the boards overhanging it ("squares")
 * at the head, tail and fore-edge. Both boards hang on hinges at the spine,
 * so either can swing open. Endpapers in the book's colour: plain where they
 * are pasted inside the boards, printed with the San Hô mark on the free
 * leaf (the page block's first and last faces).
 */
interface Hardcover {
  front: THREE.Mesh;
  hinge: THREE.Group;
  back: THREE.Mesh;
  backHinge: THREE.Group;
  spine: THREE.Mesh;
  pages: THREE.Mesh;
}

interface Entry {
  book: SceneBook;
  index: number;
  /** Position in the shelf row, left to right. */
  slot: number;
  group: THREE.Group;
  parts: Hardcover;
  /** Every mesh of the book (picking, shadows). */
  meshes: THREE.Mesh[];
  /**
   * The whole book as one mesh, drawn in one call (see bookMesh.ts), and whether it is what shows: its parts are
   * drawn instead only while it lies open to be read or shows an edition's effect.
   */
  one: THREE.Mesh<THREE.BufferGeometry, BookMaterial>;
  inOne: boolean;
  cover: THREE.MeshStandardMaterial;
  spine: THREE.MeshStandardMaterial;
  back: THREE.MeshStandardMaterial;
  /** Cloth on the board edges, in the book's colour. */
  edge: THREE.MeshStandardMaterial;
  /** The same cloth round the front board, apart so it can bulge with the cover (audiobook). */
  frontEdge: THREE.MeshStandardMaterial;
  /** Inside both boards: the pastedown endpaper in the book's colour, the cover's turn-in round it. */
  endpaper: THREE.MeshStandardMaterial;
  /** The endpaper's colour and the case's cloth (CSS), for the reader's pages and the spine's inside. */
  paperCss: string;
  clothCss: string;
  /** Its colours, once read off the cover (for textures made later, when needed). */
  look: { page: RGB; paper: RGB; cloth: RGB; logo: RGB | null | undefined } | null;
  /** The textures only some books ever show, made when first needed: the board insides and printed endpaper (read), the back (turned round). */
  insides: boolean;
  backState: "none" | "wanted" | "loading" | "done";
  /** Free endpaper (first and last leaf), printed with the San Hô mark. */
  flyleaf: THREE.MeshStandardMaterial;
  /** This book's own page-edge materials when its design colours the edges (else the shared ones). */
  ownEdges: THREE.MeshStandardMaterial[];
  /** Front and back board opening angles (rad), sprung. */
  flap: Spring;
  flapBack: Spring;
  /** The book's turn about its own spine axis last frame (rad), and how fast it is turning (rad/s, smoothed). */
  turnAngle: number;
  omega: number;
  /** Current width in cm (may be corrected once the cover is measured). */
  w: number;
  /** The case as laid out: its boards' thickness and how far its spine bulges (see applySize, fitSpine). */
  caseBoard: number;
  spineBulge: number;
  /** Shelf: 0 = spine out, 1 = turned cover out. */
  yaw: Spring;
  /** Shelf: 0 = below the screen, 1 = standing in the row. */
  rise: Spring;
  /** Where its spine stands in the row now (glides when the row is filtered and closes up). */
  base: Spring;
  hover: number;
  /** Featured tour: smoothed turn away from the resting pose (0..1). */
  turn: number;
  /** Featured tour: 0 = arriving pose (from below), 1 = leaving pose (going up). */
  side: number;
  /** Detail page: the same two, for the book on its panel (and whether it is on one). */
  dturn: number;
  dside: number;
  onPanel: boolean;
  /** Editions: 0 = the hardcover, 1 = shown as a paperback (thin covers, flush, flat spine). */
  soft: Spring;
  /** Bumped whenever the parts are laid out anew (copies cloned for the cart must follow). */
  sizeStamp: number;
  /** Just put into the cart (+1: one turn round) or taken out (−1: one turn back, quicker): when, and the angle now. */
  cartSpin: { at: number; dir: 1 | -1 } | null;
  spinAngle: number;
  /** This book's share of the edition effects (hologram, sound waves, the paperback seam) and how far the waves push its front board. */
  fxU: { uFxHolo: { value: number }; uFxRadio: { value: number }; uFxSeam: { value: number }; uFxDisp: { value: number } };
  smallState: "idle" | "loading" | "done";
  largeState: "idle" | "loading" | "done";
  color: RGB | null;
}

/** One copy in the cart's stack, as the scene animates it (see CART_FALL_S). */
interface CartCopy {
  /** Steady per copy: its little turn and offset in the pile (a real pile is never quite square). */
  seed: number;
  /** Its place in the pile is kept while it waits to drop (the stack building as the cart opens); else it opens as it falls. */
  slot: boolean;
  /** When it began to drop in; null while it waits its turn (−Infinity: there already, no drop). */
  bornAt: number | null;
  /** Books lay above its place as it came: it drops in front of the pile and slides back into the gap. */
  tuck: boolean;
  /** How far it falls (world) and how long that takes. */
  fall: number;
  fallS: number;
  /** When it began to be taken out (it may be in the future: one copy after another), or null. */
  goneAt: number | null;
  /** Taken out from under other books: it slides out in front of the pile before it rises away. */
  out: boolean;
  /** Its height (world) as it left its place, and how far it rises to be gone (both set once it goes). */
  y0: number | null;
  lift: number;
}

/** One line of the cart's stack, as the scene animates it. */
interface CartLineState {
  index: number;
  /** Place in the cart, top of the stack first. */
  order: number;
  /** Its copies, top of the line first. */
  copies: CartCopy[];
  /** The cart is closing: the line slides away to the left (from then on). */
  goneAt: number | null;
  /** When it first could drop in (its textures are waited for, 2.5 s at most). */
  dueAt: number;
  /** Pulled out of the pile while pointed at (0..1). */
  pull: Spring;
}

/* ------------------------------------------------------------------ */
/* Constants                                                           */
/* ------------------------------------------------------------------ */

const FOV = 24;
const REF_HEIGHT = 21; // cm — typical novel height used to size the shelf
const SHELF_GAP = 0.95; // cm of air between spines
const FACE_GAP = 1.6; // extra cm of air around the cover-out book
const FACE_FORWARD = 7; // cm the cover-out book comes towards the camera
const SPINE_BACK = 1.8; // cm the other spines sit back from the row line
const HOVER_FORWARD = 1.4; // cm a hovered spine comes forward
const WALL_Z = -16;
const deg = Math.PI / 180;

/* Featured tour. One resting pose for every book; on the way in a book lies
   on its side with the spine up, on the way out it tips over the other way.
   The turn runs from 10% to 80% of a section on the way in (to 120% on the
   way out, so a leaving book lingers upright a little longer). */
const REST = new THREE.Quaternion().setFromEuler(new THREE.Euler(-28 * deg, 32 * deg, 12 * deg, "XYZ"));
const ROLL = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, 90 * deg));
const ARRIVE = ROLL.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 155 * deg, 0)));
const LEAVE = ROLL.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 75 * deg, 0)));
/* Detail page: as the copy beside it is read, the book turns from the resting
   pose to face the reader, upright with a little of its spine showing. */
const FACING = new THREE.Quaternion().setFromEuler(new THREE.Euler(-5 * deg, 20 * deg, 2 * deg, "XYZ"));
const TURN_START = 0.1;
const TURN_END_IN = 0.8;
const TURN_END_OUT = 1.2;
const TURN_START_MOBILE = 0.05;
const TURN_END_IN_MOBILE = 0.5;

/* Shelf. Spine out = turned a quarter towards the left; cover out = identity. */
const SPINE_OUT = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 90 * deg, 0));
const COVER_OUT = new THREE.Quaternion();
const YAW_TAU = 0.2; // s, exponential approach of each book's turn
const YAW_HELD = 0.12; // s, while the row is dragged
const ROW_SMOOTH = 0.26; // s, row glide
const ROW_DRAG_SMOOTH = 0.06;
const ROW_SPRING_DAMPING = 0.62; // bouncy only when the row is pinned at an end

/*
 * Hand-off from the tour to the shelf. As soon as the page is on its way down
 * past HAND_ENTER of the last scroll section (where the scroll would glide on
 * to the shelf) it plays out on its own clock — and back the other way once
 * the page is on its way up past HAND_LEAVE — so it takes its time however
 * fast the page is scrolled, and turns round if the scroll does. On its way
 * (0 → 1): the seed flies from the tour to its seat in the row (by SEAT_TO),
 * the row rises round the selected book, each book a little after the one
 * nearer the middle (RISE_FROM → RISE_TO), steps forward (from CLOSER_FROM)
 * and, once it stands (SETTLE_AT), the selected book turns out. Leaving,
 * backwards: the selected book turns back in first, the row steps back and
 * sinks, and the seed lifts out of its place and flies back. Meanwhile the
 * seed holds the middle of the screen over HANDOFF_SPAN of the section.
 */
const HANDOFF_SPAN = 0.68;
const HAND_ENTER = 0.18;
const HAND_LEAVE = 0.82;
const HAND_IN_S = 1.7;
const HAND_OUT_S = 1.4;
const SEAT_TO = 0.6;
const RISE_FROM = 0.14;
const RISE_TO = 0.66;
const CLOSER_FROM = 0.5;
const SETTLE_AT = 0.62;
/*
 * A chosen book far along the row (the seed's place off the screen): the seed
 * goes in and comes out in the middle instead. Coming, the hand-off waits at
 * HOLD_AT, the row up, while the row glides on to the chosen book, which then
 * turns out; leaving, once the chosen book has turned back in (LEAVE_GLIDE_AT)
 * the row glides back to the seed, and the hand-off waits at HOLD_AT for it.
 */
const HOLD_AT = 0.64;
const LEAVE_GLIDE_AT = 0.84;

/* Hardcover construction (cm). */
const BOARD = 0.22; // board thickness
const SQUARES = 0.28; // how far the boards overhang the page block
const HOLLOW = 0.14; // gap between the rounded spine and the page block
const MIN_THICKNESS = 1.0; // a case can't be thinner than its two boards and some pages
const RADIO_PUSH = 0.01; // how far the audiobook's sound waves push the cover out, × the book's height

/* Dragging the featured book (Stripe Press feel): rad per px, inertia, flap. */
const SPIN_PER_PX = 0.01125;
const SPIN_MOUSE = 0.75;
const SPIN_MAX_STEP = 0.42; // rad per frame
const SPIN_DECAY = 0.95; // per frame at 60 fps
const SPIN_PITCH_RETURN_S = 2;
const SPIN_PITCH_MAX = 0.7; // rad: tip it, but never lay it flat
/* Board flaps: rad of opening per rad/s of turn, the back board 1.5× (Stripe), a ~20° ceiling. */
const FLAP_GAIN = 0.0592;
const FLAP_BACK_MUL = 1.5;
const FLAP_MAX = 0.36;
const SHELF_FLAP_GAIN = 0.55; // books turning on the shelf flutter less

/*
 * The cart's stack. Each book lies on its back cover with the spine to the
 * reader and the head to the left; copies of one book lie on one another,
 * the cart's first line on top. Opening the cart, the books on screen slide
 * away to the left and, once the page has turned, the stack builds from the
 * bottom: one book after another drops in from above the card, falling
 * (tipped a little, its cover to the reader) onto the ones already there,
 * levelling out as it lands with a small bounce. A copy added later drops in
 * too — onto the top of the pile, or, when books lie above its place, in
 * front of the pile while a gap opens for it, sliding back into it. A copy
 * taken out rises away out of the top of the card (slid out in front first
 * if books lie on it) and the books above drop into its place. Leaving the
 * cart, the stack slides away to the left and the page's own books slide back.
 */
const CART_Q = new THREE.Quaternion()
  .setFromEuler(new THREE.Euler(0, 0, 90 * deg))
  .multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 90 * deg, 0)));
const CART_LEAD = 0.78; // s after opening before the first book drops (the page has turned, the old books have gone)
const CART_LEAD_LOADED = 0.2; // the same when the cart's own URL was loaded (nothing to turn: past the first heavy frames)
const CART_FALL_S = 0.6; // s a book takes to fall the card's height (the rest scaled as under gravity)
const CART_BOUNCE_S = 0.2; // s of the little bounce as a book lands
const CART_BOUNCE = 0.22; // its height, in the book's thickness
const CART_DROP_TIP = 11 * deg; // a falling book's tip (cover to the reader), levelling out as it lands
const CART_TUCK_S = 0.28; // s a copy dropped in front of the pile takes to slide back into its place
const CART_PULL_S = 0.2; // s a copy taken out from under others takes to slide out in front of the pile
const CART_LIFT_S = 0.5; // s a copy taken out takes to rise away out of the card (and its shadow with it)
const CART_CLOSE_S = 0.24; // s the books above take to drop into a copy's place once it is out
const CART_GONE_STAGGER = 0.07; // s between copies taken out together (top first)
const CART_OUT_S = 0.42; // s the stack takes to slide away when the cart closes
const CART_MAX_COPIES = 10;
const CART_FILL = 0.74; // the longest book spans this much of the card's width

/*
 * Đọc thử (Stripe Press's look-inside). The book comes to the reader, faces
 * them square on (tipped back a touch, as a book on a desk) and grows until
 * the open spread fills the reading area; the front board swings open and
 * comes down level with the back one, the spine unrolling flat beneath the
 * fold (as a hardcover lies open), and the first spread turns in. A warm
 * lamp follows the pointer over the pages. Up close (the magnifier) a page
 * is big enough to read, and the pointer moves the view over the spread.
 * Closing, the board comes down first, then the book goes back.
 */
const READ_Q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-5 * deg, 0, 0));
const READ_FORWARD = 6; // cm the open book comes towards the camera
const READ_FILL_H = 0.86; // of the reading area's height
const READ_FILL_W = 0.94; // of its width, for the open book
const READ_PAGE_PX = 900; // px a page is wide up close (its print readable)

/*
 * Shadows. One soft key light casts every book's shadow onto a backdrop
 * behind it. On the tour it comes from the upper left; on the shelf it moves
 * almost in front, a little above and to the left (as on Stripe Press), so
 * each spine drops its own shadow just below and to the right of it. A book
 * that comes forward (hovered, or turned cover-out) moves further from the
 * backdrop, so its shadow slides further down and right and softens.
 */
const SHADOW_OPACITY: Record<SceneTheme, number> = { morning: 0.24, color: 0.3, night: 0.55 };
const SHELF_SHADOW_OPACITY: Record<SceneTheme, number> = { morning: 0.3, color: 0.36, night: 0.58 };
const TOUR_LIGHT = new THREE.Vector3(-12, 26, 60);
const SHELF_LIGHT = new THREE.Vector3(-2.4, 3.5, 9.9).setLength(70);
/** Backdrop distance behind the row on the shelf (cm, about ¾ of a book's height). */
const SHELF_WALL_Z = -15;

/** Soft PCF for the shadow catchers: 16 rotated Vogel taps instead of three's 5 (smooth, wide penumbras). */
const CATCHER_GLSL = /* glsl */ `
#if defined( USE_SHADOWMAP ) && defined( SHADOWMAP_TYPE_PCF ) && NUM_DIR_LIGHT_SHADOWS > 0
#ifndef CATCHER_TAPS
#define CATCHER_TAPS 16
#endif
float catcherSoftShadow( sampler2DShadow shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord ) {
	shadowCoord.xyz /= shadowCoord.w;
	shadowCoord.z += shadowBias;
	bool inFrustum = shadowCoord.x >= 0.0 && shadowCoord.x <= 1.0 && shadowCoord.y >= 0.0 && shadowCoord.y <= 1.0;
	if ( ! inFrustum || shadowCoord.z > 1.0 ) return 1.0;
	float radius = shadowRadius / shadowMapSize.x;
	float phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2;
	// A quick look first, at the middle and four points round the filter's rim: where they agree (wholly lit, as
	// most of the backdrop is, or wholly in shadow) that is the answer, and the full filter runs only in penumbrae.
	float probe = texture( shadowMap, vec3( shadowCoord.xy, shadowCoord.z ) );
	for ( int i = 0; i < 4; i ++ ) {
		float a = phi + float( i ) * 1.5707963;
		probe += texture( shadowMap, vec3( shadowCoord.xy + vec2( cos( a ), sin( a ) ) * radius, shadowCoord.z ) );
	}
	if ( probe > 4.99 || probe < 0.01 ) return mix( 1.0, probe / 5.0, shadowIntensity );
	float lit = 0.0;
	for ( int i = 0; i < CATCHER_TAPS; i ++ ) {
		lit += texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( i, CATCHER_TAPS, phi ) * radius, shadowCoord.z ) );
	}
	return mix( 1.0, lit / float( CATCHER_TAPS ), shadowIntensity );
}
float catcherLit() {
	if ( ! receiveShadow ) return 1.0;
	DirectionalLightShadow catcherLight = directionalLightShadows[ 0 ];
	return catcherSoftShadow( directionalShadowMap[ 0 ], catcherLight.shadowMapSize, catcherLight.shadowIntensity, catcherLight.shadowBias, catcherLight.shadowRadius * uRadiusMul, vDirectionalShadowCoord[ 0 ] );
}
#else
float catcherLit() { return getShadowMask(); }
#endif
`;

/*
 * Editions on the 3D book (Stripe Press's book page): pointing at the e-book
 * row turns the book into a hologram (scanlines, a wave-shifted and
 * chromatically split cover, coarse grain, a pulsing glow, a blue tint);
 * pointing at the audiobook row sends sound waves (the cover clean, no static)
 * across the cover — rings from its top-right corner that push the board out
 * like a speaker cone and tilt the light across each crest. Values after
 * Stripe's tuned defaults; their rings are measured on a wrap-around cover
 * sheet whose front is 0.456 of its width, hence the squeeze across.
 */
const FX_COMMON = /* glsl */ `
uniform float uFxHolo;
uniform float uFxRadio;
uniform float uFxSeam;
uniform float uFxDisp;
uniform float uFxTime;
varying vec2 vFxUv;
float fxRing(vec2 uv) {
  vec2 q = vec2((uv.x - 1.0) * 0.456, uv.y - 1.0);
  float d = length(q);
  float rings = sin(d * 69.8 - uFxTime * 1.53 * 6.2831853) * 0.5 + 0.5;
  return rings * rings * (1.0 - smoothstep(0.0, 1.2, d));
}
`;
/* The front board (cover and the cloth round its edges) bulges with the waves:
   its outer vertices move out, the hinge stays put, the board stays closed. */
const FX_VERTEX = /* glsl */ `
vFxUv = uv;
#ifdef FX_BOARD
if (uFxRadio > 0.001 && position.z > 0.0) {
  vec2 fxFace = position.xy + 0.5;
  transformed.z += fxRing(fxFace) * uFxRadio * uFxDisp * smoothstep(0.0, 0.15, fxFace.x);
}
#endif
`;
const FX_FRAG_PARS = /* glsl */ `
uniform vec2 uFxMouse;
uniform float uFxBoost;
uniform float uFxWaveAmp;
uniform float uFxChromT;
`;
const FX_NORMAL = /* glsl */ `
#ifdef FX_COVER
if (uFxRadio > 0.001) {
  vec2 fxE = vec2(0.004, 0.0);
  vec2 fxGrad = vec2(
    (fxRing(vFxUv + fxE.xy) - fxRing(vFxUv - fxE.xy)) / 0.456,
    fxRing(vFxUv - fxE.yx) - fxRing(vFxUv + fxE.yx)
  ) / (2.0 * fxE.x);
  normal = normalize(normal - vec3(fxGrad * 0.09, 0.0) * uFxRadio);
}
#endif
`;
const FX_COLOR = /* glsl */ `
if (uFxHolo > 0.001) {
  float hI = uFxHolo;
  float fxShift = sin(vFxUv.y * 408.5 + uFxTime * 10.0) * 0.003 * hI * uFxWaveAmp
    + sin(vFxUv.y * 68.0 + uFxTime * 3.7) * 0.006 * hI * uFxWaveAmp;
  #ifdef USE_MAP
    vec2 fxUv = vMapUv + vec2(fxShift, 0.0);
    outgoingLight = mix(outgoingLight, texture2D(map, fxUv).rgb, 0.5 * hI);
    float fxChrom = sin(uFxTime * 1.3 + 2.1) * 0.6 + sin(uFxTime * 2.7) * 0.4;
    vec2 fxAb = (uFxMouse + vec2(fxChrom * 0.3, fxChrom * 0.2) * uFxChromT) * 0.0147 * hI;
    outgoingLight.r = mix(outgoingLight.r, texture2D(map, fxUv + fxAb).r, 0.3 * hI);
    outgoingLight.b = mix(outgoingLight.b, texture2D(map, fxUv - fxAb).b, 0.3 * hI);
  #endif
  outgoingLight += sin(vFxUv.y * 817.0 + uFxTime * 10.0) * 0.055 * hI;
  outgoingLight += sin(vFxUv.y * 136.2 + uFxTime * 6.1) * 0.0385 * hI;
  vec2 fxCell = floor(gl_FragCoord.xy / 4.0);
  float fxGrain = fract(sin(dot(fxCell, vec2(12.9898, 78.233)) + floor(uFxTime * 12.0)) * 43758.5453);
  outgoingLight += (fxGrain - 0.5) * 0.08 * hI;
  outgoingLight *= 1.0 + uFxBoost;
  outgoingLight += vec3(0.004, 0.015, 0.087) * hI;
}
#ifdef FX_COVER
if (uFxRadio > 0.001) {
  float fxWave = fxRing(vFxUv) * uFxRadio;
  outgoingLight += vec3(0.065, 0.064, 0.062) * fxWave * 2.0;
  outgoingLight *= 1.0 + fxWave * 0.35;
}
if (uFxSeam > 0.002 && uFxSeam < 0.998) {
  float fxBand = 1.0 - smoothstep(0.0, 0.035, abs(vFxUv.y - uFxSeam));
  outgoingLight = mix(outgoingLight, outgoingLight * 1.35 + vec3(0.05), fxBand);
}
#endif
`;

/** A box round the spine's half tube (which spans −1..0 across and ±1 deep), in the spine's own space: its shadow. */
const SPINE_BOX = new THREE.Matrix4().makeScale(1, 1, 2).setPosition(-0.5, 0, 0);

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const easeInOutQuad = (x: number) => (x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2);
const easeInOutCubic = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);
const easeInCubic = (x: number) => x * x * x;
const easeOutCubic = (x: number) => 1 - (1 - x) ** 3;
/** A steady pseudo-random number in [0, 1) for an integer (per-book jitter). */
const hash01 = (n: number) => {
  let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const X_AXIS = new THREE.Vector3(1, 0, 0);
const Y_AXIS = new THREE.Vector3(0, 1, 0);
const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a || 1), 0, 1);
  return t * t * (3 - 2 * t);
};
/** Smoothstep's gentler cousin: it eases in and out with no jolt in its speed either. */
const smootherstep = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a || 1), 0, 1);
  return t * t * t * (t * (6 * t - 15) + 10);
};

/** Unity-style SmoothDamp: critically damped, no overshoot. */
function damp(s: Spring, target: number, smoothTime: number, dt: number) {
  if (dt <= 0) return;
  const omega = 2 / Math.max(1e-4, smoothTime);
  const x = omega * dt;
  const exp = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const change = s.v - target;
  const temp = (s.vel + omega * change) * dt;
  s.vel = (s.vel - omega * temp) * exp;
  let out = target + (change + temp) * exp;
  if (target - s.v > 0 === out > target) {
    out = target;
    s.vel = 0;
  }
  s.v = out;
}

/** Damped spring that may overshoot a little (used when the row hits an end). */
function bounce(s: Spring, target: number, smoothTime: number, damping: number, dt: number) {
  const omega = 2 / smoothTime;
  const acc = -omega * omega * (s.v - target) - 2 * damping * omega * s.vel;
  s.vel += acc * dt;
  s.v += s.vel * dt;
}

const spring = (v = 0): Spring => ({ v, vel: 0 });

/**
 * A unit box drawn in as few calls as its materials allow: `faces[k]` lists
 * the BoxGeometry faces (0 +x, 1 −x, 2 +y, 3 −y, 4 +z, 5 −z) that material k
 * covers. Faces left out aren't drawn at all.
 */
function mergedBox(box: THREE.BoxGeometry, faces: number[][]): THREE.BufferGeometry {
  const src = box.index!;
  const index: number[] = [];
  const g = new THREE.BufferGeometry();
  for (const name of ["position", "normal", "uv"]) g.setAttribute(name, box.getAttribute(name));
  faces.forEach((list, material) => {
    const start = index.length;
    for (const f of list) {
      const { start: from, count } = box.groups[f];
      for (let i = from; i < from + count; i++) index.push(src.getX(i));
    }
    g.addGroup(start, index.length - start, material);
  });
  g.setIndex(index);
  g.computeBoundingSphere();
  return g;
}

/** "#rrggbb" for a colour. */
const hexOf = ({ r, g, b }: RGB) => `#${[r, g, b].map((c) => Math.round(clamp(c, 0, 255)).toString(16).padStart(2, "0")).join("")}`;

/* ------------------------------------------------------------------ */
/* Scene                                                               */
/* ------------------------------------------------------------------ */

export class BookScene {
  readonly renderer: THREE.WebGLRenderer;
  /** How much this device is asked to do (see quality.ts). */
  readonly quality: Quality;
  /** The pixel ratio drawn at now (the governor moves it within the tier's range). */
  private dpr = 1;
  /**
   * Dynamic resolution (see `govern`): when the last frame was drawn and
   * whether it was; frame gaps sampled while the scene animates; a step down
   * being judged (the typical gap before it and the ratio it came from); the
   * ratio that proved too much; good windows in a row; and whether stepping
   * down was found not to help (a display capped at 30 fps, a busy CPU).
   */
  private gov = { last: 0, drawn: false, samples: [] as number[], sum: 0, judging: false, before: 0, from: 0, ceiling: Infinity, good: 0, capped: false };
  /**
   * Books cast their shadows as plain boxes, all in one draw: one box round a
   * shut book, one a part round a book whose boards swing (a book's own parts
   * cast only while it lies open to be read, among its leaves' shadows). One
   * shadow draw for the whole shelf instead of a dozen per book. They are in
   * the shadow's picture only (a layer the key light's camera sees and the
   * scene's doesn't), drawn with `depth`.
   */
  private shadowBoxes: THREE.InstancedMesh;
  private depth = new THREE.MeshDepthMaterial({ side: THREE.BackSide });
  /** The room's light from all round (see roomLightMap.ts). */
  private room: THREE.WebGLCubeRenderTarget;
  /**
   * A shelf among a page's shelves: the renderer is one they share (see sharedGl.ts), and the frame drawn there is
   * copied to `screen`, this scene's own canvas in the page. Null for a scene with a context of its own (the home
   * stage's).
   */
  private gl: SharedGl | null = null;
  private screen: CanvasRenderingContext2D | null = null;
  /** Every canvas drawn here becomes a texture through this (see canvasUpload.ts). */
  private uploads: CanvasUploads;
  private boxLocal = new THREE.Matrix4();
  private boxWorld = new THREE.Matrix4();
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(FOV, 1, 1, 2000);
  private raycaster = new THREE.Raycaster();
  private key: THREE.DirectionalLight;
  /** Shadow catcher: the backdrop behind the books. */
  private wall: THREE.Mesh<THREE.PlaneGeometry, THREE.ShadowMaterial>;
  private wallSoft = { uRadiusMul: { value: 3.2 } };
  private theme: SceneTheme;
  private shelfLight = 0; // 0 = tour lighting, 1 = shelf lighting
  /**
   * A board: its four edges in one draw (they share the cloth), then its
   * outer and inner faces — three draws instead of six. Its materials:
   * [cloth, +z face, −z face].
   */
  private geometry = mergedBox(new THREE.BoxGeometry(1, 1, 1), [[0, 1, 2, 3], [4], [5]]);
  /** The same without its spine end: an open book's boards, whose spine ends lie under the fold. */
  private boardOpen = mergedBox(new THREE.BoxGeometry(1, 1, 1), [[0, 2, 3], [4], [5]]);
  /**
   * The page block: its fore-edge, its head and tail, its front and back
   * (the spine side lies inside the case, never seen). The back face (−z) is
   * mirrored left to right so one printed endpaper serves both ends: the mark
   * sits by the fore-edge on the first leaf and, mirrored, by the fore-edge on
   * the last. Materials: [fore-edge, head and tail, endpapers].
   */
  private pageGeometry = (() => {
    const g = new THREE.BoxGeometry(1, 1, 1);
    const uv = g.getAttribute("uv");
    const back = g.groups[5];
    const verts = new Set<number>();
    for (let i = back.start; i < back.start + back.count; i++) verts.add(g.index!.getX(i));
    for (const v of verts) uv.setX(v, 1 - uv.getX(v));
    return mergedBox(g, [[0], [2, 3], [4, 5]]);
  })();
  /** Half a tube (open, around −x): the rounded spine of the case. */
  private spineGeometry = new THREE.CylinderGeometry(1, 1, 1, 24, 1, true, Math.PI, Math.PI);
  /**
   * Every book's parts as one mesh, drawn in one call (see bookMesh.ts): shut, and with the page block's first and
   * last faces for a book whose boards swing.
   */
  private inOne = bookGeometries(this.geometry, this.spineGeometry, this.pageGeometry);
  /** The edition and reading shaders are on their way (see `warmParts`). */
  private partsWarm = false;
  private edgeV: THREE.MeshStandardMaterial;
  private edgeH: THREE.MeshStandardMaterial;
  private entries: Entry[] = [];
  private bySlot: Entry[] = [];
  /** The whole shelf, left to right (the row shows this, or a filtered part of it). */
  private fullOrder: number[] = [];
  private featuredCount: number;
  private seed: number;
  private layout: SceneLayout | null = null;
  private pxPerCm = 30;
  private baselineY = -10;
  private fitHeight = REF_HEIGHT;
  private camDist = 100;
  private visW = 60;
  private visH = 40;
  private mobile = false;
  /**
   * A white pixel: what each material a picture comes to wears from the start, so the shader it is made with is the
   * one it keeps (see `setMap`, `precompile`).
   */
  private blank = (() => {
    const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  })();
  private queue: number[] = [];
  private inFlight = 0;
  /**
   * A page that opens on the tour shows its featured books first, and the row is out of sight until the reader has
   * scrolled through them: its covers (some seventy, each downloaded, cropped and drawn onto a spine) wait, so the
   * page's first seconds go to what is on screen. They start once the first book has arrived and the page has had a
   * moment (later on a weak device or a slow connection; a reader saving data gets them on the way to the shelf),
   * at once when the reader is half-way through the tour or a view shows the row, and a book that is asked for
   * (`focus`, `prioritize`: `asked`) comes straight away.
   */
  private rowHeld = false;
  private rowTimer = 0;
  private asked = new Set<number>();
  /** Canvas work waiting for a turn (see `turn`); until when it waits anyway (see `hold`); a turn coming. */
  private turns: (() => void)[] = [];
  private holdUntil = 0;
  private turnComing = false;
  /** Hushed: the only book whose textures load meanwhile (see `hush`); -1 when all may. */
  private only = -1;
  private abort = new AbortController();
  private fonts: { serif: string; mono: string };
  private reduced: boolean;
  private hovered = -1;
  private disposed = false;
  private textureVersion = 0;
  private lastChecksum = NaN;
  private lastStatic = "";
  /** The first frame's shaders are compiled (see `precompile`): nothing is drawn before. */
  private compiled = false;
  private readyResolve: (() => void) | null = null;
  private onPalette?: (index: number, color: RGB) => void;
  /** Resolves once every featured book has its cover. */
  readonly ready: Promise<void>;

  /* Shelf state. */
  private sel: number;
  private rowBase: number[] = []; // per book: x of its spine in the closed row (seed at 0)
  private offset = spring(0); // row slide
  private offsetPrimed = false;
  /** The hand-off's progress (0 = the tour, 1 = the shelf), on its own clock, and where it is heading. */
  private hand = 0;
  private handGoal = 0;
  /** Where the page was heading last frame (0..1 through the last scroll section). */
  private lastAim = 0;
  /**
   * The book the row stands round: the selection — or the seed, while a
   * hand-off takes it in or out through the middle of the row (see HOLD_AT).
   */
  private centre = 0;
  /** This hand-off goes through the middle of the row. */
  private viaMiddle = false;
  /** The next glide is the hand-off's: it takes its time. */
  private glideSlow = false;
  /** How far the row has been called up (0..1): each book rises after it. */
  private gate = 0;
  private mass = spring(0); // total "cover-out" amount across the row (0..1)
  /** A search or filter matches nothing: the whole row sinks out of sight (0..1), and nothing stands out. */
  private empty = false;
  private emptySink = spring(0);
  private released = false;
  private settled = false;
  private turnSpeed = 0; // featured: how fast books turn (scroll-speed boost)
  private drag = { active: false, offset: 0, travel: 0, startSel: 0 };
  /** One-off "this row moves" nudge the first time the shelf settles. */
  private nudge: { start: number } | null = null;
  private nudged = false;
  private clock = 0;
  /** Normalised mouse position (−1..1) and the tilt it eases the books into. */
  private pointer = { x: 0, y: 0 };
  private tilt = { yaw: 0, pitch: 0 };
  private tiltQuat = new THREE.Quaternion();
  private tiltYaw = new THREE.Quaternion();
  /** Row length (cm), spine to spine. */
  private rowSpan = 0;
  /** A selection asked the row to glide over (minimum-jerk curve, see `render`). */
  private glideRequested = false;
  private glide: { target: number; e0: number; m0: number; T: number; elapsed: number } | null = null;
  /** Featured book being turned by hand: angles (rad), per-frame velocities, release time. */
  private spin = { index: -1, yaw: 0, pitch: 0, vyaw: 0, vpitch: 0, dragging: false, releasedAt: -1, lastYaw: 0, lastPitch: 0 };
  private spinQuat = new THREE.Quaternion();
  private spinEuler = new THREE.Euler(0, 0, 0, "YXZ");
  /** Edition effects: time-varying uniforms shared by every book's materials. */
  private fxShared = {
    uFxTime: { value: 0 },
    uFxMouse: { value: new THREE.Vector2() },
    uFxBoost: { value: 0 },
    uFxWaveAmp: { value: 1 },
    uFxChromT: { value: 0 },
  };
  /** Which edition is pointed at, for which book, and the effects' current strength. */
  private fx = { kind: null as SceneEdition | null, index: -1, onAt: 0, holo: 0, radio: 0, time: 0 };
  /** A finely divided board for the cover that the sound waves push out (swapped in while they play). */
  private frontFine = mergedBox(new THREE.BoxGeometry(1, 1, 1, 56, 120, 1), [[0, 1, 2, 3], [4], [5]]);
  /** Detail page: this frame's books on panels, by index, and how far the page has opened. */
  private detailItems = new Map<number, DetailItem>();
  private detailMix = 0;
  private detPose: Pose = { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), scale: 1 };
  private restQuat = new THREE.Quaternion();
  /** This frame's opened book was handed over by another page (it comes on to its panel as it stood there). */
  private carried = false;
  /** A book left out of the frame (the shelf pictured without it, see `handOver`); −1 for none. */
  private leaveOut = -1;
  private carryVec = new THREE.Vector3();
  /** The frame last drawn (`handOver` draws it again). */
  private lastFrame: SceneFrame = { t: 0, speed: 0, dt: 0 };
  /**
   * Cart page: whether a stack is up, when it opened, its pan and scale, when the next book may drop and the last
   * copy's seed; its lines; clones for extra copies; this frame's poses; the line pointed at, where it lies (world).
   */
  private cartState = { open: false, openedAt: 0, mix: 0, pan: spring(0), scale: spring(0), nextDropAt: 0, seed: 0 };
  private cartLines = new Map<number, CartLineState>();
  private cartHoverBox = { index: -1, min: new THREE.Vector3(), max: new THREE.Vector3() };
  private boxCorner = new THREE.Vector3();
  private boxMatrix = new THREE.Matrix4();
  private boxMin = new THREE.Vector3();
  private boxMax = new THREE.Vector3();
  private cartClones = new Map<number, { stamp: number; groups: THREE.Group[] }>();
  private cartPoses = new Map<number, Pose[]>();
  private cartPool: Pose[] = [];
  private cartTip = new THREE.Quaternion();
  /**
   * Đọc thử: the book being read (−1 none), how far it has come (mix) and
   * opened, where, the spread it turns in to (−1 once there), and up close:
   * how far, and over which part of the spread (0..1 across and down; the
   * pointer's place in the reading area, followed smoothly).
   */
  private read = {
    index: -1,
    mix: spring(0),
    open: spring(0),
    closing: false,
    sinkOthers: false,
    start: 1,
    rect: { cx: 0, cy: 0, w: 0, h: 0 } as ReadRect,
    zoom: spring(0),
    zoomOn: false,
    pan: { u: 0.27, v: 0.1 },
    panGoal: { u: 0.27, v: 0.1 },
  };
  private reader: PageReader;
  private readPose: Pose = { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), scale: 1 };
  /** A warm reading lamp over the open pages, following the pointer. */
  private lamp: THREE.SpotLight;
  private hemi: THREE.HemisphereLight;
  /** The sky light's strength (stronger where there is no studio-room light, see the constructor). */
  private hemiBase = 1.15;
  private lampAim = new THREE.Vector3();
  private onReader?: (e: SceneReaderEvent) => void;
  private plane = new THREE.Plane();
  private hitPoint = new THREE.Vector3();
  private anchor = new THREE.Vector3();

  private cartYaw = new THREE.Quaternion();

  constructor(
    canvas: HTMLCanvasElement,
    books: SceneBook[],
    featuredCount: number,
    opts: {
      serif: string;
      mono: string;
      reducedMotion: boolean;
      theme: SceneTheme;
      /** Called with each book's own colour once its cover has loaded. */
      onPalette?: (index: number, color: RGB) => void;
      /** Đọc thử: pages turning, the book opening and closing (sounds, controls). */
      onReader?: (e: SceneReaderEvent) => void;
      /** A book carried in from another page's shelf: only its textures load until it has landed (see `hush`). */
      carried?: number;
      /** One of a page's shelves: drawn by the renderer they share (see sharedGl.ts), onto `canvas` as a picture. */
      shared?: boolean;
    },
  ) {
    this.featuredCount = featuredCount;
    this.fonts = { serif: opts.serif, mono: opts.mono };
    this.reduced = opts.reducedMotion;
    this.only = opts.carried ?? -1;
    this.onPalette = opts.onPalette;
    this.onReader = opts.onReader;
    this.reader = new PageReader(
      (e) => this.onReader?.(e),
      () => (this.lastStatic = ""),
    );
    const pictures = new Promise<void>((r) => (this.readyResolve = r));

    // What the device can take: a first guess makes the context (anti-aliasing), its GPU's name settles the rest
    // (pixel ratio, shadows, texture sizes); frame times then fine-tune the pixel ratio as it runs.
    const first = guessQuality();
    if (opts.shared) {
      this.gl = borrowGl(first);
      this.screen = canvas.getContext("2d");
      this.renderer = this.gl.renderer;
    } else this.renderer = new THREE.WebGLRenderer({ canvas, antialias: first.antialias, alpha: true, powerPreference: first.powerPreference });
    this.quality = refineQuality(first, this.renderer.getContext());
    this.uploads = this.reader.uploads = new CanvasUploads(this.renderer);
    // (Shared: the ratio the shelves before this one settled on.)
    if (this.gl) this.dpr = this.gl.dpr ||= this.quality.maxDpr;
    else this.dpr = this.quality.maxDpr;
    this.reader.pageWidth = this.quality.page;
    if (!this.gl) this.renderer.setPixelRatio(this.dpr);
    // A context lost to memory pressure (phones, backgrounded tabs) comes back on its own (three re-uploads); draw again then.
    this.renderer.domElement.addEventListener("webglcontextrestored", this.onRestored);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.shadowMap.enabled = true;
    // Plain PCF: the catchers do their own wide, 16-tap soft filtering (see CATCHER_GLSL).
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.theme = opts.theme;

    // Light from a small studio room (soft reflections, fuller shading), ready-made.
    this.room = this.gl ? this.gl.room : roomLight(this.renderer);
    this.scene.environment = this.room.texture;
    this.scene.environmentIntensity = 0.55;

    this.hemi = new THREE.HemisphereLight(0xffffff, 0xd6cfbf, this.hemiBase);
    this.scene.add(this.hemi);
    this.key = new THREE.DirectionalLight(0xfffaf0, 1.75);
    this.key.position.copy(TOUR_LIGHT);
    this.key.target.position.set(0, 0, WALL_Z);
    this.key.castShadow = true;
    const shadowSize = this.quality.shadowMap;
    this.key.shadow.mapSize.set(shadowSize, shadowSize);
    this.key.shadow.radius = (6 * shadowSize) / 2048;
    this.key.shadow.bias = -0.0006;
    this.key.shadow.normalBias = 0.02;
    this.key.shadow.camera.near = 10;
    this.key.shadow.camera.far = 200;
    this.scene.add(this.key, this.key.target);
    this.lamp = new THREE.SpotLight(0xffe2b6, 0, 0, 0.24, 1, 0);
    this.scene.add(this.lamp, this.lamp.target);

    // Shadows in the deep sea's near-black: darker than every theme's page (the night sea's too), cool on the sand.
    this.wall = this.makeCatcher(new THREE.PlaneGeometry(800, 500), 0x06141a, SHADOW_OPACITY[opts.theme], this.wallSoft);
    this.wall.position.z = WALL_Z;
    // Drawn into the shadow map only (layer 1: the key light's camera looks at it too, the scene's camera doesn't).
    // Room for a box a part of every book.
    this.shadowBoxes = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), books.length * 4);
    this.shadowBoxes.castShadow = true;
    this.shadowBoxes.frustumCulled = false;
    this.shadowBoxes.count = 0;
    this.shadowBoxes.layers.set(1);
    this.shadowBoxes.customDepthMaterial = this.depth;
    this.key.shadow.camera.layers.enable(1);
    this.scene.add(this.shadowBoxes);

    const anisotropy = Math.min(this.quality.anisotropy, this.renderer.capabilities.getMaxAnisotropy());
    const edgeTex = (vertical: boolean) => this.uploads.make(drawPageEdges(vertical), anisotropy);
    this.edgeV = new THREE.MeshStandardMaterial({ map: edgeTex(true), roughness: 0.95 });
    this.edgeH = new THREE.MeshStandardMaterial({ map: edgeTex(false), roughness: 0.95 });

    const { order, slotOf, seed } = shelfOrder(books.length, featuredCount);
    this.seed = seed;
    this.sel = this.centre = seed;
    books.forEach((book, index) => this.entries.push(this.createEntry(book, index, slotOf[index])));
    this.fullOrder = order;
    this.rowBase = this.entries.map(() => 0);
    this.layRow(order);
    for (const e of this.entries) e.base.v = this.rowBase[e.index];

    // No tour: the row starts assembled and settled.
    if (featuredCount === 0) {
      this.released = this.settled = true;
      this.hand = this.handGoal = this.gate = this.mass.v = 1;
      for (const e of this.entries) e.rise.v = 1;
      this.entries[seed].yaw.v = 1;
    }

    // Featured covers first, then outwards from the seed along the row.
    const seedSlot = slotOf[seed];
    this.queue = this.entries
      .map((e) => e.index)
      .sort((a, b) => {
        const fa = a < featuredCount ? -1 : 0;
        const fb = b < featuredCount ? -1 : 0;
        if (fa !== fb) return fa - fb;
        return Math.abs(slotOf[a] - seedSlot) - Math.abs(slotOf[b] - seedSlot);
      });
    this.ready = Promise.all([pictures, this.precompile()]).then(() => undefined);
    this.rowHeld = featuredCount > 0 && this.only < 0;
    if (this.rowHeld) {
      const net = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
      const slow = this.quality.tier === "low" || /2g|3g/.test(net?.effectiveType ?? "");
      // (After the first book's arrival, which holds the canvas work back for two seconds: see `hold`.)
      if (!net?.saveData) void this.ready.then(() => (this.rowTimer = window.setTimeout(() => this.wantRow(), slow ? 7000 : 2600)));
    }
    this.pump();
  }

  /** The row's covers may load now (see `rowHeld`). */
  private wantRow() {
    if (!this.rowHeld) return;
    this.rowHeld = false;
    window.clearTimeout(this.rowTimer);
    this.pump();
  }

  /**
   * The scene's shaders, compiled while the first pictures load (side by side, where the browser can) rather than in
   * the frames that first draw them. A first frame needs three: a book's (every book's is the same, see bookMesh.ts),
   * the shadow catcher's, and the one that draws the shadows' boxes. Then, once the GPU has caught up, each is asked
   * for its inputs: the first such question waits for everything queued before it, and asked in a scene's first
   * frame (by the shadow catcher, drawn last) that is every book's upload and drawing — a tenth of a second on a
   * laptop, each time a shelf comes into view. Should any of it fail, they compile as they are first drawn.
   *
   * No frame is drawn meanwhile (`compiled`, see `render`): the page's loop asks for frames from the start, and one
   * that drew a book before its shader was ready waited for it — a fifth of a second of the page's time on a laptop,
   * as the page starts.
   */
  private async precompile() {
    const first: THREE.Object3D[] = [this.wall];
    if (this.entries[0]) first.push(this.entries[0].one);
    // (Drawn in the end whatever becomes of them: a compile that never reports must not leave the canvas empty.)
    const anyway = window.setTimeout(() => (this.compiled = true), 6000);
    await this.compile(first, () => this.compileShadows());
    window.clearTimeout(anyway);
    this.compiled = true;
  }

  /**
   * The shadows' shader as the shadow's own pass will ask for it: drawn into a picture that isn't the screen (no
   * tone mapping, no output colours), for a mesh drawn many times over.
   */
  private compileShadows() {
    const probe = new THREE.InstancedMesh(this.shadowBoxes.geometry, this.depth, 1);
    const off = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
    const screen = this.renderer.getRenderTarget();
    this.renderer.setRenderTarget(off);
    const compiled = this.renderer.compileAsync(probe, this.camera, this.scene);
    this.renderer.setRenderTarget(screen);
    return compiled.finally(() => {
      probe.dispose();
      off.dispose();
    });
  }

  /** Compiles these objects' shaders without holding up a frame (see `precompile`), and `more` alongside them. */
  private async compile(objects: THREE.Object3D[], more?: () => Promise<unknown>) {
    try {
      const all: Promise<unknown>[] = objects.map((o) => this.renderer.compileAsync(o, this.camera, this.scene));
      if (more) all.push(more());
      await Promise.all(all);
      await gpuCaughtUp(this.renderer.getContext());
      if (this.disposed) return;
      const asked = new Set<THREE.Material>(more ? [this.depth] : []);
      for (const object of objects) {
        object.traverse((o) => {
          const mats = (o as THREE.Mesh).material;
          for (const mat of Array.isArray(mats) ? mats : mats ? [mats] : []) asked.add(mat);
        });
      }
      for (const mat of asked) {
        const { currentProgram } = this.renderer.properties.get(mat) as { currentProgram?: { getUniforms(): unknown } };
        currentProgram?.getUniforms();
      }
    } catch {
      /* drawn as they come */
    }
  }

  /**
   * A book's parts have shaders of their own (the editions' effects, the open book's): wanted only on a book's page,
   * so compiled when one first shows, a part at a time between frames, and none of it held against the scene's start.
   */
  private async warmParts() {
    if (this.partsWarm || !this.entries[0]) return;
    this.partsWarm = true;
    for (const mesh of this.entries[0].meshes) {
      await new Promise<void>((resolve) => window.setTimeout(resolve, 60));
      if (this.disposed) return;
      await this.compile([mesh]);
    }
  }

  /* ---------------------------- setup ----------------------------- */

  /** A shadow-only surface with the soft filter (as many taps as the device's tier allows). */
  private makeCatcher(geometry: THREE.PlaneGeometry, color: number, opacity: number, soft: { uRadiusMul: { value: number } }) {
    const material = new THREE.ShadowMaterial({ color, opacity, transparent: true, depthWrite: false });
    material.defines = { CATCHER_TAPS: this.quality.shadowTaps };
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, soft);
      shader.fragmentShader = shader.fragmentShader
        .replace("uniform float opacity;", "uniform float opacity;\nuniform float uRadiusMul;")
        .replace("#include <shadowmask_pars_fragment>", `#include <shadowmask_pars_fragment>\n${CATCHER_GLSL}`)
        .replace("opacity * ( 1.0 - getShadowMask() )", "opacity * ( 1.0 - catcherLit() )");
    };
    material.customProgramCacheKey = () => "soft-catcher";
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    mesh.renderOrder = -1;
    this.scene.add(mesh);
    return mesh;
  }

  /**
   * Teach a book material the edition effects. "cover": the front, which also
   * carries the sound waves' light and the paperback seam; "board": the cloth
   * round the front board's edges, which bulges with the cover.
   */
  private withEditions(mat: THREE.MeshStandardMaterial, own: Entry["fxU"], part: "cover" | "board" | "plain") {
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.fxShared, own);
      const define = part === "cover" ? "#define FX_COVER\n#define FX_BOARD\n" : part === "board" ? "#define FX_BOARD\n" : "";
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", `${define}#include <common>\n${FX_COMMON}`)
        .replace("#include <begin_vertex>", `#include <begin_vertex>\n${FX_VERTEX}`);
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", `${define}#include <common>\n${FX_COMMON}\n${FX_FRAG_PARS}`)
        .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>\n${FX_NORMAL}`)
        .replace("#include <opaque_fragment>", `${FX_COLOR}\n#include <opaque_fragment>`);
    };
    mat.customProgramCacheKey = () => `book-editions-${part}`;
  }

  /**
   * Show an edition on book `index` (the book page's rows): "paperback"
   * thins it into a paperback, "ebook" a hologram, "audiobook" sound waves;
   * null or "hardcover" is the book as it is.
   */
  setFormatHover(kind: SceneEdition | null, index: number) {
    if (kind === this.fx.kind && index === this.fx.index) return;
    this.fx.kind = kind;
    this.fx.index = index;
    // As on Stripe Press, a passing pointer doesn't set it off: 50 ms first.
    this.fx.onAt = this.clock + 0.05;
  }

  /**
   * A book put into the cart turns once round on the spot (0.9 s); taken out,
   * it turns once back, quicker (0.45 s) — as on Stripe Press.
   */
  cartSpin(index: number, dir: 1 | -1) {
    const e = this.entries[index];
    if (!e || this.reduced) return;
    this.ensureBack(e);
    e.cartSpin = { at: this.clock, dir };
  }

  /**
   * Where book `index` shows on the canvas (CSS px from its top left), as
   * last drawn: the box round its case. Null when it isn't showing.
   */
  bookRect(index: number): { x: number; y: number; w: number; h: number } | null {
    const e = this.entries[index];
    if (!e || !this.layout || !e.group.visible) return null;
    const g = e.group;
    const T = this.caseThickness(e);
    const bulge = e.spineBulge;
    this.boxMin.set(-e.w / 2 - bulge, -e.book.dims.h / 2, -T / 2);
    this.boxMax.set(e.w / 2, e.book.dims.h / 2, T / 2);
    return this.projectBox(this.boxMin, this.boxMax, this.boxMatrix.compose(g.position, g.quaternion, g.scale));
  }

  /**
   * Where the cart's line of book `index` lies on the canvas (CSS px): its
   * copies resting in the pile, standing out of it as it is pointed at. Null
   * unless it is the line pointed at (SceneCart.hover) and lies in the pile.
   */
  cartLineRect(index: number): { x: number; y: number; w: number; h: number } | null {
    const B = this.cartHoverBox;
    if (B.index !== index || index < 0 || !this.layout || !this.cartState.open) return null;
    return this.projectBox(B.min, B.max, null);
  }

  /** Book `index`'s front cover as the scene has it (the canvas its texture was made from), or null before it loads. */
  coverPicture(index: number): HTMLCanvasElement | null {
    const map = this.entries[index]?.cover.map;
    return map ? this.uploads.canvasOf(map) : null;
  }

  /** A box's corners (taken through `m`, if given), as seen: the rectangle round them on the canvas, CSS px. */
  private projectBox(min: THREE.Vector3, max: THREE.Vector3, m: THREE.Matrix4 | null) {
    const L = this.layout!;
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (let i = 0; i < 8; i++) {
      const v = this.boxCorner.set(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z);
      if (m) v.applyMatrix4(m);
      v.project(this.camera);
      const px = ((v.x + 1) / 2) * L.width;
      const py = ((1 - v.y) / 2) * L.height;
      x0 = Math.min(x0, px);
      x1 = Math.max(x1, px);
      y0 = Math.min(y0, py);
      y1 = Math.max(y1, py);
    }
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }

  private createEntry(book: SceneBook, index: number, slot: number): Entry {
    const placeholder = new THREE.Color(0xd9d4c7);
    const map = this.blank;
    const cover = new THREE.MeshStandardMaterial({ map, color: placeholder, roughness: 0.6, metalness: 0 });
    const spine = new THREE.MeshStandardMaterial({ map, color: placeholder, roughness: 0.55, metalness: 0 });
    const back = new THREE.MeshStandardMaterial({ map, color: placeholder, roughness: 0.75, metalness: 0 });
    const edge = new THREE.MeshStandardMaterial({ color: placeholder, roughness: 0.8, metalness: 0 });
    const frontEdge = new THREE.MeshStandardMaterial({ color: placeholder, roughness: 0.8, metalness: 0 });
    const endpaper = new THREE.MeshStandardMaterial({ map, color: 0xe9e2d2, roughness: 0.88, metalness: 0 });
    const flyleaf = new THREE.MeshStandardMaterial({ map, color: 0xe9e2d2, roughness: 0.88, metalness: 0 });
    const fxU = { uFxHolo: { value: 0 }, uFxRadio: { value: 0 }, uFxSeam: { value: 0 }, uFxDisp: { value: 0 } };
    this.withEditions(cover, fxU, "cover");
    this.withEditions(frontEdge, fxU, "board");
    for (const m of [spine, back, edge]) this.withEditions(m, fxU, "plain");
    // Coloured (e.g. sprayed) page edges tint the shared edge texture.
    const ownEdges = book.design.pageEdges
      ? [this.edgeV, this.edgeH].map((m) => {
          const tinted = m.clone();
          tinted.color.set(book.design.pageEdges!); // CSS hex is sRGB; three converts it
          return tinted;
        })
      : [];
    const [edgeV, edgeH] = ownEdges.length ? ownEdges : [this.edgeV, this.edgeH];

    // Boards: [edges, +z, −z] (the front's outside is +z, the back's −z); the block: [fore-edge, head and tail, endpapers].
    const front = new THREE.Mesh(this.geometry, [frontEdge, cover, endpaper]);
    const back_ = new THREE.Mesh(this.geometry, [edge, endpaper, back]);
    const spineMesh = new THREE.Mesh(this.spineGeometry, spine);
    const pages = new THREE.Mesh(this.pageGeometry, [edgeV, edgeH, flyleaf]);
    // Both boards turn on hinges at the spine.
    const hinge = new THREE.Group();
    hinge.add(front);
    const backHinge = new THREE.Group();
    backHinge.add(back_);
    const meshes = [front, back_, spineMesh, pages];
    for (const m of meshes) m.userData.index = index;
    // The book in one draw (see bookMesh.ts): what shows, unless it is being read or shows an edition.
    const parts = { front, hinge, back: back_, backHinge, spine: spineMesh, pages };
    const one = new THREE.Mesh(
      this.inOne.shut,
      new BookMaterial({ cover, spine, back, pastedown: endpaper, flyleaf, foreEdge: edgeV, headTail: edgeH, cloth: edge }, parts),
    );
    // (Its vertices are moved by its material: culled and pointed at by its parts, not by what its geometry says.)
    one.frustumCulled = false;
    one.raycast = () => {};
    one.onBeforeRender = () => one.material.sync();
    for (const part of [hinge, backHinge, spineMesh, pages]) part.visible = false;
    const group = new THREE.Group();
    group.add(hinge, backHinge, spineMesh, pages, one);
    group.visible = false;
    this.scene.add(group);
    const entry: Entry = {
      book,
      index,
      slot,
      group,
      parts,
      meshes,
      one,
      inOne: true,
      cover,
      spine,
      back,
      edge,
      frontEdge,
      endpaper,
      paperCss: "#e9e2d2",
      clothCss: "#8a8274",
      look: null,
      insides: false,
      backState: "none",
      flyleaf,
      ownEdges,
      flap: spring(0),
      flapBack: spring(0),
      turnAngle: Number.NaN,
      omega: 0,
      w: book.dims.w,
      caseBoard: BOARD,
      spineBulge: 0.2,
      yaw: spring(0),
      rise: spring(0),
      base: spring(0),
      hover: 0,
      turn: 1,
      side: 0,
      dturn: 0,
      dside: 0,
      onPanel: false,
      soft: spring(0),
      sizeStamp: 0,
      cartSpin: null,
      spinAngle: 0,
      fxU,
      smallState: "idle",
      largeState: "idle",
      color: null,
    };
    this.applySize(entry);
    return entry;
  }

  /** Thickness of the case (a hardcover can't be thinner than its boards and a few pages). */
  private caseThickness(e: Entry) {
    return Math.max(MIN_THICKNESS, e.book.dims.t);
  }

  /** Lay the parts out for the book's size: case W × H × T, page block inset by the squares. */
  private applySize(e: Entry) {
    const W = e.w;
    const H = e.book.dims.h;
    // Shown as a paperback (p → 1): card covers instead of boards, flush with
    // the pages (no squares), a flat spine, a little slimmer overall.
    const p = e.soft.v;
    const board = lerp(BOARD, 0.05, p);
    const squares = lerp(SQUARES, 0.02, p);
    const hollow = lerp(HOLLOW, 0.01, p);
    const T = this.caseThickness(e) * lerp(1, 0.9, p);
    const { front, hinge, back, backHinge, pages } = e.parts;
    const bulge = lerp(clamp(0.2 * T, 0.12, 0.5), 0.03, p);
    hinge.position.set(-W / 2, 0, T / 2 - board / 2);
    front.position.set(W / 2, 0, 0);
    front.scale.set(W, H, board);
    backHinge.position.set(-W / 2, 0, -T / 2 + board / 2);
    back.position.set(W / 2, 0, 0);
    back.scale.set(W, H, board);
    // Rounded spine: half a tube from the back board to the front board, bulging out by `bulge`.
    e.caseBoard = board;
    e.spineBulge = bulge;
    this.fitSpine(e);
    const pw = W - squares - hollow;
    pages.position.set(-W / 2 + hollow + pw / 2, 0, 0);
    pages.scale.set(pw, H - 2 * squares, T - 2 * board - 0.02);
    // The sound waves' push, in the board's own units (its depth is scaled to `board`).
    e.fxU.uFxDisp.value = (RADIO_PUSH * H) / board;
    e.sizeStamp++;
  }

  /* --------------------------- textures ---------------------------- */

  private pump() {
    while (this.inFlight < 6 && this.queue.length && !this.disposed) {
      // Hushed: that book only; the rest keep their places. The row held back: the tour's books and those asked for.
      const k =
        this.only >= 0
          ? this.queue.indexOf(this.only)
          : this.rowHeld
            ? this.queue.findIndex((i) => i < this.featuredCount || this.asked.has(i))
            : 0;
      if (k < 0) return;
      const i = this.queue.splice(k, 1)[0];
      const e = this.entries[i];
      if (e.smallState !== "idle") continue;
      this.inFlight++;
      this.loadSmall(e)
        .catch(() => {})
        .finally(() => {
          this.inFlight--;
          this.checkReady();
          this.pump();
        });
    }
  }

  private checkReady() {
    if (!this.readyResolve) return;
    // `done` is also set when an image fails, so a broken cover can't block the intro.
    if (this.entries.slice(0, Math.max(1, this.featuredCount)).every((e) => e.smallState === "done")) {
      this.readyResolve();
      this.readyResolve = null;
    }
  }

  private makeTexture(canvas: HTMLCanvasElement, anisotropy = 4) {
    return this.uploads.make(canvas, Math.min(anisotropy, this.quality.anisotropy, this.renderer.capabilities.getMaxAnisotropy()));
  }

  private onRestored = () => {
    // The room's light went with the old context (three brings back only what it uploaded itself). (Shared: made
    // again already, for all its scenes. The old one isn't disposed: what it held went with its context, and three
    // would ask this one to delete it.)
    if (this.gl) this.room = this.gl.room;
    else this.room = roomLight(this.renderer);
    this.scene.environment = this.room.texture;
    // … and neither do the canvases' textures: they were drawn, not uploaded.
    this.uploads.restore();
    this.lastStatic = "";
  };

  /** The pixel ratio drawn at (for diagnostics). */
  get pixelRatio() {
    return this.dpr;
  }

  private setDpr(ratio: number) {
    this.dpr = Math.round(ratio * 100) / 100;
    if (this.gl) this.gl.dpr = this.dpr;
    else {
      this.renderer.setPixelRatio(this.dpr);
      if (this.layout) this.renderer.setSize(this.layout.width, this.layout.height, false);
    }
    this.lastStatic = "";
  }

  /**
   * A shelf's turn at the shared renderer: its canvas at this scene's size (the page's other shelves are the same
   * size, so it is seldom resized) and at the ratio the shelves share.
   */
  private takeTurn(gl: SharedGl, layout: SceneLayout) {
    this.dpr = gl.dpr;
    if (gl.width === layout.width && gl.height === layout.height && gl.ratio === this.dpr) return;
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(layout.width, layout.height, false);
    gl.width = layout.width;
    gl.height = layout.height;
    gl.ratio = this.dpr;
  }

  /** The frame just drawn by the shared renderer, copied to this shelf's own canvas (one GPU copy). */
  private show(screen: CanvasRenderingContext2D) {
    const src = this.renderer.domElement;
    const own = screen.canvas;
    if (own.width !== src.width || own.height !== src.height) {
      own.width = src.width;
      own.height = src.height;
    }
    screen.globalCompositeOperation = "copy";
    screen.drawImage(src, 0, 0);
  }

  /**
   * Dynamic resolution. While the scene animates (frames drawn back to back,
   * the textures loaded), the gaps between frames say whether the device keeps
   * up — judged over 45 frames, or ~1.5 s of them on a device slow enough to
   * need it sooner. Too slow (under ~48 fps): draw a fifth fewer pixels a side,
   * and judge the step: if frames got no quicker, the pixels weren't the
   * trouble (a display capped at 30 fps, a busy CPU), so undo it and stop
   * stepping down. Keeping up for a good while: try a little sharper again, but
   * never back to a ratio that proved too much. Within the tier's range.
   */
  private govern(drawn: boolean) {
    const g = this.gov;
    const now = performance.now();
    const gap = now - g.last;
    g.last = now;
    // (A gap of a second or more is a hitch, a hidden tab or the stage scrolled away and back, not the drawing.)
    const sample = drawn && g.drawn && gap > 0 && gap < 1000 && this.inFlight === 0;
    g.drawn = drawn;
    if (!sample) return;
    g.samples.push(gap);
    g.sum += gap;
    if (g.samples.length < 45 && !(g.samples.length >= 6 && g.sum > 1500)) return;
    g.samples.sort((a, b) => a - b);
    const typical = g.samples[Math.floor(g.samples.length * 0.6)];
    g.samples.length = 0;
    g.sum = 0;
    const q = this.quality;
    if (g.judging) {
      g.judging = false;
      if (typical > g.before * 0.9) {
        this.setDpr(g.from);
        g.capped = true;
        return;
      }
    }
    if (typical > 21 && !g.capped && this.dpr > q.minDpr + 0.01) {
      g.judging = true;
      g.before = typical;
      g.from = this.dpr;
      g.ceiling = this.dpr;
      g.good = 0;
      this.setDpr(Math.max(q.minDpr, this.dpr * 0.8));
    } else if (typical < 17.5) {
      if (++g.good >= 8 && this.dpr < q.maxDpr - 0.01 && this.dpr * 1.12 < g.ceiling) {
        g.good = 0;
        this.setDpr(Math.min(q.maxDpr, this.dpr * 1.12));
      }
    } else g.good = 0;
  }

  /**
   * A turn at the canvas work (cropping a cover, drawing a spine, reading a book's colours): one book's a frame,
   * between frames, and none while the scene is busy with a page's transition or the intro (see `hold`). The work
   * comes in as pictures arrive, several at once; taken together, a weak phone's frames would wait on it for seconds.
   */
  private turn(): Promise<void> {
    if (this.disposed) return Promise.resolve();
    const turn = new Promise<void>((resolve) => this.turns.push(resolve));
    this.nextTurn();
    return turn;
  }

  private nextTurn() {
    if (this.turnComing || !this.turns.length || this.disposed) return;
    this.turnComing = true;
    const go = () => {
      const wait = this.holdUntil - performance.now();
      if (wait > 0 && !this.disposed) {
        window.setTimeout(go, wait);
        return;
      }
      this.turnComing = false;
      this.turns.shift()?.();
      this.nextTurn();
    };
    // After the next frame is drawn, in a task of its own (a hidden page draws no frames: straight away).
    if (document.hidden) window.setTimeout(go, 0);
    else requestAnimationFrame(() => window.setTimeout(go, 0));
  }

  /** Draws a loaded picture in a turn of its own (see `turn`) and lets it go; undefined if the scene went meanwhile. */
  private async drawn<T>(img: Picture, draw: (img: Picture) => T): Promise<T | undefined> {
    try {
      await this.turn();
      return this.disposed ? undefined : draw(img);
    } finally {
      freePicture(img);
    }
  }

  /** Keeps the canvas work back for `ms` (the intro, a page's transition): the books' textures come after it. */
  hold(ms: number) {
    this.holdUntil = Math.max(this.holdUntil, performance.now() + ms);
  }

  private setMap(mat: THREE.MeshStandardMaterial, tex: THREE.Texture) {
    // (Its shader stays: it has had a picture, the blank one, from the start. A colour or a picture is the shader's input.)
    if (!mat.map) mat.needsUpdate = true;
    else if (mat.map !== this.blank) mat.map.dispose();
    mat.map = tex;
    mat.color.set(0xffffff);
    this.textureVersion++;
  }

  private async loadSmall(e: Entry) {
    e.smallState = "loading";
    try {
      const img = await loadImage(sized(e.book.coverSm, this.quality.coverSmall), this.abort.signal);
      const drawn = await this.drawn(img, (img) => {
        const at = scanCover(img);
        return { at, canvas: trimCover(img, this.quality.coverSmall, at) };
      });
      if (!drawn) return;
      const { at, canvas } = drawn;
      if (!e.book.dims.exact) {
        e.w = clamp(e.book.dims.h * (canvas.width / canvas.height), 9, 32);
        this.applySize(e);
      }
      // Colours: the printed design where it gives them, else the cover's own — as the API read them off its picture,
      // or read off it here where the API has not (a cover it hasn't seen yet).
      const design = e.book.design;
      const own = design.coverColors ? { edge: hexToRgb(design.coverColors.edge), main: hexToRgb(design.coverColors.main) } : coverColours(at);
      const caseColor = design.case ? hexToRgb(design.case.color) : shade(own.edge, -0.05);
      e.color = caseColor;
      // The cloth wraps round the board edges (a touch darker when guessed, to read as an edge).
      const cloth = design.case ? caseColor : shade(caseColor, -0.12);
      for (const m of [e.edge, e.frontEdge]) m.color.setRGB(cloth.r / 255, cloth.g / 255, cloth.b / 255, THREE.SRGBColorSpace);
      if (e.largeState !== "done") this.setMap(e.cover, this.makeTexture(withHinge(canvas)));
      this.setMap(
        e.spine,
        this.makeTexture(
          drawSpine({
            title: e.book.title,
            author: e.book.author,
            color: caseColor,
            ink: design.case?.ink,
            thickness: e.book.dims.t,
            height: e.book.dims.h,
            serif: this.fonts.serif,
            mono: this.fonts.mono,
            px: this.quality.spine,
          }),
          8,
        ),
      );
      if (design.art?.spine) void this.loadArt(e, e.spine, design.art.spine, this.quality.spine, 8);
      // The book's own colour: what fills most of its cover. The typeset back
      // cover uses it, and the endpapers and "Màu sách" theme unless the design says otherwise.
      const page = own.main;
      this.onPalette?.(e.index, design.theme ? hexToRgb(design.theme) : page);
      const paper = design.endpaper ? hexToRgb(design.endpaper.color) : page;
      const logo = design.endpaper?.logo === null ? null : design.endpaper?.logo ? hexToRgb(design.endpaper.logo) : undefined;
      e.paperCss = hexOf(paper);
      e.clothCss = hexOf(cloth);
      e.look = { page, paper, cloth, logo };
      // Inside the boards and on the free endpaper, plain paper for now: their printed textures are made when the
      // book is first opened (see ensureInsides); its back when it might first be turned round (see ensureBack).
      for (const m of [e.endpaper, e.flyleaf]) m.color.setRGB(paper.r / 255, paper.g / 255, paper.b / 255, THREE.SRGBColorSpace);
      this.setMap(e.back, this.makeTexture(drawBack(caseColor), 1));
      if (e.backState === "wanted") this.ensureBack(e);
    } finally {
      e.smallState = "done";
    }
  }

  /**
   * What a reader sees inside the book, made the first time it opens: the
   * pastedown with the cover's turn-in round it, and the printed free endpaper.
   */
  private ensureInsides(e: Entry) {
    if (e.insides || !e.look) return;
    e.insides = true;
    const { paper, cloth, logo } = e.look;
    this.setMap(e.endpaper, this.makeTexture(drawPastedown(paper, cloth, e.w, e.book.dims.h, SQUARES), 4));
    const leafW = e.w - SQUARES - HOLLOW;
    const leafH = e.book.dims.h - 2 * SQUARES;
    this.setMap(e.flyleaf, this.makeTexture(drawFlyleaf(paper, leafW / leafH, logo), 4));
  }

  /**
   * The back cover, made once the book might be turned round: a featured
   * book, one near the selection or the page open, one taken in hand or spun
   * into the cart. (Most books on the shelf never show their backs.)
   */
  private ensureBack(e: Entry) {
    if (e.backState === "loading" || e.backState === "done") return;
    if (!e.look) {
      e.backState = "wanted";
      return;
    }
    e.backState = "loading";
    void this.loadBack(e, e.look.page).finally(() => (e.backState = "done"));
  }

  /** Print artwork from the design, used as supplied. Keeps the generated texture if it fails to load. */
  private async loadArt(e: Entry, mat: THREE.MeshStandardMaterial, url: string, maxSide: number, anisotropy: number) {
    try {
      const img = await loadImage(url, this.abort.signal);
      const canvas = await this.drawn(img, (img) => fitImage(img, maxSide));
      if (!canvas) return;
      this.setMap(mat, this.makeTexture(canvas, anisotropy));
      return true;
    } catch {
      if (!this.disposed) console.warn(`Book ${e.book.id}: could not load ${url}`);
      return false;
    }
  }

  /** Back cover: the design's artwork, else the store's photo, else typeset from the product copy. */
  private async loadBack(e: Entry, page: RGB) {
    const { book } = e;
    if (book.design.art?.back && (await this.loadArt(e, e.back, book.design.art.back, this.quality.back, 4))) return;
    if (this.disposed) return;
    if (book.backSm && !book.design.art?.back) {
      try {
        const img = await loadImage(sized(book.backSm, Math.min(512, this.quality.back)), this.abort.signal);
        const canvas = await this.drawn(img, (img) => trimCover(img, Math.min(512, this.quality.back)));
        if (canvas) this.setMap(e.back, this.makeTexture(canvas, 4));
        return;
      } catch {
        /* fall through to the typeset back */
      }
    }
    await this.turn();
    if (this.disposed) return;
    this.setMap(
      e.back,
      this.makeTexture(
        drawBackCover({
          title: book.title,
          author: book.author,
          blurb: book.blurb,
          isbn: book.isbn,
          price: book.price,
          publisher: book.publisher,
          color: page,
          width: e.w,
          height: book.dims.h,
          serif: this.fonts.serif,
          mono: this.fonts.mono,
          px: this.quality.back,
        }),
        4,
      ),
    );
  }

  private async loadLarge(e: Entry) {
    if (e.largeState !== "idle") return;
    e.largeState = "loading";
    try {
      const img = await loadImage(sized(e.book.coverLg, this.quality.coverSharp), this.abort.signal);
      const canvas = await this.drawn(img, (img) => withHinge(trimCover(img, this.quality.coverSharp)));
      if (!canvas) return;
      this.setMap(e.cover, this.makeTexture(canvas, 8));
      e.largeState = "done";
    } catch {
      e.largeState = "idle";
    }
  }

  /**
   * Load sharp covers for these books (and drop far-away ones to save
   * memory). The featured books stay sharp too — on a weak device only the
   * one the tour is at and its neighbours (the tour refocuses as it goes).
   */
  focus(indices: number[]) {
    this.focused = indices;
    const keep = new Set(indices.filter((i) => i >= 0 && i < this.entries.length));
    const all = this.quality.tier !== "low";
    for (let i = 0; i < this.featuredCount; i++) if (all || Math.abs(i - this.tourAt) <= 1) keep.add(i);
    for (const i of keep) {
      const e = this.entries[i];
      if (this.only >= 0 && i !== this.only) continue; // (hushed: these once it lifts)
      if (e.smallState === "idle") {
        this.asked.add(i);
        this.queue = [i, ...this.queue.filter((q) => q !== i)];
        this.pump();
      }
      void this.loadLarge(e);
      if (this.only < 0) this.ensureBack(e);
    }
    // Keep GPU memory bounded: swap far-away sharp covers back to the small ones.
    const sharp = this.entries.filter((e) => e.largeState === "done" && !keep.has(e.index));
    for (const e of sharp.slice(0, Math.max(0, sharp.length - this.quality.sharpKept))) {
      e.largeState = "idle";
      void this.restoreSmallCover(e);
    }
  }

  /**
   * Load these books' everyday textures (cover, spine, back) before the rest.
   * The cart's stack shows spines, so unlike `focus` no sharp covers are
   * fetched (decoding them would stall the page as it turns).
   */
  prioritize(indices: number[]) {
    for (const i of indices) {
      const e = this.entries[i];
      if (e && e.smallState === "idle") {
        this.asked.add(i);
        this.queue = [i, ...this.queue.filter((q) => q !== i)];
      }
    }
    this.pump();
  }

  /**
   * A book carried in from another page's shelf is on its way (see `SceneDetail.from`): only its textures load, so
   * the rest of a scene just made (decoding, drawing and uploading every book's) doesn't hold up its flight. `null`
   * once it has landed: the others load as usual.
   */
  hush(index: number | null) {
    const was = this.only;
    this.only = index ?? -1;
    if (was >= 0 && this.only < 0) {
      this.focus(this.focused);
      this.pump();
    }
  }

  private async restoreSmallCover(e: Entry) {
    try {
      const img = await loadImage(sized(e.book.coverSm, this.quality.coverSmall), this.abort.signal); // served from the HTTP cache
      const canvas = await this.drawn(img, (img) => (e.largeState === "idle" ? withHinge(trimCover(img, this.quality.coverSmall)) : null));
      if (canvas && e.largeState === "idle") this.setMap(e.cover, this.makeTexture(canvas));
    } catch {
      /* keep the sharp cover */
    }
  }

  /* ---------------------------- layout ----------------------------- */

  resize(layout: SceneLayout) {
    this.layout = layout;
    const { width, height, top, bottom } = layout;
    this.mobile = width < 700;
    if (!this.gl) this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;

    // Fit the shelf between the title strip and the bottom bar, leaving room
    // underneath for the books' shadows. Sized by the 90th-percentile height so
    // a few oversized picture books can stand a little taller, as on a real shelf.
    const shadowRoom = Math.min(120, height * 0.12);
    const avail = Math.max(200, height - top - bottom - shadowRoom);
    const heights = this.entries.map((e) => e.book.dims.h).sort((a, b) => a - b);
    const tallest = clamp(heights[Math.floor(heights.length * 0.9)] ?? REF_HEIGHT, REF_HEIGHT, 26);
    const maxH = clamp(heights[heights.length - 1] ?? REF_HEIGHT, tallest, 32);
    let k = (avail * 0.9) / tallest;
    // The very tallest spine must still stand clear of the title strip.
    k = Math.min(k, (height - bottom - shadowRoom * 0.4 - top - 10) / maxH);
    k = Math.min(k, (width * 0.7) / 17); // portrait screens: keep a cover-out book inside the viewport
    this.pxPerCm = k;
    this.fitHeight = tallest;
    this.visH = height / k;
    this.visW = width / k;
    const dist = this.visH / 2 / Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    this.camDist = dist;
    this.camera.position.set(0, 0, dist);
    // Nothing comes nearer than 60 cm in front of the scene's middle (a book read up close is ~15 cm); a near plane
    // that far out keeps the depth buffer fine enough for a page lying a hair over its board.
    this.camera.near = Math.max(1, dist - 60);
    this.camera.far = dist + 200;
    this.camera.lookAt(0, 0, 0);
    this.camera.updateProjectionMatrix();

    const centerPx = top + avail / 2;
    const bottomPx = Math.max(centerPx + (tallest * k) / 2, top + 10 + maxH * k);
    this.baselineY = this.pxToY(bottomPx);
    this.lastStatic = "";
  }

  private pxToY(px: number) {
    return (this.layout!.height / 2 - px) / this.pxPerCm;
  }

  setTheme(theme: SceneTheme) {
    this.theme = theme;
  }

  /* --------------------------- selection --------------------------- */

  /** The book standing cover-out (or about to). */
  get selected() {
    return this.sel;
  }

  /** The row has been called up (the tour has handed over to the shelf). */
  get isShelf() {
    return this.released;
  }

  /** The row is assembled and a book is turned cover-out. */
  get isSettled() {
    return this.settled;
  }

  /**
   * How far the hand-off has the row up: 1 assembled round the chosen book, 0 with the tour's last book back on its
   * own (leaving the shelf, the page waits for 0 before it goes up into the tour: see the stage's climb).
   */
  get handOff() {
    return this.hand;
  }

  /**
   * The book in the middle of the row: the selection, or the seed while the
   * hand-off takes it in or out there (the title strip and the page's colours
   * follow it as the row glides).
   */
  get centreBook() {
    return this.centre;
  }

  /**
   * Select a book. Only the outgoing and the incoming book turn; everything
   * in between just slides past as the row glides to the new one.
   */
  select(index: number) {
    if (index < 0 || index >= this.entries.length) return;
    this.sel = index;
    this.drag.active = false;
    this.drag.offset = 0;
    this.nudge = null;
    this.glideRequested = true;
  }

  /**
   * Put the home page back on the tour, instantly (no book is on screen: a
   * detail page is about to hand back to the tour, see `SceneFrame.dropIn`).
   */
  jumpToTour() {
    this.released = this.settled = false;
    this.hand = this.handGoal = this.gate = this.lastAim = 0;
    this.mass.v = this.mass.vel = 0;
    for (const e of this.entries) {
      e.rise.v = e.rise.vel = e.yaw.v = e.yaw.vel = 0;
      e.hover = 0;
      e.turn = e.side = 1;
    }
    // The shelf keeps its selection for when the reader comes back down to it.
    if (this.entries[this.sel].slot < 0) this.sel = this.home;
    this.centre = this.sel;
    this.viaMiddle = this.glideSlow = false;
    this.drag.active = false;
    this.drag.offset = 0;
    this.nudge = null;
    this.glide = null;
    this.glideRequested = false;
    this.offsetPrimed = false;
  }

  /**
   * Put the home page on the shelf with book `sel` cover-out, instantly. With
   * `rise`, the row then rises into place from below (as when it first
   * assembles); without it, it is simply there.
   */
  jumpToShelf(sel: number, rise: boolean) {
    if (sel < 0 || sel >= this.entries.length) return;
    if (this.entries[sel].slot < 0) sel = this.home;
    this.released = this.settled = true;
    this.hand = this.handGoal = this.gate = this.lastAim = 1;
    this.mass.v = 1;
    this.mass.vel = 0;
    for (const e of this.entries) {
      e.yaw.v = e.index === sel ? 1 : 0;
      e.yaw.vel = 0;
      e.rise.v = rise && e.index !== this.seed ? 0 : 1;
      e.rise.vel = 0;
      e.hover = 0;
    }
    this.sel = this.centre = sel;
    this.viaMiddle = this.glideSlow = false;
    this.drag.active = false;
    this.drag.offset = 0;
    this.nudge = null;
    this.nudged = true;
    this.glide = null;
    this.glideRequested = false;
    this.offsetPrimed = false;
  }

  /**
   * Lay the row out with these books, left to right: spines side by side,
   * the row's home book (the seed, or the middle of a filtered row) at x = 0.
   * Books left out keep their last place (they sink away from there).
   */
  private layRow(order: number[]) {
    for (const e of this.entries) e.slot = -1;
    order.forEach((i, k) => (this.entries[i].slot = k));
    this.bySlot = order.map((i) => this.entries[i]);
    let x = 0;
    const centers: number[] = [];
    for (const e of this.bySlot) {
      const w = e.book.dims.t + SHELF_GAP;
      centers.push(x + w / 2);
      x += w;
    }
    const origin = centers[this.entries[this.home].slot] ?? 0;
    for (const e of this.bySlot) this.rowBase[e.index] = centers[e.slot] - origin;
    this.rowSpan = (centers[centers.length - 1] ?? 0) - (centers[0] ?? 0);
  }

  /** The book the row gathers round: the seed, unless a filter has left it out (then the middle book). */
  private get home() {
    if (this.entries[this.seed].slot >= 0) return this.seed;
    return this.bySlot[Math.floor(this.bySlot.length / 2)]?.index ?? this.seed;
  }

  /**
   * Show only these books on the shelf, in this order (a search or a filter);
   * null for the whole shelf. The others sink out of the row, the rest close
   * up (each spine gliding to its new place) and the matching books rise in;
   * if the selected book has gone, the selection moves to the row's middle.
   */
  setRow(order: number[] | null) {
    const next = order && order.length ? order.filter((i) => i >= 0 && i < this.entries.length) : this.fullOrder;
    if (next.length === 0) return;
    if (next.length === this.bySlot.length && next.every((i, k) => this.bySlot[k].index === i)) return;
    this.layRow(next);
    if (this.entries[this.sel].slot < 0) this.sel = this.home;
    this.drag.active = false;
    this.drag.offset = 0;
    this.nudge = null;
    this.glideRequested = true;
    this.lastStatic = "";
  }

  /** Nothing matches the shelf's search or filters (true): the row sinks away; false, it comes back. */
  setEmpty(on: boolean) {
    if (this.empty === on) return;
    this.empty = on;
    this.drag.active = false;
    this.drag.offset = 0;
    this.nudge = null;
    this.lastStatic = "";
  }

  /** The shelf shows no books (nothing matches). */
  get isEmpty() {
    return this.empty;
  }

  /** Mouse position over the canvas, −1..1 on both axes (y up). Books lean a little towards it. */
  setPointer(x: number, y: number) {
    this.pointer.x = clamp(x, -1, 1);
    this.pointer.y = clamp(y, -1, 1);
  }

  /* ------------------------ turning by hand ------------------------ */

  /*
   * The featured book can be turned by dragging it: sideways spins it round
   * its spine axis, up/down tips it (mouse only). Let go and it keeps turning,
   * slowing down; a couple of seconds later it settles upright again. Turned
   * fast, the front board swings open a little and falls shut.
   */

  /** Start turning featured book `index`. */
  spinStart(index: number) {
    const s = this.spin;
    if (this.entries[index]) this.ensureBack(this.entries[index]);
    if (s.index !== index) {
      s.yaw = s.pitch = s.vyaw = s.vpitch = 0;
      s.lastYaw = s.lastPitch = 0;
    }
    s.index = index;
    s.dragging = true;
    s.vyaw = s.vpitch = 0;
  }

  /** Follow the pointer by (dx, dy) px since the last call. */
  spinMove(dxPx: number, dyPx: number, touch: boolean) {
    const s = this.spin;
    if (!s.dragging) return;
    const k = SPIN_PER_PX * (touch ? 1 : SPIN_MOUSE);
    s.yaw += dxPx * k;
    if (!touch) s.pitch = clamp(s.pitch + dyPx * k, -SPIN_PITCH_MAX, SPIN_PITCH_MAX);
  }

  /** Let go with the pointer's speed (px/s): the book carries on turning. */
  spinEnd(vxPxPerS: number, vyPxPerS: number, touch: boolean) {
    const s = this.spin;
    if (!s.dragging) return;
    s.dragging = false;
    const k = SPIN_PER_PX * (touch ? 1 : SPIN_MOUSE);
    let vyaw = (vxPxPerS * k) / 60;
    let vpitch = touch ? 0 : (vyPxPerS * k) / 60;
    const speed = Math.hypot(vyaw, vpitch);
    if (speed > SPIN_MAX_STEP) {
      vyaw *= SPIN_MAX_STEP / speed;
      vpitch *= SPIN_MAX_STEP / speed;
    }
    s.vyaw = vyaw;
    s.vpitch = vpitch;
    s.releasedAt = this.clock;
  }

  get isSpinning() {
    return this.spin.dragging;
  }

  /** Book at `steps` positions along the row from the selection (clamped to the ends). */
  neighbour(steps: number) {
    const slot = clamp(this.entries[this.sel].slot + steps, 0, this.bySlot.length - 1);
    return this.bySlot[slot].index;
  }

  get seedIndex() {
    return this.seed;
  }

  /* ----------------------------- drag ------------------------------ */

  /*
   * Dragging the row. The offset is kept relative to the selected book; once
   * the row has travelled 55% of the way to a neighbour, that neighbour
   * becomes the selection. Thin spines still take at least 56 px of drag
   * each, so a picture-book run doesn't fly past.
   */

  dragStart() {
    this.drag.active = true;
    this.drag.offset = 0;
    this.drag.travel = 0;
    this.drag.startSel = this.sel;
    this.nudge = null;
  }

  /** Follow the pointer by `dxPx` (since the last call); returns the selection. */
  dragMove(dxPx: number) {
    if (!this.drag.active || dxPx === 0) return this.sel;
    this.drag.travel += dxPx;
    this.drag.offset += dxPx * this.worldPerPx(dxPx < 0 ? 1 : -1);
    this.stepDrag(0.55);
    return this.sel;
  }

  /** Let go: a flick carries on for up to three books, a short pull still moves one. */
  dragEnd(vxPxPerS: number) {
    if (!this.drag.active) return this.sel;
    const fast = Math.abs(vxPxPerS) > 250;
    const before = this.sel;
    if (fast) {
      const dir = vxPxPerS < 0 ? 1 : -1;
      const d = this.neighbourDist(dir);
      const carry = vxPxPerS * this.worldPerPx(dir) * 0.15;
      this.drag.offset += d === null ? carry : Math.sign(carry) * Math.min(Math.abs(carry), d * 3);
    }
    this.stepDrag(0.5);
    const off = this.drag.offset;
    if (fast && off !== 0 && Math.sign(off) === Math.sign(vxPxPerS) && this.sel === before) this.stepOnce(vxPxPerS < 0 ? 1 : -1);
    const way = this.drag.travel < 0 ? 1 : this.drag.travel > 0 ? -1 : 0;
    if (way !== 0 && this.sel === this.drag.startSel && off !== 0 && (off < 0 ? 1 : -1) === way) {
      const d = this.neighbourDist(way);
      if (d !== null && Math.abs(off) >= d * 0.25) this.stepOnce(way);
    }
    this.drag.offset = 0;
    this.drag.active = false;
    this.glideRequested = true;
    return this.sel;
  }

  /** Distance along the row from the selection to its neighbour (`dir` = ±1), or null at an end. */
  private neighbourDist(dir: number) {
    const slot = this.entries[this.sel].slot + dir;
    if (slot < 0 || slot >= this.bySlot.length) return null;
    return Math.abs(this.rowBase[this.bySlot[slot].index] - this.rowBase[this.sel]);
  }

  private worldPerPx(dir: number) {
    const d = this.neighbourDist(dir);
    if (d === null) return 1 / this.pxPerCm;
    return d * this.pxPerCm >= 56 ? 1 / this.pxPerCm : d / 56;
  }

  private stepOnce(dir: number) {
    const d = this.neighbourDist(dir);
    if (d === null) return false;
    this.sel = this.bySlot[this.entries[this.sel].slot + dir].index;
    this.drag.offset += dir * d;
    return true;
  }

  /** Move the selection along while the offset reaches past `threshold` of the next gap. */
  private stepDrag(threshold: number) {
    for (let i = 0; i < 64 && this.drag.offset !== 0; i++) {
      const dir = this.drag.offset < 0 ? 1 : -1;
      const d = this.neighbourDist(dir);
      if (d === null) {
        this.drag.offset = 0; // no pulling past the ends
        return;
      }
      if (Math.abs(this.drag.offset) < d * threshold || !this.stepOnce(dir)) return;
    }
  }

  /** Signed fraction of the way to the neighbour the drag (or hint) has pulled the row. */
  private dragFraction() {
    const off = this.drag.offset;
    if (off === 0) return 0;
    const dir = off < 0 ? 1 : -1;
    const d = this.neighbourDist(dir);
    return d ? dir * Math.min(1, Math.abs(off) / d) : 0;
  }

  /* ---------------------------- picking ---------------------------- */

  private ndc = new THREE.Vector2();

  /** Book under the pointer (normalised device coords), or -1. */
  pick(ndcX: number, ndcY: number): number {
    this.raycaster.setFromCamera(this.ndc.set(ndcX, ndcY), this.camera);
    if (this.cartState.open) {
      // The cart: any copy in the pile stands for its book.
      const objects: THREE.Object3D[] = [];
      for (const [index, poses] of this.cartPoses) {
        const e = this.entries[index];
        objects.push(...e.meshes);
        const clones = this.cartClones.get(index)?.groups ?? [];
        for (let j = 1; j < poses.length && j <= clones.length; j++) objects.push(clones[j - 1]);
      }
      const hit = this.raycaster.intersectObjects(objects, true)[0];
      return hit ? (hit.object.userData.index as number) : -1;
    }
    const candidates = this.entries.filter((e) =>
      this.detailMix > 0.5
        ? e.group.visible && this.detailItems.has(e.index)
        : this.released
          ? e.group.visible && e.rise.v > 0.9
          : e.group.visible && e.index < this.featuredCount,
    );
    const hit = this.raycaster.intersectObjects(
      candidates.flatMap((e) => e.meshes),
      false,
    )[0];
    return hit ? (hit.object.userData.index as number) : -1;
  }

  /* ---------------------------- reading ---------------------------- */

  /** How far apart a book's boards lie open: the width of its spine, laid flat under the fold. */
  private readGap(e: Entry) {
    return clamp(0.32 * this.caseThickness(e), 0.3, 0.9);
  }

  /**
   * Open book `index` for reading in `rect`: its sample pages (scans, or
   * pages typeset from `book`), at spread `spread` (1 = the first pages: the
   * free endpaper turns over to them; further in, it falls open there, the
   * pages read riding over with the cover). `sinkOthers`: the rest of the
   * shelf sinks away while it is read.
   */
  openBook(index: number, book: ReaderBook, rect: ReadRect, opts: { spread?: number; sinkOthers?: boolean } = {}) {
    const e = this.entries[index];
    if (!e) return;
    const R = this.read;
    if (R.index >= 0 && R.index !== index) {
      this.reader.detach();
      this.shutParts(this.entries[R.index]);
    }
    const fresh = R.index !== index || R.closing;
    R.index = index;
    R.closing = false;
    R.sinkOthers = !!opts.sinkOthers;
    R.rect = rect;
    R.start = Math.max(0, opts.spread ?? 1);
    if (fresh) {
      R.open.v = R.open.vel = 0;
      if (R.mix.v <= 0) R.mix.vel = 0;
      R.zoomOn = false;
      R.zoom.v = R.zoom.vel = 0;
      // A hand-turned book straightens as it comes.
      if (this.spin.index === index) this.spin.yaw = this.spin.pitch = this.spin.vyaw = this.spin.vpitch = 0;
      e.cartSpin = null;
      this.ensureInsides(e);
      const W = e.w;
      const H = e.book.dims.h;
      const T = this.caseThickness(e);
      const pw = W - SQUARES - HOLLOW;
      const faces = readerFaces(book, this.fonts, pw / (H - 2 * SQUARES));
      // Its own page count (half as many leaves); else as many as its thickness holds.
      const blockT = T - 2 * BOARD - 0.02;
      const leaves = book.pages ? Math.round(book.pages / 2) : Math.round(blockT / 0.0095);
      this.reader.attach(
        {
          group: e.group,
          hinge: e.parts.hinge,
          block: e.parts.pages,
          W,
          H,
          T,
          board: BOARD,
          squares: SQUARES,
          hollow: HOLLOW,
          gap: this.readGap(e),
          leaves,
          flyleaf: e.flyleaf.map,
          endpaper: e.paperCss,
          cloth: e.clothCss,
          edgeFore: e.ownEdges[0] ?? this.edgeV,
          edgeEnds: e.ownEdges[1] ?? this.edgeH,
        },
        faces,
        R.start > 1 ? R.start : 0,
      );
    }
    // A page asked for past the sample's end (a bookmark from a longer sample) opens at its end.
    R.start = Math.min(R.start, this.reader.maxSpread);
    this.lastStatic = "";
  }

  /** Where the book is read (the page scrolled, the window resized). */
  setReadRect(rect: ReadRect) {
    this.read.rect = rect;
  }

  /** Close the book being read: the board comes down, then the book goes back. */
  closeBook() {
    const R = this.read;
    if (R.index < 0 || R.closing) return;
    R.closing = true;
    R.zoomOn = false;
    this.reader.hover(null);
    if (R.open.v > 0.5) this.onReader?.({ type: "closing" });
  }

  /** Bring the open pages up close to read them (true), or back (false). */
  setZoom(on: boolean) {
    const R = this.read;
    if (R.index < 0 || R.closing) return;
    R.zoomOn = on;
    if (on) this.reader.hover(null);
  }

  /** Up close, the part of the spread to show: where the pointer (viewport px) is in the reading area. */
  setReadPan(x: number, y: number) {
    const r = this.read.rect;
    if (r.w <= 0 || r.h <= 0) return;
    this.read.panGoal.u = clamp((x - (r.cx - r.w / 2)) / r.w, 0, 1);
    this.read.panGoal.v = clamp((y - (r.cy - r.h / 2)) / r.h, 0, 1);
  }

  /** Turn a page forward (1) or back (−1): taken where the pointer pressed it (`at`, NDC), else low on its edge. */
  turnPage(dir: 1 | -1, at?: { x: number; y: number }) {
    const R = this.read;
    if (R.index < 0 || R.closing) return false;
    // Still opening (or turning in to where it opens): it opens that much further (or less far) in.
    if (R.open.v < 0.9 || R.start >= 0) {
      R.start = clamp((R.start >= 0 ? R.start : this.reader.spread) + dir, 0, this.reader.maxSpread);
      return true;
    }
    const p = at ? this.spreadPoint(at.x, at.y) : null;
    return this.reader.turnPage(dir, p ? this.reader.pagePlace(p) : undefined);
  }

  /** The book being read and where it is (null when none); `zoom`: how far up close (0..1). */
  get reading() {
    const R = this.read;
    if (R.index < 0) return null;
    return {
      index: R.index,
      spread: this.reader.spread,
      max: this.reader.maxSpread,
      turning: this.reader.turning,
      open: R.open.v > 0.9 && !R.closing,
      zoom: R.zoom.v,
      zoomed: R.zoomOn,
    };
  }

  /**
   * Where the sample's last page lies (normalised device coordinates of a
   * point low on it), while the book lies open there and still; null
   * otherwise. Something to do next (shut the book) is pinned there.
   */
  endPageAnchor(): { x: number; y: number } | null {
    const R = this.read;
    const e = this.entries[R.index];
    if (!e || R.closing || R.open.v < 0.95 || R.start >= 0 || this.reader.turning) return null;
    if (this.reader.spread !== this.reader.maxSpread) return null;
    const p = this.reader.rightPagePoint(0.3, this.anchor);
    if (!p) return null;
    e.group.updateMatrixWorld();
    p.applyMatrix4(e.group.matrixWorld).project(this.camera);
    return { x: p.x, y: p.y };
  }

  /** The point under the pointer on the open spread, in the book's own frame (cm), or null. */
  private spreadPoint(ndcX: number, ndcY: number): THREE.Vector3 | null {
    const R = this.read;
    const e = this.entries[R.index];
    if (!e) return null;
    this.raycaster.setFromCamera(this.ndc.set(ndcX, ndcY), this.camera);
    // The pages lie about level with the middle of the book once it is open.
    const n = this.hitPoint.set(0, 0, 1).applyQuaternion(e.group.quaternion);
    const o = e.group.localToWorld(new THREE.Vector3(0, 0, 0));
    this.plane.setFromNormalAndCoplanarPoint(n, o);
    const hit = this.raycaster.ray.intersectPlane(this.plane, new THREE.Vector3());
    return hit ? e.group.worldToLocal(hit) : null;
  }

  /** Which page of the open book is under the pointer (one that can be turned). */
  readerSide(ndcX: number, ndcY: number): "left" | "right" | null {
    if (!this.reading?.open) return null;
    const p = this.spreadPoint(ndcX, ndcY);
    return p ? this.reader.side(p) : null;
  }

  /** Take hold of the page under the pointer, there (a corner, the middle of its edge, or between); true if there was one. */
  readerGrab(ndcX: number, ndcY: number) {
    if (!this.reading?.open) return false;
    const p = this.spreadPoint(ndcX, ndcY);
    const side = p ? this.reader.side(p) : null;
    if (!p || !side) return false;
    return this.reader.grab(side, this.reader.pagePlace(p));
  }

  /**
   * The pointer over the open spread (NDC; null: off it, or gone): the page
   * under it lifts at its edge there — a corner, or the middle — and more
   * while `pressed`. Not up close (the pointer moves the view there), nor
   * while the book turns in to where it opens.
   */
  readerHover(at: { x: number; y: number } | null, pressed = false) {
    const R = this.read;
    const p = at && this.reading?.open && !R.zoomOn && R.zoom.v < 0.02 && R.start < 0 ? this.spreadPoint(at.x, at.y) : null;
    const side = p ? this.reader.side(p) : null;
    this.reader.hover(side, p && side ? this.reader.pagePlace(p) : undefined, pressed);
  }

  /** The held page follows the pointer across the spread. */
  readerDrag(ndcX: number, ndcY: number) {
    const p = this.spreadPoint(ndcX, ndcY);
    if (p) this.reader.drag(this.reader.progressAt(p.x));
  }

  /** Let the held page go, moving at `vxPx` px/s (− = towards the left). */
  readerRelease(vxPx: number) {
    const e = this.entries[this.read.index];
    if (!e) return;
    const spreadPx = (2 * (e.w - SQUARES) + this.readGap(e)) * e.group.scale.x * this.pxPerCm;
    this.reader.release(-vxPx / Math.max(1, spreadPx));
  }

  /**
   * The reading pose: the open book fitted to the reading area, square on,
   * its fold in the middle. Up close it grows until a page is about
   * READ_PAGE_PX wide, and the part of the spread the pointer is over (in
   * the area) comes under the pointer.
   */
  private readingPose(e: Entry, out: Pose) {
    const L = this.layout!;
    const R = this.read;
    const r = R.rect;
    const W = e.w;
    const H = e.book.dims.h;
    const T = this.caseThickness(e);
    const g = this.readGap(e);
    const span = 2 * W + g;
    const s0 = Math.max(0.2, Math.min((r.h * READ_FILL_H) / (H * this.pxPerCm), (r.w * READ_FILL_W) / (span * this.pxPerCm)));
    const close = clamp(READ_PAGE_PX / Math.max(1, (W - SQUARES - HOLLOW) * s0 * this.pxPerCm), 1.8, 3.4);
    const z = clamp(R.zoom.v, 0, 1.2);
    const sz = s0 * (1 + (close - 1) * z);
    // In perspective, aim the boards (where the pages lie, below the book's middle once open) at the area.
    const k = (this.camDist - READ_FORWARD - (-T / 2 + BOARD) * sz) / this.camDist;
    const s = sz * k;
    // The book's point that goes to the screen's: the fold to the area's middle; up close, the part pointed at to the pointer.
    const fold = -W / 2 - g / 2;
    const bx = fold + (-1.5 * W - g + R.pan.u * span - fold) * z;
    const by = (H / 2 - R.pan.v * H) * z;
    const sx = r.cx + (r.w * (R.pan.u - 0.5)) * z;
    const sy = r.cy + (r.h * (R.pan.v - 0.5)) * z;
    out.pos.set(((sx - L.width / 2) / this.pxPerCm) * k - bx * s, this.pxToY(sy) * k - by * s, READ_FORWARD);
    out.quat.copy(READ_Q);
    out.scale = s;
  }

  /**
   * The open book's case this frame (`m`: how far open, eased): the front
   * board swings over on its joint and comes down level with the back one,
   * the spine's width apart, as the spine unrolls flat beneath the fold.
   */
  private openParts(e: Entry, m: number) {
    const W = e.w;
    const T = this.caseThickness(e);
    const g = this.readGap(e);
    const { hinge } = e.parts;
    hinge.rotation.y = -Math.PI * m;
    hinge.position.set(-W / 2 - g * m, 0, T / 2 - BOARD / 2 - (T - BOARD) * m);
    this.fitSpine(e, m);
    // The boards' spine ends lie under the fold once the book is open: not drawn (seen edge-on they could show
    // through the pages' crease as a hairline).
    this.spineEnds(e, m < 0.02);
  }

  /** Draw the boards' spine ends or not (an open book's lie under the fold). */
  private spineEnds(e: Entry, on: boolean) {
    const geo = on ? this.geometry : this.boardOpen;
    if (e.parts.front.geometry !== this.frontFine) e.parts.front.geometry = geo;
    e.parts.back.geometry = geo;
  }

  /**
   * The spine follows the boards: half a round from the back board's outer
   * edge to the front board's, bulging away from the pages — round the back
   * of a shut book, beneath the fold of an open one, and in between as the
   * boards flap or swing, so it never comes away from them. `open` (0..1)
   * flattens it as the book lies open.
   */
  private fitSpine(e: Entry, open = 0) {
    const { hinge, backHinge, spine } = e.parts;
    hinge.updateMatrix();
    backHinge.updateMatrix();
    const half = e.caseBoard / 2;
    const f = hinge.matrix.elements;
    const k = backHinge.matrix.elements;
    // The front board's outer face is its +z side, the back board's its −z.
    const fx = f[8] * half + f[12];
    const fz = f[10] * half + f[14];
    const bx = -k[8] * half + k[12];
    const bz = -k[10] * half + k[14];
    const dx = fx - bx;
    const dz = fz - bz;
    spine.position.set((fx + bx) / 2, 0, (fz + bz) / 2);
    spine.rotation.y = Math.atan2(dx, dz);
    spine.scale.set(e.spineBulge * (1 - 0.5 * open), e.book.dims.h, Math.max(1e-3, Math.hypot(dx, dz) / 2));
  }

  /** The case shut again, its parts as they were. */
  private shutParts(e: Entry | undefined) {
    if (!e) return;
    this.spineEnds(e, true);
    e.parts.hinge.rotation.y = 0;
    e.parts.backHinge.rotation.y = 0;
    e.flap.v = e.flap.vel = e.flapBack.v = e.flapBack.vel = 0;
    this.applySize(e);
  }

  setHovered(index: number) {
    this.hovered = index;
  }

  /**
   * Where (px from the left) the selected book will stand once the row has
   * glided there. The title strip lines up with it.
   */
  selectedAnchorPx(): number | null {
    if (!this.layout || !this.settled) return null;
    const x = this.rowBase[this.sel] + this.rowTarget(this.sel, false).target;
    const grow = this.camDist / (this.camDist - FACE_FORWARD);
    return this.layout.width / 2 + x * this.pxPerCm * grow;
  }

  /** Screen rect (px) of the selected book's cover once it stands cover-out, or null. */
  selectedCoverPx(): { x: number; y: number; w: number; h: number } | null {
    const x = this.selectedAnchorPx();
    if (x === null || !this.layout) return null;
    const e = this.entries[this.sel];
    const grow = this.camDist / (this.camDist - FACE_FORWARD);
    const scale = this.faceFit(e);
    const h = e.book.dims.h * scale;
    const cy = this.baselineY + h / 2;
    return {
      x,
      y: this.layout.height / 2 - cy * this.pxPerCm * grow,
      w: e.w * scale * this.pxPerCm * grow,
      h: h * this.pxPerCm * grow,
    };
  }

  /**
   * The book in front, handed over to another page's scene (a shelf's page
   * opening the book's, see lib/bookCarry.ts): where its cover stands and how
   * it is turned, and two pictures of the canvas as it stands — with the book,
   * and without it (or its shadow). Null unless a book stands cover-out.
   */
  handOver(): { cover: CarriedBook & { quat: [number, number, number, number] }; full: HTMLCanvasElement; row: HTMLCanvasElement } | null {
    const L = this.layout;
    const e = this.entries[this.sel];
    if (!L || this.disposed || !e || !this.settled || this.empty || !e.group.visible) return null;
    // A frame drawn now is still in the canvas to copy (it is cleared once shown). Nothing moves meanwhile.
    const frame = { ...this.lastFrame, dt: 0 };
    const picture = () => {
      this.lastStatic = "";
      this.render(frame);
      const src = this.renderer.domElement;
      const out = document.createElement("canvas");
      out.width = src.width;
      out.height = src.height;
      out.getContext("2d")?.drawImage(src, 0, 0);
      return out;
    };
    this.leaveOut = e.index;
    const row = picture();
    this.leaveOut = -1;
    // The whole shelf last: the canvas shows it again until the page goes.
    const full = picture();
    const g = e.group;
    const at = this.carryVec.copy(g.position).project(this.camera);
    const q = g.quaternion;
    return {
      cover: {
        cx: ((at.x + 1) / 2) * L.width,
        cy: ((1 - at.y) / 2) * L.height,
        h: e.book.dims.h * g.scale.x * this.pxPerCm * (this.camDist / (this.camDist - g.position.z)),
        quat: [q.x, q.y, q.z, q.w],
      },
      full,
      row,
    };
  }

  /** How far book `index`'s cover is in: 0 not yet, 1 the small one (the sharp one on its way), 2 all that's coming. */
  coverIn(index: number): 0 | 1 | 2 {
    const e = this.entries[index];
    if (!e) return 0;
    if (e.largeState === "done") return 2;
    if (e.smallState !== "done") return 0;
    return e.largeState === "loading" ? 1 : 2;
  }

  /** Draw the next frame even if nothing in it has moved (the canvas was hidden meanwhile). */
  invalidate() {
    this.lastStatic = "";
  }

  /* ----------------------------- poses ----------------------------- */

  /**
   * A book handed over by another page's shelf, as it stood there: its cover
   * where it was on the screen, as large, turned as it was (in this scene's
   * plane, where a centimetre is `pxPerCm` pixels).
   */
  private placeCarried(e: Entry, from: CarriedBook) {
    const L = this.layout!;
    e.group.position.set((from.cx - L.width / 2) / this.pxPerCm, this.pxToY(from.cy), 0);
    e.group.quaternion.set(from.quat[0], from.quat[1], from.quat[2], from.quat[3]);
    e.group.scale.setScalar(from.h / this.pxPerCm / e.book.dims.h);
  }

  /** Fraction a tall picture book is scaled by when it stands cover-out. */
  private faceFit(e: Entry) {
    const grow = this.camDist / (this.camDist - FACE_FORWARD);
    return Math.min(1, this.fitHeight / (e.book.dims.h * grow));
  }

  /** Extra half-width a book needs when it is turned fully cover-out. */
  private openHalf(e: Entry) {
    return Math.max(0, (e.w * this.faceFit(e) - e.book.dims.t) / 2) + FACE_GAP / 2;
  }

  /**
   * Row offset that centres book `sel`. The row may run out short of either
   * screen edge, so the first and last books can stand fully in the middle
   * instead of being pushed against (and cut by) the edge.
   */
  private rowTarget(sel: number, dragging: boolean) {
    const target = -this.rowBase[sel] + (dragging ? this.drag.offset : 0);
    return { target, pinned: false };
  }

  /**
   * Whether the seed's place in the row lies near or past the edge of the
   * screen while book `c` stands in the middle (the row standing back, as it
   * does while the seed goes in or out).
   */
  private seedOffScreen(c: number) {
    const s = this.entries[this.seed];
    if (!this.layout || c === this.seed || s.slot < 0 || this.entries[c].slot < 0) return false;
    const depth = SPINE_BACK + this.camDist * 0.16;
    const half = ((this.visW / 2) * (this.camDist + depth)) / this.camDist;
    return Math.abs(this.rowBase[this.seed] - this.rowBase[c]) + s.book.dims.t / 2 + 1 > half * 0.75;
  }

  /** The row has come to rest round its centre book. */
  private rowArrived() {
    return !this.glide && !this.glideRequested && Math.abs(this.offset.v + this.rowBase[this.centre]) < 0.05;
  }

  /** Hover amount eased in with a small overshoot (0..~1.03). */
  private hoverLift(e: Entry) {
    const h = e.hover;
    return h > 0 ? smoothstep(0, 1, h) + Math.sin(h * Math.PI) * (1 - h) * 0.12 : 0;
  }

  /** Lean a book towards the mouse, in world space around its own centre. */
  private applyTilt(q: THREE.Quaternion, weight: number) {
    const yaw = this.tilt.yaw * weight;
    const pitch = this.tilt.pitch * weight;
    if (Math.abs(yaw) < 1e-5 && Math.abs(pitch) < 1e-5) return;
    this.tiltYaw.setFromAxisAngle(Y_AXIS, yaw);
    this.tiltQuat.setFromAxisAngle(X_AXIS, pitch);
    q.premultiply(this.tiltYaw.multiply(this.tiltQuat));
  }

  /** Featured pose: travels with its artwork panel and tumbles as it arrives and leaves. */
  private featuredPose(e: Entry, frame: SceneFrame, dt: number, out: Pose, holdCentre: boolean) {
    const L = this.layout!;
    let o = frame.t - e.index; // > 0: scrolled past (above), < 0: still to come (below)
    if (holdCentre) o = Math.min(o, 0);
    if (frame.dropIn && frame.dropIn.index === e.index) o += frame.dropIn.amount;

    const start = this.mobile ? TURN_START_MOBILE : TURN_START;
    const end = o > 0 ? TURN_END_OUT : this.mobile ? TURN_END_IN_MOBILE : TURN_END_IN;
    const goal = easeInOutQuad(clamp((Math.abs(o) - start) / (end - start), 0, 1));
    // Follows the scroll with a little lag; a fast scroll shortens the lag.
    const perFrame = Math.min(1, 0.08 * 2.06 * (1 + 0.5 * this.turnSpeed));
    const k = this.reduced ? 1 : 1 - Math.pow(1 - perFrame, dt * 60);
    e.turn += (goal - e.turn) * k;
    e.side += ((o > 0 ? 1 : 0) - e.side) * k;

    this.sideQuat.slerpQuaternions(ARRIVE, LEAVE, e.side);
    out.quat.slerpQuaternions(REST, this.sideQuat, e.turn);
    out.pos.set(0, this.pxToY(L.panelCenter - o * L.step), 0);

    // Large on its panel, as on a book cover shoot; narrow screens are limited by width.
    const targetPx = Math.min(L.panelHeight * 0.8, L.height * 0.7);
    const byHeight = targetPx / this.pxPerCm / e.book.dims.h;
    const byWidth = (L.width * 0.6) / this.pxPerCm / e.w;
    out.scale = clamp(Math.min(byHeight, byWidth), 0.55, 2.4);

    // Turned by hand: spin round the book's own axes on top of the pose.
    const s = this.spin;
    if (e.index === s.index && (s.yaw !== 0 || s.pitch !== 0)) {
      this.spinEuler.set(s.pitch, s.yaw, 0, "YXZ");
      out.quat.multiply(this.spinQuat.setFromEuler(this.spinEuler));
    }
  }

  /**
   * Detail pose: the book stands on its artwork panel, following it as the
   * page scrolls. It tumbles in lying on its side as the panel arrives from
   * below and tips over the other way as it leaves (the tour's two poses),
   * and in between turns to face the reader as the copy is read.
   */
  private detailPose(e: Entry, item: DetailItem, dt: number, out: Pose) {
    const L = this.layout!;
    const o = item.o;
    const start = this.mobile ? TURN_START_MOBILE : TURN_START;
    const end = o > 0 ? TURN_END_OUT : this.mobile ? TURN_END_IN_MOBILE : TURN_END_IN;
    const goal = easeInOutQuad(clamp((Math.abs(o) - start) / (end - start), 0, 1));
    if (!e.onPanel) {
      // Just came on (scrolled in, or opened from the tour): start where it is. (Handed over, it was on a shelf.)
      e.onPanel = true;
      e.dturn = this.detailMix < 1 && e.index < this.featuredCount && !this.carried ? e.turn : goal;
      e.dside = o > 0 ? 1 : 0;
    }
    const k = this.reduced ? 1 : 1 - Math.pow(1 - 0.165, dt * 60);
    e.dturn += (goal - e.dturn) * k;
    e.dside += ((o > 0 ? 1 : 0) - e.dside) * k;

    this.sideQuat.slerpQuaternions(ARRIVE, LEAVE, e.dside);
    this.restQuat.slerpQuaternions(REST, FACING, smoothstep(0, 0.45, item.read));
    out.quat.slerpQuaternions(this.restQuat, this.sideQuat, e.dturn);
    out.pos.set((item.cx - L.width / 2) / this.pxPerCm, this.pxToY(item.cy), 0);

    const targetPx = Math.min(item.h * 0.78, L.height * 0.7);
    const byHeight = targetPx / this.pxPerCm / e.book.dims.h;
    const byWidth = (item.w * 0.72) / this.pxPerCm / e.w;
    out.scale = clamp(Math.min(byHeight, byWidth), 0.4, 2.4);

    const s = this.spin;
    if (e.index === s.index && (s.yaw !== 0 || s.pitch !== 0)) {
      this.spinEuler.set(s.pitch, s.yaw, 0, "YXZ");
      out.quat.multiply(this.spinQuat.setFromEuler(this.spinEuler));
    }
  }

  /* ------------------------ spin, flap, light ----------------------- */

  /** Advance the hand-turned book; returns how fast it is turning (rad/s). */
  private updateSpin(frame: SceneFrame, dt: number) {
    const s = this.spin;
    if (s.index < 0) return 0;
    const onPanel = this.detailItems.get(s.index);
    const active = this.detailMix > 0.5 ? !!onPanel && Math.abs(onPanel.o) < 0.5 : !this.released && Math.abs(frame.t - s.index) < 0.5;
    if (!s.dragging) {
      if (active && !this.reduced) {
        // Coasting: carry on at the release speed, losing 5% a frame.
        const k = dt * 60;
        s.yaw += s.vyaw * k;
        s.pitch = clamp(s.pitch + s.vpitch * k, -SPIN_PITCH_MAX, SPIN_PITCH_MAX);
        const decay = Math.pow(SPIN_DECAY, k);
        s.vyaw *= decay;
        s.vpitch *= decay;
        if (Math.abs(s.vyaw) < 1e-4) s.vyaw = 0;
        if (Math.abs(s.vpitch) < 1e-4) s.vpitch = 0;
        // A while after letting go, the book tips back upright (its turn stays).
        if (this.clock - s.releasedAt > SPIN_PITCH_RETURN_S) s.pitch *= Math.exp(-dt / 0.55);
      } else {
        // Scrolled away (or on to the shelf): face the front again.
        const home = Math.round(s.yaw / (Math.PI * 2)) * Math.PI * 2;
        const k = this.reduced ? 1 : 1 - Math.exp(-dt / 0.3);
        s.yaw += (home - s.yaw) * k;
        s.pitch -= s.pitch * k;
        s.vyaw = s.vpitch = 0;
        if (Math.abs(s.yaw - home) < 1e-3 && Math.abs(s.pitch) < 1e-3) {
          s.index = -1;
          s.yaw = s.pitch = s.lastYaw = s.lastPitch = 0;
          return 0;
        }
      }
    }
    const speed = dt > 0 ? Math.hypot(s.yaw - s.lastYaw, s.pitch - s.lastPitch) / dt : 0;
    s.lastYaw = s.yaw;
    s.lastPitch = s.pitch;
    return speed;
  }

  /**
   * The boards lag behind when the book turns about its spine (Stripe Press):
   * turning one way the front board swings open, the other way the back
   * board does, then they fall shut. `angle` is the book's turn about its own
   * vertical axis this frame (rad); `gain` scales the response.
   */
  private updateFlap(e: Entry, angle: number, gain: number, dt: number) {
    let raw = 0;
    if (Number.isFinite(e.turnAngle) && dt > 0) {
      const d = angle - e.turnAngle;
      // A jump (the book changed pose source) is not a turn.
      raw = Math.abs(d) > 1.2 ? 0 : d / dt;
    }
    e.turnAngle = angle;
    e.omega += (clamp(raw, -30, 30) - e.omega) * (dt > 0 ? 1 - Math.exp(-11 * dt) : 1);
    const k = this.reduced ? 0 : FLAP_GAIN * gain;
    const front = clamp(k * e.omega, 0, FLAP_MAX);
    const back = clamp(-k * e.omega * FLAP_BACK_MUL, 0, FLAP_MAX);
    if (front === 0 && back === 0 && e.flap.v === 0 && e.flapBack.v === 0) return;
    damp(e.flap, front, front > e.flap.v ? 0.05 : 0.12, dt);
    damp(e.flapBack, back, back > e.flapBack.v ? 0.05 : 0.12, dt);
    for (const f of [e.flap, e.flapBack]) {
      f.v = Math.max(0, f.v);
      if (f.v < 1e-4) f.v = f.vel = 0;
    }
    e.parts.hinge.rotation.y = -e.flap.v;
    e.parts.backHinge.rotation.y = e.flapBack.v;
    this.fitSpine(e);
  }

  /** A book's turn about its own spine axis, as the flaps feel it. */
  private turnOf(e: Entry, onShelf: number, lean: number) {
    const s = this.spin;
    const tour = (e.index === s.index ? s.yaw : 0) + this.tilt.yaw * lean + e.spinAngle;
    const shelf = (Math.PI / 2) * (1 - Math.pow(e.yaw.v, 1.6)) + this.tilt.yaw * lean + e.spinAngle;
    return lerp(tour, shelf, onShelf);
  }

  /**
   * The key light moves between the tour (upper left) and the shelf (nearly
   * frontal, a little above and left); the backdrop comes a touch closer and
   * its shadows get crisper and a little darker on the shelf.
   */
  private updateLight(dt: number) {
    // A detail page and the cart are lit like the tour.
    const mix = (this.reduced ? (this.released ? 1 : 0) : smoothstep(0, 1, this.gate)) * (1 - this.detailMix) * (1 - this.cartState.mix);
    this.shelfLight = mix;
    const wallZ = lerp(WALL_Z, SHELF_WALL_Z, mix);
    this.wall.position.z = wallZ;
    const target = this.key.target.position;
    target.set(0, lerp(0, this.baselineY + this.fitHeight / 2, mix), wallZ);
    this.key.position.copy(TOUR_LIGHT).lerp(SHELF_LIGHT, mix).add(target);
    this.key.target.updateMatrixWorld();
    // Reading, the room dims a little under the lamp.
    const dim = this.read.index >= 0 ? this.read.mix.v * this.read.open.v : 0;
    this.key.intensity = lerp(1.75, 1.45, mix) * (1 - 0.6 * dim);
    this.hemi.intensity = this.hemiBase * (1 - 0.5 * dim);

    const sc = this.key.shadow.camera;
    const halfX = lerp(70, this.visW / 2 + 12, mix);
    const halfY = lerp(50, this.visH / 2 + 8, mix);
    if (Math.abs(sc.right - halfX) > 0.01 || Math.abs(sc.top - halfY) > 0.01) {
      sc.left = -halfX;
      sc.right = halfX;
      sc.top = halfY;
      sc.bottom = -halfY;
      sc.updateProjectionMatrix();
    }
    this.wallSoft.uRadiusMul.value = lerp(3.2, 2.7, mix);

    const k = dt > 0 ? 1 - Math.exp(-dt / 0.25) : 1;
    const wall = this.wall.material;
    const goal = lerp(SHADOW_OPACITY[this.theme], SHELF_SHADOW_OPACITY[this.theme], mix);
    wall.opacity += (goal - wall.opacity) * k;
  }

  /**
   * Edition effects for the book the page points at: the hologram fades in
   * and out at 6/s, the sound waves come in at 20/s and die away at 10/s
   * (Stripe Press), the paperback form eases in and out; the hologram's glow
   * and wobble breathe on a few slow sines.
   */
  private updateEditions(dt: number) {
    const fx = this.fx;
    const on = this.clock >= fx.onAt;
    // The audiobook shows only its sound waves (no hologram static under them).
    const holoGoal = fx.kind === "ebook" && on ? 1 : 0;
    const radioGoal = fx.kind === "audiobook" && on ? 1 : 0;
    if (this.reduced) {
      fx.holo = holoGoal;
      fx.radio = radioGoal;
    } else {
      fx.holo += (holoGoal - fx.holo) * Math.min(1, dt * 6);
      fx.radio += (radioGoal - fx.radio) * Math.min(1, dt * (radioGoal > fx.radio ? 20 : 10));
      if (fx.holo < 1e-3 && !holoGoal) fx.holo = 0;
      if (fx.radio < 1e-3 && !radioGoal) fx.radio = 0;
    }
    if (fx.holo > 0 || fx.radio > 0) fx.time += this.reduced ? 0 : dt;
    const t = fx.time;
    const u = this.fxShared;
    u.uFxTime.value = t;
    u.uFxMouse.value.lerp(this.fxMouse.set(this.pointer.x, this.pointer.y), Math.min(1, dt * 11.5));
    u.uFxBoost.value = 0.3 * fx.holo * (0.5 * (0.5 * Math.sin(1.7 * t) + 0.3 * Math.sin(2.9 * t) + 0.2 * Math.sin(0.7 * t)) + 0.5);
    u.uFxWaveAmp.value = 0.6 + (0.5 * (0.4 * Math.sin(0.8 * t) + 0.35 * Math.sin(1.3 * t + 2.1) + 0.25 * Math.sin(2.7 * t + 0.5)) + 0.5) * 0.8;
    u.uFxChromT.value = 0.5 * Math.sin(1.3 * t + 2.1) + 0.5;

    for (const e of this.entries) {
      const mine = e.index === fx.index;
      e.fxU.uFxHolo.value = mine ? fx.holo : 0;
      e.fxU.uFxRadio.value = mine ? fx.radio : 0;
      // The waves need a board with vertices to push: swap the fine one in while they play.
      const fine = e.fxU.uFxRadio.value > 0;
      const geo = fine ? this.frontFine : e.parts.back.geometry === this.boardOpen ? this.boardOpen : this.geometry;
      if (e.parts.front.geometry !== geo) e.parts.front.geometry = geo;

      const softGoal = mine && fx.kind === "paperback" && on ? 1 : 0;
      if (e.soft.v !== softGoal || e.soft.vel !== 0) {
        if (this.reduced) {
          e.soft.v = softGoal;
          e.soft.vel = 0;
        } else {
          damp(e.soft, softGoal, 0.32, dt);
          if (Math.abs(e.soft.v - softGoal) < 1e-3 && Math.abs(e.soft.vel) < 1e-3) {
            e.soft.v = softGoal;
            e.soft.vel = 0;
          }
        }
        this.applySize(e);
        // A seam of light runs up the cover as it changes (down as it changes back).
        e.fxU.uFxSeam.value = e.soft.v > 0.002 && e.soft.v < 0.998 ? e.soft.v : 0;
      }
    }
  }

  /**
   * Đọc thử, per frame: the book coming (mix) and opening; closing, the board
   * comes down before the book goes back; once open, the first spread turns
   * in; the turning leaf; and the reading lamp following the pointer.
   */
  private updateReading(dt: number) {
    const R = this.read;
    if (R.index < 0) {
      this.lamp.intensity = 0;
      return;
    }
    const instant = this.reduced;
    const goalMix = R.closing ? (R.open.v < 0.2 ? 0 : 1) : 1;
    if (instant) R.mix.v = goalMix;
    else damp(R.mix, goalMix, R.closing ? 0.3 : 0.4, dt);
    const was = R.open.v;
    const goalOpen = !R.closing && R.mix.v > 0.6 ? 1 : 0;
    if (instant) R.open.v = goalOpen;
    else damp(R.open, goalOpen, 0.26, dt);
    // The cover starts up and lies down open; closing, the boards meet.
    if (goalOpen && was < 0.04 && R.open.v >= 0.04) this.onReader?.({ type: "opening" });
    if (goalOpen && was < 0.86 && R.open.v >= 0.86) this.onReader?.({ type: "opened" });
    if (R.closing && was > 0.07 && R.open.v <= 0.07) this.onReader?.({ type: "shut" });
    // Once open, it turns in to the spread it was opened at; from then on the reader turns the pages.
    if (!R.closing && R.open.v > 0.93 && !this.reader.turning && R.start >= 0) {
      if (this.reader.spread < R.start) this.reader.turnPage(1);
      else if (this.reader.spread > R.start) this.reader.turnPage(-1);
      else R.start = -1;
    }
    this.reader.update(dt, this.reduced);
    if (R.closing && R.mix.v < 0.003) {
      this.reader.detach();
      this.shutParts(this.entries[R.index]);
      R.index = -1;
      R.closing = false;
      R.mix.v = R.mix.vel = R.open.v = R.open.vel = 0;
      R.zoom.v = R.zoom.vel = 0;
      R.zoomOn = false;
      this.lamp.intensity = 0;
      this.onReader?.({ type: "closed" });
      return;
    }
    // Up close: in once the book is open, out before it shuts; the view follows the pointer over the spread.
    const zoomGoal = R.zoomOn && !R.closing && R.open.v > 0.9 ? 1 : 0;
    if (instant) R.zoom.v = zoomGoal;
    else damp(R.zoom, zoomGoal, 0.32, dt);
    if (R.zoom.v < 1e-4 && !zoomGoal) R.zoom.v = R.zoom.vel = 0;
    const follow = instant ? 1 : 1 - Math.exp(-7 * dt);
    R.pan.u += (R.panGoal.u - R.pan.u) * follow;
    R.pan.v += (R.panGoal.v - R.pan.v) * follow;
    // The lamp: a warm pool of light following the pointer over the open pages.
    const e = this.entries[R.index];
    const at = this.spreadPoint(this.pointer.x, this.pointer.y);
    const target = at ? e.group.localToWorld(at.clone()) : e.group.localToWorld(new THREE.Vector3(-e.w / 2 - this.readGap(e) / 2, 0, 0));
    if (this.lampAim.lengthSq() === 0 || instant) this.lampAim.copy(target);
    else this.lampAim.lerp(target, 1 - Math.exp(-6 * dt));
    this.lamp.target.position.copy(this.lampAim);
    this.lamp.target.updateMatrixWorld();
    this.lamp.position.set(this.lampAim.x - 10, this.lampAim.y + 26, this.lampAim.z + 60);
    // Warm, not glaring: brighter and the paper would burn out white under it, taking the print's thin strokes
    // (and its contrast) with it.
    this.lamp.intensity = 1.5 * R.mix.v * R.open.v;
  }

  /* ----------------------------- cart ------------------------------ */

  /**
   * The cart's stack this frame: fills `cartPoses` (book index → one pose
   * per copy showing, top copy first) and returns how far the page's own
   * books have slid away to make room (0..1).
   */
  private updateCart(cart: SceneCart, dt: number): number {
    const S = this.cartState;
    const L = this.layout!;
    const now = this.clock;
    if (!S.open) {
      S.open = true;
      S.openedAt = now;
      // Open before the scene came up (the cart's URL loaded): no page turns first.
      S.nextDropAt = now + (cart.mix >= 0.999 ? CART_LEAD_LOADED : CART_LEAD);
      S.seed = 0;
      S.pan.v = S.pan.vel = 0;
      S.scale.v = S.scale.vel = 0;
      this.cartLines.clear();
    }
    S.mix = clamp(cart.mix, 0, 1);
    for (const poses of this.cartPoses.values()) this.cartPool.push(...poses);
    this.cartPoses.clear();
    this.cartHoverBox.index = -1;

    const card = cart.card;
    const wide = card.w > 1 && card.h > 1;
    const wanted = cart.stack && wide ? cart.lines.filter((l) => l.qty > 0 && this.entries[l.index]) : [];
    const wantedAt = new Map(wanted.map((l, order) => [l.index, order]));
    const reduced = this.reduced;

    // Lines taken out of the cart: their copies rise away, one after another (top first). Leaving the page, the whole
    // stack slides away instead (top first).
    let k = 0;
    for (const st of [...this.cartLines.values()].sort((a, b) => a.order - b.order)) {
      if (wantedAt.has(st.index) || st.goneAt !== null) continue;
      if (!cart.stack) {
        st.goneAt = now + k++ * 0.045;
        continue;
      }
      let j = 0;
      for (const c of st.copies) {
        if (c.goneAt !== null) continue;
        // One still waiting to drop in (or no motion wanted) just goes.
        c.goneAt = c.bornAt === null || reduced ? -Infinity : now + j++ * CART_GONE_STAGGER;
      }
    }
    // The stack the cart opened with builds in its own places; copies that come later open a place as they fall.
    const opening = now < S.openedAt + CART_LEAD;
    wanted.forEach((l, order) => {
      let st = this.cartLines.get(l.index);
      if (st && st.goneAt !== null) {
        // Put back while the stack was sliding away (the cart opened again): it comes in again.
        this.cartLines.delete(l.index);
        st = undefined;
      }
      if (!st) {
        st = { index: l.index, order, copies: [], goneAt: null, dueAt: Math.max(now, S.openedAt + CART_LEAD), pull: spring(0) };
        this.cartLines.set(l.index, st);
      }
      st.order = order;
      const qty = Math.min(l.qty, CART_MAX_COPIES);
      const live = st.copies.filter((c) => c.goneAt === null);
      // More copies: on top of the line's own. Fewer: the top ones are taken out.
      for (let j = live.length; j < qty; j++) {
        st.copies.unshift({
          seed: ++S.seed,
          slot: opening,
          bornAt: reduced ? -Infinity : null,
          tuck: false,
          fall: 0,
          fallS: 0,
          goneAt: null,
          out: false,
          y0: null,
          lift: 0,
        });
      }
      for (let j = 0; j < live.length - qty; j++) {
        const c = live[j];
        c.goneAt = c.bornAt === null || reduced ? -Infinity : now + j * CART_GONE_STAGGER;
      }
    });

    // A copy taken out: how long it takes to be gone (risen away, its place closed up).
    const outFor = (c: CartCopy) => (c.out ? Math.max(CART_PULL_S * 0.6 + CART_LIFT_S, CART_PULL_S + CART_CLOSE_S) : CART_LIFT_S);
    // Gone for good: copies risen away, lines slid away or emptied.
    for (const st of [...this.cartLines.values()]) {
      if (st.goneAt !== null) {
        if (now - st.goneAt > CART_OUT_S) this.cartLines.delete(st.index);
        continue;
      }
      st.copies = st.copies.filter((c) => c.goneAt === null || (c.goneAt !== -Infinity && now - c.goneAt <= outFor(c)));
      if (!st.copies.length && !wantedAt.has(st.index)) this.cartLines.delete(st.index);
    }

    /* -------- scale: the longest book spans most of the card; a tall pile shrinks a little, then pans -------- */
    const cardX = (card.cx - L.width / 2) / this.pxPerCm;
    const cardY = this.pxToY(card.cy);
    const cardW = card.w / this.pxPerCm;
    const cardH = card.h / this.pxPerCm;
    let longest = REF_HEIGHT;
    let widest = 0;
    let thick = 0;
    for (const l of wanted) {
      const e = this.entries[l.index];
      longest = Math.max(longest, e.book.dims.h);
      widest = Math.max(widest, e.w);
      thick += Math.min(l.qty, CART_MAX_COPIES) * this.caseThickness(e);
    }
    // The spines face the reader from in front of the card's plane: aim them, not the books' middles, at the card
    // (seen in perspective, a pile left of the middle would otherwise sit too far left, and look larger).
    const toFace = (this.camDist - 0.5 * (widest || 15) * (S.scale.v || 1)) / this.camDist;
    if (wanted.length) {
      const byWidth = (cardW * CART_FILL * toFace) / longest;
      const goal = Math.max(byWidth * 0.62, Math.min(byWidth, (cardH * 0.78) / Math.max(1, thick)));
      if (S.scale.v === 0 || reduced) {
        S.scale.v = goal;
        S.scale.vel = 0;
      } else damp(S.scale, goal, 0.35, dt);
    }
    const s = S.scale.v || 1;

    /* -------- dropping in: one copy after another from the bottom of the pile up -------- */
    const lines = [...this.cartLines.values()].sort((a, b) => a.order - b.order);
    const shown = (c: CartCopy) => c.bornAt !== null && (c.goneAt === null || now < c.goneAt);
    if (!reduced) {
      let all = 0;
      let building = false;
      for (const st of lines) {
        all += st.copies.length;
        if (st.copies.some((c) => c.slot && c.bornAt === null)) building = true;
      }
      // The stack building as the cart opens takes a second or so however many books; later copies come quicker.
      const stagger = building ? clamp(1.1 / Math.max(1, all), 0.07, 0.13) : 0.1;
      drop: for (let i = lines.length - 1; i >= 0; i--) {
        const st = lines[i];
        if (st.goneAt !== null) continue;
        for (let j = st.copies.length - 1; j >= 0; j--) {
          const c = st.copies[j];
          if (c.bornAt !== null || c.goneAt !== null) continue;
          // Each once its cover and spine are in (or after 2.5 s regardless), the ones under it first.
          const ready = this.entries[st.index].smallState === "done" || now >= st.dueAt + 2.5;
          if (!ready || now < S.nextDropAt) break drop;
          c.bornAt = now;
          // Books lying above its place already: it comes down in front of the pile, and slides back in.
          c.tuck = st.copies.slice(0, j).some(shown) || lines.slice(0, i).some((o) => o.goneAt === null && o.copies.some(shown));
          S.nextDropAt = now + stagger;
        }
      }
    }

    // Each copy's room in the pile: kept while it waits (as the cart opens), else opening as it falls; closing up
    // once a copy taken out has left it.
    const roomOf = (c: CartCopy) => {
      if (c.goneAt !== null && now >= c.goneAt) {
        if (c.goneAt === -Infinity) return 0;
        const t = now - c.goneAt;
        if (c.out) {
          const u = clamp((t - CART_PULL_S) / CART_CLOSE_S, 0, 1);
          return 1 - u * u;
        }
        return 1 - easeInOutCubic(clamp(t / CART_LIFT_S, 0, 1));
      }
      if (c.slot || c.bornAt === -Infinity) return 1;
      if (c.bornAt === null) return 0;
      return easeInOutCubic(clamp((now - c.bornAt) / ((c.fallS || CART_FALL_S) * 0.8), 0, 1));
    };

    /* -------- the pile: lines stacked from the bottom of where it lies, centred on the card -------- */
    const heights = new Map<number, number>();
    let pileH = 0;
    for (const st of lines) {
      const T = this.caseThickness(this.entries[st.index]) * s;
      const h = T * st.copies.reduce((n, c) => n + roomOf(c), 0);
      heights.set(st.index, h);
      pileH += h;
    }
    const centre = (cardY - cardH * 0.04) * toFace;
    const middleX = cardX * toFace;
    const avail = cardH * 0.86;
    const range = Math.max(0, (pileH - avail) / 2);
    let bottom = centre - pileH / 2;
    const targets = new Map<number, number>();
    for (let i = lines.length - 1; i >= 0; i--) {
      const st = lines[i];
      const h = heights.get(st.index) ?? 0;
      targets.set(st.index, bottom + h / 2);
      bottom += h;
    }
    // A pile taller than the card pans: to the line pointed at, else with the mouse over the card (top shows the top).
    let panGoal = 0;
    let panning = false;
    if (range > 0 && cart.hover >= 0 && targets.has(cart.hover)) {
      panGoal = clamp(centre - targets.get(cart.hover)!, -range, range);
      panning = true;
    } else if (range > 0) {
      const py = ((1 - this.pointer.y) / 2) * L.height;
      const px = ((this.pointer.x + 1) / 2) * L.width;
      if (Math.abs(px - card.cx) < card.w / 2 && Math.abs(py - card.cy) < card.h / 2) {
        panGoal = (2 * clamp((py - (card.cy - card.h / 2)) / card.h, 0, 1) - 1) * range;
        panning = true;
      }
    }
    if (!panning) panGoal = range > 0 ? clamp(S.pan.v, -range, range) : 0;
    if (reduced) S.pan.v = panGoal;
    else damp(S.pan, panGoal, 0.2, dt);

    // Above the card's top edge (where the canvas is cut off), at the spines' depth: books drop from there and rise
    // away past it. Falling the card's height takes CART_FALL_S; shorter falls take less, as under gravity.
    const cardTop = (cardY + cardH / 2) * toFace;
    const gravity = (2 * cardH) / (CART_FALL_S * CART_FALL_S);
    // The key light throws a book's shadow down (and to the right) onto the backdrop, the further the nearer the book
    // is to the reader: a book comes in from, and goes away to, where that is out of sight too, past the card's top
    // edge as seen on the backdrop (no shadow there without its book).
    const wallZ = this.wall.position.z;
    const wallTop = ((cardY + cardH / 2) * (this.camDist - wallZ)) / this.camDist;
    const light = this.key.position;
    const aim = this.key.target.position;
    const slope = (light.y - aim.y) / Math.max(1, light.z - aim.z);
    const box = this.cartHoverBox;
    for (const st of lines) {
      const e = this.entries[st.index];
      const T = this.caseThickness(e) * s;
      const W = e.w * s;
      const len = e.book.dims.h * s;
      const h = heights.get(st.index) ?? 0;
      damp(st.pull, st.goneAt === null && cart.hover === st.index ? 1 : 0, 0.16, dt);
      const pull = st.pull.v;
      const slide = st.goneAt === null ? 0 : easeInCubic(clamp((now - st.goneAt) / CART_OUT_S, 0, 1));
      // Clear of the card's top edge, however a book is tipped.
      const above = cardTop + T + 0.25 * W;
      // ...and its shadow too (a penumbra's width more), for a book brought `ahead` out in front of the pile.
      const unseen =(ahead: number) => Math.max(above, wallTop + slope * (0.5 * W + 0.3 * pull * W + ahead - wallZ) + T / 2 + 0.1 * W + 2);
      const poses: Pose[] = [];
      let top = (targets.get(st.index) ?? centre) + S.pan.v + h / 2;
      for (const c of st.copies) {
        const room = roomOf(c);
        const slotY = top - (room * T) / 2;
        top -= room * T;
        if (c.bornAt === null || c.goneAt === -Infinity) continue;
        const hsh = hash01(e.book.id * 31 + c.seed * 7);
        const hsh2 = hash01(e.book.id * 17 + c.seed * 13 + 5);
        let dy = 0;
        let dz = 0;
        let tip = 0;
        let wobble = 0;
        if (c.goneAt !== null && now >= c.goneAt) {
          // Taken out: slid out in front of the pile first if books lie on it, then up and away, spine first.
          if (c.y0 === null) {
            c.y0 = slotY;
            c.out =
              st.copies.slice(0, st.copies.indexOf(c)).some(shown) ||
              lines.some((o) => o.order < st.order && o.goneAt === null && o.copies.some(shown));
            c.lift = Math.max(above + T, unseen(c.out ? 1.05 * W : 0)) - slotY;
          }
          const t = now - c.goneAt;
          const r = easeInCubic(clamp((t - (c.out ? CART_PULL_S * 0.6 : 0)) / CART_LIFT_S, 0, 1));
          dy = c.y0 - slotY + c.lift * r;
          dz = c.out ? 1.05 * W * easeOutCubic(clamp(t / CART_PULL_S, 0, 1)) : 0;
          tip = -10 * deg * r;
        } else if (c.bornAt !== -Infinity) {
          const t = now - c.bornAt;
          if (c.fallS === 0) {
            c.fall = Math.max(T, unseen(c.tuck ? 1.05 * W : 0) - slotY);
            c.fallS = clamp(Math.sqrt((2 * c.fall) / gravity), 0.22, 0.9);
          }
          const u = clamp(t / c.fallS, 0, 1);
          if (c.tuck) {
            // Brought down in front of the pile, slowing to its place, then slid back into it.
            dy = c.fall * (1 - easeOutCubic(u));
            dz = 1.05 * W * (1 - easeInOutCubic(clamp((t - c.fallS) / CART_TUCK_S, 0, 1)));
            tip = CART_DROP_TIP * 0.5 * (1 - u);
          } else {
            // Falling, gathering speed, tipped a little and levelling out as it lands; then a little bounce.
            dy = c.fall * (1 - u * u);
            const b = (t - c.fallS) / CART_BOUNCE_S;
            if (b > 0 && b < 1) dy += CART_BOUNCE * T * 4 * b * (1 - b);
            tip = CART_DROP_TIP * (0.7 + 0.3 * hsh) * (1 - u * u);
          }
          wobble = (hsh2 - 0.5) * 8 * deg * (1 - u);
        }
        const p = this.cartPool.pop() ?? { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), scale: 1 };
        p.pos.set(
          middleX + (hsh - 0.5) * 0.03 * len + pull * 0.035 * len - slide * (cardW * 0.72 + len),
          slotY + dy,
          pull * 0.3 * W + dz,
        );
        // A real pile is never quite square: each copy a little off, a little turned.
        this.cartTip.setFromAxisAngle(X_AXIS, tip);
        this.cartYaw.setFromAxisAngle(Y_AXIS, (hsh2 - 0.5) * 2.6 * deg + wobble);
        p.quat.copy(this.cartTip).multiply(this.cartYaw).multiply(CART_Q);
        p.scale = s;
        poses.push(p);
        // The line pointed at: where its copies lie (for what is shown beside it).
        if (cart.hover === st.index && st.goneAt === null && c.goneAt === null && dy === 0 && dz === 0) {
          const lo = box.index === st.index ? box.min : box.min.set(Infinity, Infinity, Infinity);
          const hi = box.index === st.index ? box.max : box.max.set(-Infinity, -Infinity, -Infinity);
          box.index = st.index;
          lo.set(Math.min(lo.x, p.pos.x - len / 2), Math.min(lo.y, p.pos.y - T / 2), Math.min(lo.z, p.pos.z - W / 2));
          hi.set(Math.max(hi.x, p.pos.x + len / 2), Math.max(hi.y, p.pos.y + T / 2), Math.max(hi.z, p.pos.z + W / 2));
        }
      }
      if (poses.length) this.cartPoses.set(st.index, poses);
    }
    return easeInCubic(S.mix);
  }

  /** A shut book's case as a box, in the book's own space. */
  private caseBox(e: Entry, out: THREE.Matrix4) {
    const T = this.caseThickness(e) * lerp(1, 0.9, e.soft.v);
    const bulge = e.spineBulge;
    return out.makeScale(e.w + bulge, e.book.dims.h, T).setPosition(-bulge / 2, 0, 0);
  }

  /** Book `e`'s shadow as box `i` of the shared shadow boxes: its case, where it (or the copy `at`) stands. */
  private shadowBox(e: Entry, i: number, at: THREE.Object3D = e.group) {
    at.updateMatrix();
    this.shadowBoxes.setMatrixAt(i, this.boxWorld.multiplyMatrices(at.matrix, this.caseBox(e, this.boxLocal)));
  }

  /**
   * The same for a book whose boards swing: a box a part (the boards and the page block are boxes; one round the
   * spine), from box `i` on. Returns the next free box.
   */
  private shadowParts(e: Entry, i: number) {
    const { front, hinge, back, backHinge, spine, pages } = e.parts;
    e.group.updateMatrix();
    front.updateMatrix();
    hinge.updateMatrix();
    back.updateMatrix();
    backHinge.updateMatrix();
    spine.updateMatrix();
    pages.updateMatrix();
    const g = e.group.matrix;
    const boxes = this.shadowBoxes;
    boxes.setMatrixAt(i++, this.boxWorld.multiplyMatrices(g, this.boxLocal.multiplyMatrices(hinge.matrix, front.matrix)));
    boxes.setMatrixAt(i++, this.boxWorld.multiplyMatrices(g, this.boxLocal.multiplyMatrices(backHinge.matrix, back.matrix)));
    boxes.setMatrixAt(i++, this.boxWorld.multiplyMatrices(g, pages.matrix));
    boxes.setMatrixAt(i++, this.boxWorld.multiplyMatrices(g, this.boxLocal.multiplyMatrices(spine.matrix, SPINE_BOX)));
    return i;
  }

  /** Draw book `e` in one call (see bookMesh.ts) or as its parts; `swinging`: its boards are (the block's first and last faces show). */
  private drawAs(e: Entry, inOne: boolean, swinging: boolean) {
    if (e.inOne !== inOne) {
      e.inOne = inOne;
      e.one.visible = inOne;
      const { hinge, backHinge, spine, pages } = e.parts;
      hinge.visible = backHinge.visible = spine.visible = pages.visible = !inOne;
    }
    const geometry = swinging ? this.inOne.flapping : this.inOne.shut;
    if (e.one.geometry !== geometry) e.one.geometry = geometry;
  }

  /** Copy `j` of a book in the cart: the book itself first, then clones (made as needed, shut). */
  private cartCopy(e: Entry, j: number): THREE.Group {
    if (j === 0) return e.group;
    let c = this.cartClones.get(e.index);
    if (!c || c.stamp !== e.sizeStamp) {
      if (c) for (const g of c.groups) this.scene.remove(g);
      c = { stamp: e.sizeStamp, groups: [] };
      this.cartClones.set(e.index, c);
    }
    while (c.groups.length < j) {
      // A copy lies shut, as its book does in the pile: the book in one draw again (the same material: the same
      // pictures, the same parts), and a box the size of its case to point at.
      const g = new THREE.Group();
      const one = new THREE.Mesh(this.inOne.shut, e.one.material);
      one.frustumCulled = false;
      one.raycast = () => {};
      one.onBeforeRender = e.one.onBeforeRender;
      const hit = new THREE.Mesh(this.shadowBoxes.geometry, this.shadowBoxes.material);
      this.caseBox(e, hit.matrix).decompose(hit.position, hit.quaternion, hit.scale);
      hit.visible = false;
      hit.userData.index = e.index;
      g.add(one, hit);
      g.visible = false;
      this.scene.add(g);
      c.groups.push(g);
    }
    return c.groups[j - 1];
  }

  /** The cart has closed: put the copies away. */
  private endCart() {
    const S = this.cartState;
    S.open = false;
    S.mix = 0;
    this.cartLines.clear();
    for (const poses of this.cartPoses.values()) this.cartPool.push(...poses);
    this.cartPoses.clear();
    for (const c of this.cartClones.values()) for (const g of c.groups) g.visible = false;
  }

  /* ---------------------------- frame ------------------------------ */

  private rowPoses: Pose[] = [];
  /** The books last focused, and the featured book the tour is at (a weak device keeps only its neighbours sharp). */
  private focused: number[] = [];
  private tourAt = 0;
  private tourPose: Pose = { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), scale: 1 };
  private fxMouse = new THREE.Vector2();
  private tmpQuat = new THREE.Quaternion();
  private sideQuat = new THREE.Quaternion();

  render(frame: SceneFrame) {
    if (!this.layout || this.disposed) return;
    this.lastFrame = frame;
    const n = this.entries.length;
    const dt = clamp(frame.dt, 0, 0.05);
    // A page's transition under way (a book opening or closing, the cart coming or going, a book dropping back into
    // the tour): its frames come first, the textures after (see `turn`).
    const { detail: d, cart: c } = frame;
    if ((d && d.mix > 0.001 && d.mix < 0.999) || (c && c.mix > 0.001 && c.mix < 0.999) || frame.dropIn) this.hold(150);
    // Half-way through the tour, or a view of the row (a book's page, the cart): its covers are wanted (see `rowHeld`).
    if (this.rowHeld && (frame.t > (this.featuredCount - 1) / 2 || (d && (d.mix > 0 || d.from)) || (c && c.mix > 0))) this.wantRow();
    if (this.quality.tier === "low" && this.featuredCount > 0) {
      const at = clamp(Math.round(frame.t), 0, this.featuredCount - 1);
      if (at !== this.tourAt) {
        this.tourAt = at;
        this.focus(this.focused);
      }
    }
    if (this.rowPoses.length !== n) {
      this.rowPoses = Array.from({ length: n }, () => ({ pos: new THREE.Vector3(), quat: new THREE.Quaternion(), scale: 1 }));
    }
    const F = this.featuredCount;
    const instant = this.reduced;
    // (A book handed over by another page is on its way from the start.)
    const det = frame.detail && (frame.detail.mix > 0 || frame.detail.from) ? frame.detail : null;
    this.detailMix = det ? clamp(det.mix, 0, 1) : 0;
    this.carried = !!det?.from;
    this.detailItems.clear();
    if (det) for (const it of det.items) this.detailItems.set(it.index, it);

    // Scroll-speed boost for the featured turn (decays over 0.6 s).
    this.turnSpeed = Math.max(smoothstep(1, 2.5, frame.speed), this.turnSpeed - dt / 0.6);

    /* -------- hand-off: the tour's last book (the seed) carries the tour into the row, and back -------- */
    const into = F > 0 ? clamp((frame.t - (F - 1)) / HANDOFF_SPAN, 0, 1) : 1;
    // Which way the page is heading through the last section decides (as it does where the scroll comes to rest);
    // resting at either end, that end.
    const aim = F > 0 ? clamp((frame.aim ?? frame.t) - (F - 1), 0, 1) : 1;
    const goalWas = this.handGoal;
    if (F === 0 || aim >= 1 || (aim > this.lastAim && aim > HAND_ENTER)) this.handGoal = 1;
    else if (aim <= 0 || (aim < this.lastAim && aim < HAND_LEAVE)) this.handGoal = 0;
    this.lastAim = aim;
    if (this.handGoal !== goalWas) {
      // A chosen book far along the row: the seed goes in (or comes out) in the middle instead of at its own place
      // off the screen — coming while it isn't in the row yet, leaving while it still is.
      this.viaMiddle =
        F > 0 &&
        !instant &&
        (this.handGoal === 1 ? this.hand < SEAT_TO && this.seedOffScreen(this.sel) : this.hand >= SEAT_TO && this.seedOffScreen(this.centre));
    }
    if (this.entries[this.seed].slot < 0) this.viaMiddle = false;
    // The book the row stands round: through the middle, the seed until it is in (coming) or from once the chosen book
    // has turned back in (leaving); otherwise the selection. Out of sight the row is just there; in sight it glides.
    const centre = !this.viaMiddle
      ? this.sel
      : this.handGoal === 1
        ? this.hand < HOLD_AT
          ? this.seed
          : this.sel
        : this.hand <= LEAVE_GLIDE_AT
          ? this.seed
          : this.sel;
    if (centre !== this.centre) {
      this.centre = centre;
      if (this.gate < 0.01) this.offsetPrimed = false;
      else {
        this.glideRequested = true;
        this.glideSlow = this.viaMiddle;
      }
    }
    if (instant || F === 0) this.hand = this.handGoal;
    else if (this.hand < this.handGoal) {
      let next = Math.min(this.handGoal, this.hand + dt / HAND_IN_S);
      // Through the middle it waits there, the row up, until the row has glided on to the chosen book.
      if (this.viaMiddle && !(this.centre === this.sel && this.rowArrived())) next = Math.min(next, Math.max(this.hand, HOLD_AT));
      this.hand = next;
    } else if (this.hand > this.handGoal) {
      let next = Math.max(this.handGoal, this.hand - dt / HAND_OUT_S);
      // Through the middle it waits, the row up, until the row has glided back to the seed.
      if (this.viaMiddle && !(this.centre === this.seed && this.rowArrived())) next = Math.max(next, Math.min(this.hand, HOLD_AT));
      this.hand = next;
    }
    if (this.hand === this.handGoal) this.viaMiddle = false;
    const hand = this.hand;
    // The page is on the shelf once the row is on its way up; leaving, until the seed sets off back.
    this.released = this.handGoal === 1 ? hand >= 0.3 : hand >= 0.55;
    // The selected book stands out once the row stands; leaving, it turns back in before anything else moves. The
    // selection itself stays: coming back down, the same book comes out again.
    this.settled = this.handGoal === 1 && hand >= SETTLE_AT && !(this.viaMiddle && hand <= HOLD_AT);
    this.gate = smootherstep(RISE_FROM, RISE_TO, hand);
    if (!this.released && this.drag.active) {
      this.drag.active = false;
      this.drag.offset = 0;
    }

    const settle = (s: Spring, goal: number, time: number) => {
      if (!instant) return damp(s, goal, time, dt);
      s.v = goal;
      s.vel = 0;
    };
    // The seed's way from the tour to its seat: drops in first, turns spine-out on the way and slides over last.
    const seat = smootherstep(0, SEAT_TO, hand);
    const seatTurn = smoothstep(0, 1, Math.min(1, seat * 1.15));
    // The row stands back while it assembles and steps forward as the book turns out.
    const rowBack = -(1 - smootherstep(CLOSER_FROM, 1, hand)) * this.camDist * 0.18;

    /* -------- first visit: nudge the row once to show it can be pulled -------- */
    this.clock += dt;
    this.updateSpin(frame, dt);
    this.updateLight(dt);
    this.updateEditions(dt);
    // The cart page: its stack, and how far the page's own books have slid away to make room.
    const cart = frame.cart ?? null;
    let cartSlide = 0;
    if (cart) cartSlide = this.updateCart(cart, dt);
    else if (this.cartState.open) this.endCart();
    this.updateReading(dt);
    if (this.settled && !this.nudged && !this.drag.active && !instant && hand >= 1) {
      this.nudged = true;
      this.nudge = { start: this.clock + 0.35 };
    }
    let pulling = this.drag.active;
    if (this.nudge && !this.drag.active) {
      const i = (this.clock - this.nudge.start) / 1.1;
      if (i >= 1 || !this.settled) {
        this.nudge = null;
        this.drag.offset = 0;
      } else if (i > 0) {
        const dir = this.neighbourDist(1) !== null ? 1 : -1;
        const d = this.neighbourDist(dir) ?? 0;
        const k = i < 0.32 ? 1 - (1 - i / 0.32) ** 3 : 1 - easeInOutCubic((i - 0.32) / 0.68);
        this.drag.offset = -dir * d * 0.42 * k;
        pulling = true;
      }
    }

    /* -------- the row glides so the selected book (or the seed, on its way) stands in the middle -------- */
    const { target, pinned } = this.rowTarget(this.centre, pulling);
    if (!this.offsetPrimed || instant) {
      this.offset.v = target;
      this.offset.vel = 0;
      this.offsetPrimed = true;
      this.glide = null;
      this.glideRequested = false;
    } else if (pulling) {
      this.glide = null;
      damp(this.offset, target, ROW_DRAG_SMOOTH, dt);
    } else {
      if (this.glideRequested) {
        // A new selection: glide over on a minimum-jerk curve that picks up the
        // row's current speed. Longer jumps take longer (0.3–0.9 s); the
        // hand-off's glides through the middle take their time (0.6–1.3 s).
        this.glideRequested = false;
        const e0 = this.offset.v - target;
        const distPx = Math.abs(e0) * this.pxPerCm;
        const slow = this.glideSlow;
        this.glideSlow = false;
        if (distPx > 0.5) {
          const span = Math.max(900, this.rowSpan * this.pxPerCm);
          const base = slow ? clamp(0.5 + distPx / 1400, 0.6, 1.3) : 0.3 + 0.6 * Math.min(1, distPx / span);
          const toward = Math.max(0, -Math.sign(e0) * this.offset.vel);
          const T = toward > 0 ? Math.max(0.16, Math.min(base, (2.5 * Math.abs(e0)) / toward)) : base;
          const carry = this.offset.vel * T;
          const cap = (-Math.sign(e0) * carry > 0 ? 2.5 : 1) * Math.abs(e0);
          this.glide = { target, e0, m0: clamp(carry, -cap, cap), T, elapsed: 0 };
        } else this.glide = null;
      }
      const g = this.glide;
      if (g && Math.abs(g.target - target) > 1e-4) this.glide = null; // resized mid-glide
      if (this.glide) {
        const c = this.glide;
        c.elapsed += dt;
        const k = Math.min(1, c.elapsed / c.T);
        const k2 = k * k;
        const k3 = k2 * k;
        const k4 = k3 * k;
        const k5 = k4 * k;
        this.offset.v = target + c.e0 * (1 - 10 * k3 + 15 * k4 - 6 * k5) + c.m0 * (k - 6 * k3 + 8 * k4 - 3 * k5);
        this.offset.vel = (c.e0 * (-30 * k2 + 60 * k3 - 30 * k4) + c.m0 * (1 - 18 * k2 + 32 * k3 - 15 * k4)) / c.T;
        if (k >= 1) this.glide = null;
      } else if (pinned) bounce(this.offset, target, ROW_SMOOTH, ROW_SPRING_DAMPING, dt);
      else damp(this.offset, target, ROW_SMOOTH, dt);
    }
    if (!this.glide && Math.abs(this.offset.v - target) < 1e-3 && Math.abs(this.offset.vel) < 1e-3) {
      this.offset.v = target;
      this.offset.vel = 0;
    }

    /* -------- each book's turn: only the selected one is cover-out -------- */
    const dragging = pulling;
    const centreSlot = this.entries[this.sel].slot + (pulling ? this.dragFraction() : 0);
    const approach = dt > 0 ? 1 - Math.exp(-dt / YAW_TAU) : 0;
    // During a glide the turns are timed to land with the row.
    const glideTau = this.glide ? clamp((this.glide.T - this.glide.elapsed) * 0.35, YAW_HELD, 0.36) : 0;
    let sum = 0;
    for (const e of this.entries) {
      const goal = !this.settled || e.slot < 0 || this.empty
        ? 0
        : dragging
          ? smoothstep(0, 1, 1 - Math.abs(centreSlot - e.slot))
          : e.index === this.sel
            ? 1
            : 0;
      if (instant) e.yaw.v = goal;
      else if (dragging || glideTau > 0) {
        damp(e.yaw, goal, dragging ? YAW_HELD : glideTau, dt);
        e.yaw.v = clamp(e.yaw.v, 0, 1);
      } else {
        e.yaw.v += (goal - e.yaw.v) * approach;
        e.yaw.vel = 0;
        if (Math.abs(goal - e.yaw.v) < 1e-4) e.yaw.v = goal;
      }
      sum += e.yaw.v;
    }
    // Keep the total cover-out amount at one book's worth: as one book turns
    // in, the other turns out at the same rate, so the row keeps its length
    // and books further along don't shuffle.
    settle(this.mass, this.settled ? 1 : 0, 0.2);
    if (sum > 1e-6 && Math.abs(sum - this.mass.v) > 1e-9) {
      const k = this.mass.v / sum;
      for (const e of this.entries) e.yaw.v *= k;
    }

    /* -------- rising into the row: a wave out from the book in the middle (sinking: in towards it) -------- */
    const seedSlot = Math.max(0, this.entries[this.centre].slot);
    const startY = -this.visH / 2 - 2;
    for (const e of this.entries) {
      // Spines glide to their places as a filtered row closes up.
      if (instant) e.base.v = this.rowBase[e.index];
      else damp(e.base, this.rowBase[e.index], 0.34, dt);
      if (e.index === this.seed && e.slot >= 0) {
        e.rise.v = 1;
        continue;
      }
      // Left out by a filter: sinks away quickly.
      if (e.slot < 0) {
        if (instant) e.rise.v = 0;
        else damp(e.rise, 0, 0.16, dt);
        if (e.rise.v < 1e-3) e.rise.v = e.rise.vel = 0;
        continue;
      }
      const d = Math.abs(e.slot - seedSlot);
      const lag = 0.05 + Math.min(d, 24) * 0.018;
      if (instant) e.rise.v = this.gate;
      else damp(e.rise, this.gate, lag, dt);
      if (this.handGoal === 0) e.rise.v = Math.min(e.rise.v, this.gate);
    }

    /* -------- poses -------- */
    // Nothing matches: the row sinks out of sight (and comes back up once something does).
    if (instant) {
      this.emptySink.v = this.empty ? 1 : 0;
      this.emptySink.vel = 0;
    } else damp(this.emptySink, this.empty ? 1 : 0, 0.3, dt);
    const sinkY = (this.visH * 0.75 + 30) * this.emptySink.v * this.emptySink.v;
    const sunk = this.emptySink.v > 0.999;
    // Each turned book pushes its neighbours aside by half of its extra width.
    let totalHalf = 0;
    const halves = this.bySlot.map((e) => {
      const h = this.openHalf(e) * e.yaw.v;
      totalHalf += h;
      return h;
    });
    const hoverRate = dt;
    let leftHalf = 0;
    for (let s = 0; s < this.bySlot.length; s++) {
      const e = this.bySlot[s];
      const push = leftHalf - (totalHalf - leftHalf - halves[s]);
      leftHalf += halves[s];

      // Hover: the book under the cursor eases forward with a slight overshoot
      // (any spine on the shelf, or the featured book on the tour).
      const hovering = !det && e.index === this.hovered && (this.released ? e.index !== this.sel : e.index < F);
      e.hover = hovering ? Math.min(1, e.hover + hoverRate / 0.3) : Math.max(0, e.hover - hoverRate * 2);
      const hz = this.hoverLift(e);

      const yaw = e.yaw.v;
      const scale = 1 + (this.faceFit(e) - 1) * yaw;
      const low = 1 - e.rise.v;
      const seatY = this.baselineY + (e.book.dims.h * scale) / 2;
      const drop = (seatY - startY + e.book.dims.h * 0.5) * (1 + 0.15 * (1 - Math.exp(-Math.abs(e.slot - seedSlot) / 8)));
      const p = this.rowPoses[e.index];
      p.pos.set(
        (e.base.v * (1 + 0.1 * low * low) + push) + this.offset.v,
        seatY - drop * low * low - sinkY,
        FACE_FORWARD * yaw - SPINE_BACK * (1 - yaw) + HOVER_FORWARD * hz + rowBack,
      );
      p.quat.slerpQuaternions(SPINE_OUT, COVER_OUT, Math.pow(yaw, 1.6));
      p.scale = scale;
    }
    // Books a filter has left out sink from where they stood.
    for (const e of this.entries) {
      if (e.slot >= 0 || e.rise.v <= 0) continue;
      const low = 1 - e.rise.v;
      const seatY = this.baselineY + e.book.dims.h / 2;
      const p = this.rowPoses[e.index];
      p.pos.set(e.base.v + this.offset.v, seatY - (seatY - startY + e.book.dims.h * 0.5) * low * low - sinkY, -SPINE_BACK + rowBack);
      p.quat.copy(SPINE_OUT);
      p.scale = 1;
    }

    // The books lean a little towards the mouse (fully on the tour, a quarter on the shelf).
    const tk = instant ? 0 : 1 - Math.exp(-4 * dt);
    this.tilt.yaw += (0.16 * this.pointer.x - this.tilt.yaw) * tk;
    this.tilt.pitch += (-0.1 * this.pointer.y - this.tilt.pitch) * tk;

    let checksum = 0;
    let boxes = 0;
    const halfW = this.visW / 2;
    for (const e of this.entries) {
      const row = this.rowPoses[e.index];
      // The seed carries the tour into the row, unless a filter has left it out of the row.
      const isSeed = e.index === this.seed && F > 0 && e.slot >= 0;
      const featured = e.index < F;
      let visible: boolean;
      let lean = 0.25;
      // On the tour only the book in front casts: one that has slid off the
      // top would otherwise throw a stray shadow down over the titles.
      let casts = true;
      if (isSeed) {
        // The seed carries the hand-off: tour pose → its seat in the row (held in the middle of the screen meanwhile).
        const tour = this.tourPose;
        this.featuredPose(e, frame, dt, tour, into > 0 || hand > 0);
        tour.pos.z += HOVER_FORWARD * tour.scale * this.hoverLift(e) * (1 - seat);
        lean = lerp(1, 0.25, seat);
        if (seat > 0) {
          // Its seat may be off the screen (another book is selected): then it leaves by (and comes back from) the
          // nearer edge, and only takes its real place once it is out of sight.
          const edge = ((this.visW / 2) * (this.camDist - row.pos.z)) / this.camDist + (e.w * row.scale) / 2 + 1;
          const rx = seat < 1 ? clamp(row.pos.x, -edge, edge) : row.pos.x;
          const xw = seat * seat * (3 - 2 * seat);
          e.group.position.set(lerp(tour.pos.x, rx, xw), lerp(tour.pos.y, row.pos.y, seat), lerp(tour.pos.z, row.pos.z, seat));
          this.tmpQuat.slerpQuaternions(tour.quat, row.quat, seatTurn);
          e.group.quaternion.copy(this.tmpQuat);
          e.group.scale.setScalar(lerp(tour.scale, row.scale, seat));
        } else {
          e.group.position.copy(tour.pos);
          e.group.quaternion.copy(tour.quat);
          e.group.scale.setScalar(tour.scale);
        }
        visible = (seat > 0 && !sunk) || (seat < 1 && Math.abs(frame.t - e.index) < 2.2);
        casts = seat > 0 || Math.abs(frame.t - e.index) < 0.6;
      } else if (e.rise.v > 0.001) {
        e.group.position.copy(row.pos);
        e.group.quaternion.copy(row.quat);
        e.group.scale.setScalar(row.scale);
        const reach = (e.w * row.scale) / 2 + 2;
        visible = !sunk && Math.abs(row.pos.x) < halfW + reach;
        // Reset the tour pose so a featured book re-enters the tour cleanly.
        if (featured) e.turn = 1;
      } else if (featured && !(this.released && e.slot < 0)) {
        // (A featured book a shelf filter has left out stays away while the shelf shows.)
        this.featuredPose(e, frame, dt, this.tourPose, false);
        this.tourPose.pos.z += HOVER_FORWARD * this.tourPose.scale * this.hoverLift(e);
        e.group.position.copy(this.tourPose.pos);
        e.group.quaternion.copy(this.tourPose.quat);
        e.group.scale.setScalar(this.tourPose.scale);
        visible = Math.abs(frame.t - e.index) < 2.2;
        casts = Math.abs(frame.t - e.index) < 0.6;
        lean = 1;
      } else {
        visible = false;
      }

      // Detail page: books on their panels; the rest of the home page sinks away.
      let onPanel = false;
      if (det) {
        const item = this.detailItems.get(e.index);
        if (item) {
          onPanel = true;
          const p = this.detPose;
          this.detailPose(e, item, dt, p);
          // The opened book comes over from where it stood: here (the tour, the shelf), or on another page's shelf.
          if (e.index === det.origin && det.mix < 1 && (visible || det.from)) {
            if (det.from) this.placeCarried(e, det.from);
            const k = det.mix;
            e.group.position.lerp(p.pos, k);
            e.group.quaternion.slerp(p.quat, k);
            e.group.scale.setScalar(lerp(e.group.scale.x, p.scale, k));
          } else {
            e.group.position.copy(p.pos);
            e.group.quaternion.copy(p.quat);
            e.group.scale.setScalar(p.scale);
          }
          visible = true;
          casts = Math.abs(item.o) < 0.8;
          lean = 1;
        } else if (visible) {
          // The shelf row sinks out of sight; tour books (off screen above or
          // below the one that was opened) just go, or one would fall through.
          const s = det.sink;
          if (s >= 0.999 || e.rise.v <= 0.001) visible = false;
          else e.group.position.y -= (this.visH * 0.9 + e.book.dims.h) * s * s;
        }
      }
      // The cart page: the book lies in the stack, or slides away to the left to make room.
      let stacked = false;
      if (cart) {
        const poses = this.cartPoses.get(e.index);
        if (poses) {
          const p = poses[0];
          e.group.position.copy(p.pos);
          e.group.quaternion.copy(p.quat);
          e.group.scale.setScalar(p.scale);
          visible = true;
          casts = true;
          stacked = true;
        } else if (visible) {
          if (cartSlide >= 0.999) visible = false;
          else e.group.position.x -= (this.visW * 0.7 + e.w * e.group.scale.x) * cartSlide;
        }
      }
      // Đọc thử: the book comes to the reader and opens; on the shelf the others sink away meanwhile.
      let reading = false;
      const R = this.read;
      if (R.index >= 0 && R.mix.v > 0.0005) {
        if (e.index === R.index) {
          const m = easeInOutCubic(clamp(R.mix.v, 0, 1));
          const p = this.readPose;
          this.readingPose(e, p);
          if (visible) {
            e.group.position.lerp(p.pos, m);
            e.group.quaternion.slerp(p.quat, m);
            e.group.scale.setScalar(lerp(e.group.scale.x, p.scale, m));
          } else {
            e.group.position.copy(p.pos);
            e.group.quaternion.copy(p.quat);
            e.group.scale.setScalar(p.scale);
          }
          visible = true;
          casts = true;
          reading = true;
        } else if (visible && R.sinkOthers) {
          const k = clamp(R.mix.v * 1.5, 0, 1);
          if (k >= 0.999) visible = false;
          else e.group.position.y -= (this.visH * 0.9 + e.book.dims.h) * k * k;
        }
      }
      if (!onPanel) e.onPanel = false;
      if (e.index === this.leaveOut) visible = false;
      e.group.visible = visible;
      if (!visible) {
        e.turnAngle = Number.NaN;
        continue;
      }
      // In one draw (see bookMesh.ts), unless it is being read or shows an edition: then as its parts, which can.
      const inParts = R.index === e.index || e.fxU.uFxHolo.value > 0 || e.fxU.uFxRadio.value > 0 || e.soft.v > 0;
      if (inParts === e.inOne) this.drawAs(e, !inParts, false);
      if (reading) {
        // Opening (or open): the front board swings over and lies down by the back one; no lean, no flutter.
        e.flap.v = e.flap.vel = e.flapBack.v = e.flapBack.vel = 0;
        const m = easeInOutCubic(clamp(this.read.open.v, 0, 1));
        this.openParts(e, m);
        e.parts.backHinge.rotation.y = 0;
        e.turnAngle = Number.NaN;
        this.reader.pose(this.read.open.v, m);
      } else if (stacked) {
        // Lying in the pile: shut, and still (no lean towards the mouse).
        if (e.flap.v !== 0 || e.flapBack.v !== 0) {
          e.flap.v = e.flap.vel = e.flapBack.v = e.flapBack.vel = 0;
          e.parts.hinge.rotation.y = 0;
          e.parts.backHinge.rotation.y = 0;
          this.fitSpine(e);
        }
        e.turnAngle = Number.NaN;
      } else {
        // Into the cart (or out of it): one turn round on the spot, the covers swinging out with it.
        e.spinAngle = 0;
        if (e.cartSpin) {
          const t = (this.clock - e.cartSpin.at) / (e.cartSpin.dir > 0 ? 0.9 : 0.45);
          if (t >= 1) e.cartSpin = null;
          else {
            e.spinAngle = e.cartSpin.dir * easeInOutCubic(clamp(t, 0, 1)) * Math.PI * 2;
            e.group.quaternion.multiply(this.cartYaw.setFromAxisAngle(Y_AXIS, e.spinAngle));
          }
        }
        this.applyTilt(e.group.quaternion, this.reduced ? 0 : lean);
        const shelfness = onPanel ? 0 : isSeed ? seatTurn : e.rise.v > 0.001 ? 1 : 0;
        this.updateFlap(e, this.turnOf(e, shelfness, lean), lerp(1, SHELF_FLAP_GAIN, shelfness), dt);
      }
      // Its shadow: boxes among the rest's (one draw for all) — one round it while it is shut, one a part while its
      // boards swing — and its own parts only while it is read (its leaves' shadows fall among theirs).
      const swinging = e.flap.v > 0.004 || e.flapBack.v > 0.004;
      const own = casts && reading;
      if (e.meshes[0].castShadow !== own) for (const m of e.meshes) m.castShadow = own;
      if (casts && !own) {
        if (swinging) boxes = this.shadowParts(e, boxes);
        else this.shadowBox(e, boxes++);
      }
      // The page block's endpapers lie against the boards unless the book opens: not drawn while it is shut.
      e.flyleaf.visible = reading || swinging;
      this.drawAs(e, e.inOne, swinging);
      const g = e.group;
      checksum +=
        (e.index + 1) *
        (g.position.x * 1.3 + g.position.y * 1.7 + g.position.z * 1.1 + g.quaternion.x * 3 + g.quaternion.y * 5 + g.quaternion.z * 7 + g.quaternion.w * 11 + g.scale.x * 13 + e.flap.v * 17 + e.flapBack.v * 19 + e.soft.v * 23);
    }

    // The cart's extra copies (clones of their books); the rest stay put away.
    const used = new Set<THREE.Group>();
    if (cart) {
      for (const [index, poses] of this.cartPoses) {
        const e = this.entries[index];
        for (let j = 1; j < poses.length; j++) {
          const g = this.cartCopy(e, j);
          const p = poses[j];
          g.position.copy(p.pos);
          g.quaternion.copy(p.quat);
          g.scale.setScalar(p.scale);
          g.visible = true;
          used.add(g);
          this.shadowBox(e, boxes++, g);
          checksum += (index + 1) * (j + 1) * (p.pos.x * 1.3 + p.pos.y * 1.7 + p.pos.z * 1.1 + p.quat.x * 3 + p.quat.y * 5 + p.quat.w * 11 + p.scale * 13);
        }
      }
    }
    for (const c of this.cartClones.values()) for (const g of c.groups) if (!used.has(g)) g.visible = false;

    if (boxes || this.shadowBoxes.count) {
      // (Only the boxes in use are sent to the GPU.)
      const matrices = this.shadowBoxes.instanceMatrix;
      this.shadowBoxes.count = boxes;
      matrices.clearUpdateRanges();
      matrices.addUpdateRange(0, boxes * 16);
      matrices.needsUpdate = true;
    }
    // A book's page is showing: the shaders its parts will want (an edition pointed at, the book opened to read).
    if (this.detailMix > 0.5 && !this.partsWarm) void this.warmParts();

    // Nothing is drawn before the scene's shaders are compiled (see `precompile`): the frame would wait for them.
    if (!this.compiled) return;

    // Draw only when something moved (a still shelf costs nothing).
    const statics = [
      this.textureVersion,
      this.layout.width,
      this.layout.height,
      this.wall.material.opacity.toFixed(3),
      this.shelfLight.toFixed(4),
      // The edition effects animate on their own clock.
      this.fx.holo > 0 || this.fx.radio > 0 ? `${this.fx.holo.toFixed(3)}:${this.fx.radio.toFixed(3)}:${this.fx.time.toFixed(3)}` : "",
      // Reading: the leaf, the lamp and arriving pages move on their own.
      this.read.index >= 0 ? `${this.clock.toFixed(4)}:${this.reader.changes}` : "",
    ].join("|");
    const still = statics === this.lastStatic && Math.abs(checksum - this.lastChecksum) < 1e-6;
    this.govern(!still);
    if (still) return;
    this.lastStatic = statics;
    this.lastChecksum = checksum;
    if (this.gl) this.takeTurn(this.gl, this.layout);
    this.renderer.render(this.scene, this.camera);
    if (this.screen) this.show(this.screen);
  }

  /* --------------------------- dispose ----------------------------- */

  /**
   * `release` also gives the GPU context back now rather than whenever the canvas is collected (browsers keep only a
   * handful alive): for a canvas thrown away with the scene. A canvas that stays in the page — a route the router
   * keeps hidden and shows again — must keep its context, or the next scene made on it fails.
   */
  dispose({ release = false }: { release?: boolean } = {}) {
    this.disposed = true;
    window.clearTimeout(this.rowTimer);
    this.abort.abort();
    // Work waiting for a turn goes on, sees the scene has gone and lets its picture go.
    for (const go of this.turns.splice(0)) go();
    for (const e of this.entries) {
      for (const m of [e.cover, e.spine, e.back, e.edge, e.frontEdge, e.endpaper, e.flyleaf]) {
        if (m.map !== this.blank) m.map?.dispose();
        m.dispose();
      }
      // Tinted edges share the edge textures; dispose only the materials.
      for (const m of e.ownEdges) m.dispose();
    }
    this.blank.dispose();
    this.edgeV.map?.dispose();
    this.edgeH.map?.dispose();
    this.edgeV.dispose();
    this.edgeH.dispose();
    this.renderer.domElement.removeEventListener("webglcontextrestored", this.onRestored);
    for (const e of this.entries) e.one.material.dispose();
    this.inOne.shut.dispose();
    this.inOne.flapping.dispose();
    this.depth.dispose();
    this.shadowBoxes.geometry.dispose();
    (this.shadowBoxes.material as THREE.Material).dispose();
    this.shadowBoxes.dispose();
    this.geometry.dispose();
    this.boardOpen.dispose();
    this.frontFine.dispose();
    this.reader.dispose();
    this.pageGeometry.dispose();
    this.spineGeometry.dispose();
    this.wall.geometry.dispose();
    this.wall.material.dispose();
    this.uploads.dispose();
    if (this.gl) {
      // The renderer stays for the page's other shelves: only what three made for this scene's lights goes.
      this.key.shadow.dispose();
      this.lamp.shadow.dispose();
      returnGl(this.gl);
      return;
    }
    this.room.dispose();
    this.renderer.dispose();
    if (release) this.renderer.forceContextLoss();
  }
}
