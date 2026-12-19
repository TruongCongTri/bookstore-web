import * as THREE from "three";
import type { Quality } from "./quality";
import { roomLight } from "./roomLightMap";

/**
 * One WebGL context for every shelf of a page.
 *
 * A context of its own cost each shelf a new device in the GPU's process, its shaders compiled again and a room light
 * of its own: the page waited on that at every shelf scrolled to (a fifth of a second each on a laptop, the GPU's
 * process busy throughout), and a browser keeps only a handful of contexts alive. Here the scenes take turns at one
 * renderer: each draws its frame into this hidden canvas and copies it to its own, a 2D canvas in the page that
 * scrolls with it. The context, the programs and the room's light are made once, and kept a moment after the last
 * shelf has gone (the next page's shelves, or these again on Back, find them there).
 */
export interface SharedGl {
  renderer: THREE.WebGLRenderer;
  /** The room's light (see roomLightMap.ts); made again when a lost context comes back. */
  room: THREE.WebGLCubeRenderTarget;
  /** The pixel ratio the scenes draw at: one for all of them (frame times settle it, see BookScene.govern). */
  dpr: number;
  /** What the canvas was last sized for, so scenes of one size (a page's shelves) never resize it. */
  width: number;
  height: number;
  ratio: number;
}

let shared: (SharedGl & { users: number; restored: () => void }) | null = null;
let letGo = 0;

/** Takes a place at the shared renderer (made on the first call); `returnGl` gives it back. */
export function borrowGl(first: Quality): SharedGl {
  window.clearTimeout(letGo);
  if (!shared) {
    const canvas = document.createElement("canvas");
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: first.antialias, alpha: true, powerPreference: first.powerPreference });
    const made = {
      renderer,
      room: roomLight(renderer),
      dpr: 0,
      width: 0,
      height: 0,
      ratio: 0,
      users: 0,
      // (Before the scenes' own listeners, which are added later: they find the new light here. The old light isn't
      // disposed: what it held went with the old context.)
      restored: () => {
        made.room = roomLight(renderer);
        made.width = made.height = made.ratio = 0;
      },
    };
    canvas.addEventListener("webglcontextrestored", made.restored);
    shared = made;
  }
  shared.users++;
  return shared;
}

export function returnGl(gl: SharedGl) {
  if (gl !== shared || --shared.users > 0) return;
  // Not at once: a page's shelves come and go as it scrolls, and the next page's are made after this one's have gone.
  letGo = window.setTimeout(() => {
    if (!shared || shared.users > 0) return;
    shared.renderer.domElement.removeEventListener("webglcontextrestored", shared.restored);
    shared.room.dispose();
    shared.renderer.dispose();
    shared.renderer.forceContextLoss();
    shared = null;
  }, 4000);
}
