/*
 * How much the 3D shelf asks of the device. A strong laptop gets the full
 * picture (sharp, anti-aliased, fine soft shadows, big textures); a phone or
 * a weak laptop a lighter one (fewer pixels, coarser shadows, smaller
 * textures, less memory) so it keeps moving smoothly. The tier is a first
 * guess from what the browser says about the device and its GPU, and from a
 * quick measure of its processor; while the scene runs, its frame times
 * correct it (see BookScene's resolution governor).
 * `?quality=low|mid|high` forces one, for testing.
 */

export type QualityTier = "low" | "mid" | "high";

export interface Quality {
  tier: QualityTier;
  /** Device pixels per CSS pixel at most, and the least the governor may drop to. */
  maxDpr: number;
  minDpr: number;
  antialias: boolean;
  powerPreference: WebGLPowerPreference;
  /** Shadow map size (px) and taps of the soft shadow filter on the backdrop. */
  shadowMap: number;
  shadowTaps: number;
  anisotropy: number;
  /** Texture sizes (px): a spine's height, a cover's longer side (everyday and sharp), a typeset back's height, a reader page's width. */
  spine: number;
  coverSmall: number;
  coverSharp: number;
  back: number;
  page: number;
  /** How many sharp covers stay loaded at once. */
  sharpKept: number;
}

const TIERS: Record<QualityTier, Omit<Quality, "tier" | "maxDpr">> = {
  high: {
    minDpr: 1,
    antialias: true,
    powerPreference: "high-performance",
    shadowMap: 2048,
    shadowTaps: 16,
    anisotropy: 8,
    spine: 1024,
    coverSmall: 360,
    coverSharp: 1024,
    back: 1024,
    page: 1024,
    sharpKept: 6,
  },
  mid: {
    minDpr: 0.85,
    antialias: true,
    powerPreference: "high-performance",
    shadowMap: 1024,
    shadowTaps: 12,
    anisotropy: 4,
    spine: 768,
    coverSmall: 320,
    coverSharp: 1024,
    back: 768,
    page: 1024,
    sharpKept: 4,
  },
  low: {
    minDpr: 0.65,
    antialias: false,
    powerPreference: "default",
    shadowMap: 1024,
    shadowTaps: 8,
    anisotropy: 2,
    spine: 512,
    coverSmall: 256,
    coverSharp: 768,
    back: 640,
    page: 768,
    sharpKept: 3,
  },
};

/** GPUs known to struggle with a full-screen, high-DPI WebGL scene, and ones that don't. */
const WEAK_GPU = /swiftshader|llvmpipe|software|mali-[4t]|mali-g(31|51|52|57)|adreno \(tm\) [2-5]\d\d|adreno [2-5]\d\d|powervr|intel.*(hd graphics|gma)|intel\(r\) hd/i;
const STRONG_GPU = /apple m\d|apple gpu|nvidia|geforce|rtx|radeon (rx|pro)|adreno \(tm\) [7-8]\d\d|adreno [7-8]\d\d|mali-g7[1-9]|mali-g[6-9]\d\d|immortalis|iris xe|arc/i;

function forced(): QualityTier | null {
  try {
    const q = new URLSearchParams(window.location.search).get("quality");
    return q === "low" || q === "mid" || q === "high" ? q : null;
  } catch {
    return null;
  }
}

let gpu: string | undefined;

/**
 * What the GPU calls itself (unmasked where the browser allows). Asked once a page: the answer comes from the GPU's
 * process, which the page waits on — and that process is at its busiest as a scene is made (a shelf scrolled to: a
 * fifth of a second of the page's time, each).
 */
function gpuName(gl: WebGLRenderingContext | WebGL2RenderingContext): string {
  if (gpu !== undefined) return gpu;
  try {
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    gpu = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? "");
  } catch {
    gpu = "";
  }
  return gpu;
}

let cpuSpeed: number | undefined;

