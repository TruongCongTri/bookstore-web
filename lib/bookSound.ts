import { paperFlap, paperPeel, paperTexture } from "./paperSound";

/**
 * The reader's sounds, made rather than recorded (as on Stripe Press, but
 * synthesized). A page's own: the tick as it comes away from the page under
 * it, its swish through the air — following the page as it moves, louder
 * and brighter the faster — and the soft slap as it lands on the others
 * (see `paperSound`). A hardcover's: opening, the spine's creak and crack,
 * the cover's swish and the woody thud of the board laid down; closing, the
 * board coming over and the clap of the boards meeting. Silent until the
 * reader's first click, key or touch (browsers only let pages play sound
 * after one), and switchable off (remembered in this browser).
 */

const KEY = "sanho-sound";

let ctx: AudioContext | null = null;
let noise: AudioBuffer | null = null;
let unlocked = false;
/** The paper's sounds, made for this context's sample rate: a few takes of each, so no two turns sound the same. */
let paper: { sr: number; texture: AudioBuffer; peel: AudioBuffer[]; flap: AudioBuffer[] } | null = null;
/** The swish of the page moving: one looping sheet of paper sound, its level following the page. */
let swish: { src: AudioBufferSourceNode; lp: BiquadFilterNode; gain: GainNode; until: number } | null = null;

const listeners = new Set<() => void>();

export function soundOn(): boolean {
  try {
    return localStorage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
}

export function setSoundOn(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? "on" : "off");
  } catch {
    /* private mode */
  }
  if (!on) stopSwish();
  listeners.forEach((l) => l());
}

export function subscribeSound(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

// Sound starts only after the reader has interacted with the page.
if (typeof window !== "undefined") {
  const unlock = () => {
    unlocked = true;
    for (const t of ["pointerdown", "keydown", "touchstart"]) window.removeEventListener(t, unlock, true);
    if (ctx?.state === "suspended") void ctx.resume().catch(() => undefined);
  };
  for (const t of ["pointerdown", "keydown", "touchstart"]) window.addEventListener(t, unlock, { capture: true, passive: true });
}

function audio(): AudioContext | null {
  if (!unlocked || !soundOn() || typeof window === "undefined") return null;
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === "suspended") void ctx.resume().catch(() => undefined);
  return ctx;
}