/**
 * How quick the CPU is, in sorts of a thousand numbers a millisecond: a typed array's sort is native code in every
 * engine, so this is the processor's speed, not the JIT's warm-up. The better of two 3 ms tries (a hitch only ever
 * slows one), measured once. A recent laptop does about 15; a budget phone a few.
 */
function cpuSpeedNow(): number {
  if (cpuSpeed !== undefined) return cpuSpeed;
  const n = 1024;
  const src = new Float64Array(n);
  const work = new Float64Array(n);
  let s = 0x9e3779b9;
  for (let i = 0; i < n; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    src[i] = s / 4294967296;
  }
  const tryFor = (ms: number) => {
    let k = 0;
    const t0 = performance.now();
    let t = t0;
    do {
      work.set(src);
      work.sort();
      k++;
      t = performance.now();
    } while (t - t0 < ms);
    return k / (t - t0);
  };
  cpuSpeed = Math.max(tryFor(3), tryFor(3));
  return cpuSpeed;
}

function deviceScore() {
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  const small = Math.min(window.screen.width, window.screen.height) < 600;
  const memory = nav.deviceMemory ?? (coarse ? 4 : 8);
  const cores = nav.hardwareConcurrency || 4;
  // Memory, cores, and whether it is a phone (a small, dense screen: many pixels to fill on a mobile GPU).
  let score = 0;
  score += memory >= 8 ? 2 : memory >= 4 ? 1 : -1;
  score += cores >= 8 ? 1 : cores <= 4 ? -1 : 0;
  if (coarse) score -= 1;
  if (small) score -= 1;
  if (nav.connection?.saveData) score -= 2;
  return { score, coarse };
}

/** A slow processor holds the whole page back (styles, layout, the scene's own work), however good the GPU. */
function cpuPenalty() {
  const cpu = cpuSpeedNow();
  return cpu < 3 ? 4 : cpu < 6 ? 2 : 0;
}

function build(tier: QualityTier, coarse: boolean): Quality {
  const dpr = window.devicePixelRatio || 1;
  // Phones have very dense screens: past ~2x the extra pixels cost more than they show.
  const cap = tier === "high" ? 2 : tier === "mid" ? 1.5 : coarse ? 1.25 : 1;
  const base = TIERS[tier];
  return { tier, ...base, maxDpr: Math.max(base.minDpr, Math.min(dpr, cap)) };
}

const tierOf = (score: number): QualityTier => (score >= 3 ? "high" : score >= 0 ? "mid" : "low");

/** A first guess at the device's tier, before the scene's WebGL context exists (it decides anti-aliasing). */
export function guessQuality(): Quality {
  const { score, coarse } = deviceScore();
  return build(forced() ?? tierOf(score + 1 - cpuPenalty()), coarse);
}

/**
 * A weak device, as far as is known: the verdict of a scene on the page (its tier, which it keeps on <html> as
 * `data-perf`), else the first guess. For what would rather not add to the page's own thread's work there: a
 * page's crossing (lib/pageTransition.ts), a large mark's growth (MotifMark's `whole`).
 */
export const weakDevice = () => (document.documentElement.dataset.perf ?? guessQuality().tier) === "low";

/**
 * The tier once the GPU can be asked its name: a known-weak GPU (integrated
 * graphics of a few years ago, an entry-level phone, a software renderer)
 * comes down, a strong one goes up. Anti-aliasing and power preference stay
 * as the context was made.
 */
export function refineQuality(first: Quality, gl: WebGLRenderingContext | WebGL2RenderingContext): Quality {
  if (forced()) return first;
  const { score, coarse } = deviceScore();
  const gpu = gpuName(gl);
  const tier = tierOf(score - cpuPenalty() + (STRONG_GPU.test(gpu) ? 2 : 0) - (WEAK_GPU.test(gpu) ? 3 : 0));
  return { ...build(tier, coarse), antialias: first.antialias, powerPreference: first.powerPreference };
}