/** One second of white noise, shared by every sound. */
function noiseBuffer(ac: AudioContext) {
  if (!noise || noise.sampleRate !== ac.sampleRate) {
    noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return noise;
}

/** A burst of filtered noise. */
function burst(
  ac: AudioContext,
  at: number,
  dur: number,
  filter: { type: BiquadFilterType; from: number; to?: number; q?: number },
  peak: number,
  attack = 0.01,
) {
  const src = ac.createBufferSource();
  src.buffer = noiseBuffer(ac);
  src.playbackRate.value = 0.8 + Math.random() * 0.4;
  const f = ac.createBiquadFilter();
  f.type = filter.type;
  f.Q.value = filter.q ?? 0.8;
  f.frequency.setValueAtTime(filter.from, at);
  if (filter.to) f.frequency.exponentialRampToValueAtTime(filter.to, at + dur);
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(peak, at + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  src.connect(f).connect(g).connect(ac.destination);
  src.start(at, Math.random() * 0.5);
  src.stop(at + dur + 0.05);
}

/** A creak: a narrow band of noise, stuttering as glue and thread give. */
function creak(ac: AudioContext, at: number, dur: number, freq: number, peak: number) {
  const src = ac.createBufferSource();
  src.buffer = noiseBuffer(ac);
  const bp = ac.createBiquadFilter();
  bp.type = "bandpass";
  bp.Q.value = 7;
  bp.frequency.setValueAtTime(freq, at);
  bp.frequency.linearRampToValueAtTime(freq * 0.78, at + dur);
  // Stutter: the level chopped by a slowing square wave.
  const chop = ac.createGain();
  chop.gain.value = 0.5;
  const lfo = ac.createOscillator();
  lfo.type = "square";
  lfo.frequency.setValueAtTime(38, at);
  lfo.frequency.linearRampToValueAtTime(19, at + dur);
  const depth = ac.createGain();
  depth.gain.value = 0.5;
  lfo.connect(depth).connect(chop.gain);
  const env = ac.createGain();
  env.gain.setValueAtTime(0.0001, at);
  env.gain.exponentialRampToValueAtTime(peak, at + dur * 0.35);
  env.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  src.connect(bp).connect(chop).connect(env).connect(ac.destination);
  src.start(at, Math.random() * 0.5);
  src.stop(at + dur + 0.05);
  lfo.start(at);
  lfo.stop(at + dur + 0.05);
}

/** A low, quickly fading tone (the body of a thud). */
function thump(ac: AudioContext, at: number, from: number, to: number, dur: number, peak: number) {
  const o = ac.createOscillator();
  o.type = "sine";
  o.frequency.setValueAtTime(from, at);
  o.frequency.exponentialRampToValueAtTime(to, at + dur);
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(peak, at + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g).connect(ac.destination);
  o.start(at);
  o.stop(at + dur + 0.05);
}

/* ------------------------------ paper ------------------------------ */

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

function toBuffer(ac: AudioContext, data: Float32Array) {
  const b = ac.createBuffer(1, data.length, ac.sampleRate);
  b.getChannelData(0).set(data);
  return b;
}

function paperSounds(ac: AudioContext) {
  if (!paper || paper.sr !== ac.sampleRate) {
    const sr = ac.sampleRate;
    paper = {
      sr,
      texture: toBuffer(ac, paperTexture(sr)),
      peel: [0, 1, 2].map(() => toBuffer(ac, paperPeel(sr))),
      flap: [0, 1, 2].map(() => toBuffer(ac, paperFlap(sr))),
    };
  }
  return paper;
}

/** Make the paper's sounds before the first page turns, while the page is idle (a book is opening). */
export function warmPaper() {
  const ac = audio();
  if (!ac || paper?.sr === ac.sampleRate) return;
  const make = () => {
    const c = audio();
    if (c) paperSounds(c);
  };
  if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(make, { timeout: 700 });
  else setTimeout(make, 150);
}

/** One take of a sound, `gain` loud at `rate`, through a lowpass at `bright` Hz if given. */
function playTake(ac: AudioContext, takes: AudioBuffer[], gain: number, rate: number, bright?: number) {
  const src = ac.createBufferSource();
  src.buffer = takes[Math.floor(Math.random() * takes.length)];
  src.playbackRate.value = rate;
  const g = ac.createGain();
  g.gain.value = gain;
  if (bright) {
    const lp = ac.createBiquadFilter();
    lp.type = "lowpass";
    lp.Q.value = 0.5;
    lp.frequency.value = bright;
    src.connect(lp).connect(g);
  } else src.connect(g);
  g.connect(ac.destination);
  src.start(ac.currentTime + 0.002);
}

/** A page taken up to turn: it comes away from the one under it — crisper by a corner (`corner` 0..1), which flexes most. */
export function playPeel(corner = 0) {
  const ac = audio();
  if (!ac) return;
  const u = clamp01(corner);
  playTake(ac, paperSounds(ac).peel, 0.26 + 0.12 * u, (0.9 + 0.2 * Math.random()) * (1 + 0.08 * u));
}

/**
 * The page moving — `speed` 0..1, told each frame it moves: the swish of
 * paper through the air, louder and brighter the faster, dying away when it
 * stops (or when nothing more is told: a tab gone quiet).
 */
export function paperMotion(speed: number) {
  const ac = audio();
  if (!ac) return;
  const u = clamp01(speed);
  const now = ac.currentTime;
  if (!swish || now > swish.until) {
    if (u < 0.02) return;
    stopSwish();
    const src = ac.createBufferSource();
    src.buffer = paperSounds(ac).texture;
    src.loop = true;
    const lp = ac.createBiquadFilter();
    lp.type = "lowpass";
    lp.Q.value = 0.6;
    lp.frequency.value = 1500;
    const gain = ac.createGain();
    gain.gain.value = 0;
    src.connect(lp).connect(gain).connect(ac.destination);
    src.start(now, Math.random() * 1.8);
    swish = { src, lp, gain, until: Infinity };
  }
  const s = swish;
  for (const param of [s.lp.frequency, s.src.playbackRate, s.gain.gain]) param.cancelScheduledValues(now);
  s.lp.frequency.setTargetAtTime(1300 + 7500 * u, now, 0.03);
  s.src.playbackRate.setTargetAtTime(0.85 + 0.3 * u, now, 0.05);
  s.gain.gain.setTargetAtTime(0.65 * u ** 1.1, now, 0.025);
  s.gain.gain.setTargetAtTime(0, now + 0.1, 0.06);
  s.until = now + 0.6;
  try {
    s.src.stop(now + 0.7);
  } catch {
    /* already stopping */
  }
}

/** The page landing on the others (`speed` 0..1: how hard): the soft slap of the air pushed out from under it. */
export function playFlap(speed = 0.5) {
  const ac = audio();
  if (!ac) return;
  const u = clamp01(speed);
  playTake(ac, paperSounds(ac).flap, 0.12 + 0.3 * u, 0.9 + 0.2 * Math.random(), 1600 + 9000 * u);
}

function stopSwish() {
  if (!swish) return;
  try {
    swish.src.stop();
  } catch {
    /* already stopped */
  }
  swish.src.disconnect();
  swish = null;
}

/* ---------------------------- hardcover ---------------------------- */

/**
 * A hardcover opening: the spine creaks and its glue cracks as the cover
 * lifts, and the board swishes through the air (`playCoverDown` follows as
 * it lies down).
 */
export function playOpen(delay = 0) {
  const ac = audio();
  if (!ac) return;
  const t0 = ac.currentTime + Math.max(0, delay) + 0.01;
  creak(ac, t0, 0.28, 480 + Math.random() * 140, 0.45);
  let t = t0 + 0.02;
  for (let i = 0; i < 9; i++) {
    t += 0.012 + Math.random() * 0.03;
    burst(ac, t, 0.01 + Math.random() * 0.012, { type: "bandpass", from: 1300 + Math.random() * 2600, q: 1.6 }, 0.07 + Math.random() * 0.09, 0.001);
  }
  burst(ac, t0 + 0.05, 0.42, { type: "lowpass", from: 450, to: 1500, q: 0.5 }, 0.11, 0.2);
}

/** The opened cover laid down: a woody thud of board on the desk, and the pages settling. */
export function playCoverDown(delay = 0) {
  const ac = audio();
  if (!ac) return;
  const t = ac.currentTime + Math.max(0, delay);
  thump(ac, t, 125, 58, 0.24, 0.2);
  burst(ac, t, 0.16, { type: "lowpass", from: 650, to: 180, q: 0.7 }, 0.12, 0.002);
  burst(ac, t, 0.07, { type: "bandpass", from: 240, q: 3 }, 0.08, 0.002);
  burst(ac, t + 0.03, 0.2, { type: "highpass", from: 2600, q: 0.6 }, 0.018, 0.02);
}

/** The cover coming back over to shut: air, rising as it swings. */
export function playClosing() {
  const ac = audio();
  if (!ac) return;
  burst(ac, ac.currentTime + 0.01, 0.34, { type: "bandpass", from: 360, to: 1500, q: 0.6 }, 0.18, 0.25);
}

/** A hardcover shutting: the clap of the boards, the book's body, the air pushed out. `weight` 0..1. */
export function playShut(weight = 0.85) {
  const ac = audio();
  if (!ac) return;
  const t = ac.currentTime + 0.005;
  burst(ac, t, 0.05, { type: "bandpass", from: 1800, q: 0.7 }, 0.1 * weight + 0.03, 0.0015);
  thump(ac, t, 100, 46, 0.26, 0.2 * weight + 0.05);
  burst(ac, t, 0.18, { type: "lowpass", from: 420, to: 120, q: 0.8 }, 0.14 * weight, 0.002);
  burst(ac, t, 0.08, { type: "bandpass", from: 300, q: 4 }, 0.07 * weight, 0.002);
  burst(ac, t + 0.012, 0.1, { type: "lowpass", from: 1300, to: 500, q: 0.5 }, 0.05 * weight, 0.008);
}
