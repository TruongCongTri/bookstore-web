/**
 * Paper, made sample by sample (no recordings): the crackle of a page's
 * fibres as it flexes, the breathy flutter of a sheet moving through air, the
 * tick as it comes away from the page under it, and the soft slap as it lands
 * on the others, pushing the air out. Pure functions of the sample rate (each
 * call is a new take: no two quite alike); `bookSound` plays them.
 */

type FilterType = "lowpass" | "highpass" | "bandpass";

/** A biquad filter (RBJ's cookbook); a bandpass peaks at 0 dB. */
class Biquad {
  private sr: number;
  private b0 = 1;
  private b1 = 0;
  private b2 = 0;
  private a1 = 0;
  private a2 = 0;
  private x1 = 0;
  private x2 = 0;
  private y1 = 0;
  private y2 = 0;

  constructor(sr: number, type: FilterType, freq: number, q = 0.707) {
    this.sr = sr;
    const w = (2 * Math.PI * Math.min(freq, sr * 0.45)) / sr;
    const cos = Math.cos(w);
    const alpha = Math.sin(w) / (2 * q);
    const a0 = 1 + alpha;
    let b0: number;
    let b1: number;
    let b2: number;
    if (type === "lowpass") {
      b0 = (1 - cos) / 2;
      b1 = 1 - cos;
      b2 = b0;
    } else if (type === "highpass") {
      b0 = (1 + cos) / 2;
      b1 = -(1 + cos);
      b2 = b0;
    } else {
      b0 = alpha;
      b1 = 0;
      b2 = -alpha;
    }
    this.b0 = b0 / a0;
    this.b1 = b1 / a0;
    this.b2 = b2 / a0;
    this.a1 = (-2 * cos) / a0;
    this.a2 = (1 - alpha) / a0;
  }

  run(x: number) {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1;
    this.x1 = x;
    this.y2 = this.y1;
    this.y1 = y;
    return y;
  }
}

const white = () => Math.random() * 2 - 1;

/** A level wandering between 0 and 1, about `hz` times a second (a sheet's flutter). */
function wander(n: number, sr: number, hz: number): Float32Array {
  const out = new Float32Array(n);
  const glide = 1 - Math.exp((-2 * Math.PI * hz) / sr);
  let target = Math.random();
  let level = target;
  let next = 0;
  for (let i = 0; i < n; i++) {
    if (i >= next) {
      target = Math.random();
      next = i + Math.round((sr * (0.4 + 0.8 * Math.random())) / hz);
    }
    level += (target - level) * glide;
    out[i] = level;
  }
  return out;
}

/**
 * Ticks added into `out` from sample `a` to `b`: `rate(t)` a second (t in
 * seconds from `a`), each a burst of noise dying within a millisecond, at
 * most `amp(t)` loud — most of them faint, now and then a sharp one, as
 * paper's fibres give.
 */
function crackle(out: Float32Array, sr: number, a: number, b: number, rate: (t: number) => number, amp: (t: number) => number) {
  for (let i = a; i < b; i++) {
    const t = (i - a) / sr;
    if (Math.random() >= rate(t) / sr) continue;
    const peak = amp(t) * (0.08 + 0.92 * Math.random() ** 4) * (Math.random() < 0.5 ? -1 : 1);
    const tau = sr * (0.00005 + 0.00045 * Math.random() ** 2);
    const len = Math.min(b - i, Math.ceil(tau * 5));
    for (let k = 0; k < len; k++) out[i + k] += peak * Math.exp(-k / tau) * white();
  }
}

function peakOf(x: Float32Array) {
  let p = 0;
  for (let i = 0; i < x.length; i++) p = Math.max(p, Math.abs(x[i]));
  return p;
}

/** Scaled so its loudest sample is `peak`. */
function toPeak(x: Float32Array, peak: number) {
  const p = peakOf(x);
  if (p > 0) for (let i = 0; i < x.length; i++) x[i] *= peak / p;
  return x;
}

/**
 * A sheet moving: breathy air (fluttering as the sheet does) and crackle
 * (thicker as it flexes). `seconds` long, looping without a seam; played
 * louder and brighter the faster the page moves.
 */
export function paperTexture(sr: number, seconds = 2): Float32Array {
  const n = Math.round(sr * seconds);
  const fade = Math.round(sr * 0.08);
  const total = n + fade;
  const flutter = wander(total, sr, 13);
  const bp = new Biquad(sr, "bandpass", 2300, 0.55);
  const hp = new Biquad(sr, "highpass", 450);
  const mix = new Float32Array(total);
  for (let i = 0; i < total; i++) mix[i] = hp.run(bp.run(white())) * (0.18 + 0.82 * flutter[i]);
  const ticks = new Float32Array(total);
  crackle(ticks, sr, 0, total, (t) => 80 + 460 * flutter[Math.min(total - 1, Math.round(t * sr))], () => 1);
  const tickHp = new Biquad(sr, "highpass", 1500);
  const tickLp = new Biquad(sr, "lowpass", 11000);
  for (let i = 0; i < total; i++) mix[i] += 0.7 * tickLp.run(tickHp.run(ticks[i]));
  // The tail fades into the head (equal power: the two are unrelated noise), so it loops without a seam.
  const out = mix.slice(0, n);
  for (let i = 0; i < fade; i++) {
    const k = i / fade;
    out[i] = out[i] * Math.sqrt(k) + mix[n + i] * Math.sqrt(1 - k);
  }
  let sum = 0;
  for (let i = 0; i < n; i++) sum += out[i] * out[i];
  const rms = Math.sqrt(sum / n);
  if (rms > 0) for (let i = 0; i < n; i++) out[i] *= 0.22 / rms;
  return peakOf(out) > 0.98 ? toPeak(out, 0.98) : out;
}

/** A page coming away from the one under it: one crisp tick as it lets go, a cluster after, the air starting. */
export function paperPeel(sr: number): Float32Array {
  const n = Math.round(sr * 0.3);
  const ticks = new Float32Array(n);
  crackle(ticks, sr, 0, n, (t) => 2200 * Math.exp(-t / 0.022) + 260 * Math.exp(-t / 0.1), (t) => Math.exp(-t / 0.13));
  const at = Math.round(sr * (0.003 + 0.004 * Math.random()));
  const tau = sr * 0.00028;
  for (let k = 0; k < tau * 6 && at + k < n; k++) ticks[at + k] += 0.9 * Math.exp(-k / tau) * white();
  const hp = new Biquad(sr, "highpass", 1800);
  const lp = new Biquad(sr, "lowpass", 12000);
  const air = new Biquad(sr, "bandpass", 1900, 0.5);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const env = Math.min(1, t / 0.09) * Math.exp(-Math.max(0, t - 0.09) / 0.07);
    out[i] = lp.run(hp.run(ticks[i])) + 0.3 * env * air.run(white());
  }
  return toPeak(out, 0.9);
}

/**
 * A page landing on the others: the air pushed out from under it as it comes
 * down from the fold outwards (a soft slap, a few milliseconds' rise), its
 * edge's crisp tick, a little body, and the paper settling.
 */
export function paperFlap(sr: number): Float32Array {
  const n = Math.round(sr * 0.4);
  const out = new Float32Array(n);
  const body = new Biquad(sr, "bandpass", 600 + Math.random() * 250, 0.8);
  const edge = new Biquad(sr, "bandpass", 2300 + Math.random() * 700, 0.9);
  const puff = new Biquad(sr, "lowpass", 420);
  const rise = 0.003 + Math.random() * 0.003;
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const w = white();
    const slap = Math.min(1, t / rise) * Math.exp(-t / 0.024);
    const crisp = Math.min(1, t / 0.0015) * Math.exp(-t / 0.011);
    const air = Math.min(1, t / 0.006) * Math.exp(-t / 0.045);
    phase += (2 * Math.PI * (85 + 80 * Math.exp(-t / 0.06))) / sr;
    const thud = Math.sin(phase) * Math.min(1, t / 0.002) * Math.exp(-t / 0.03);
    out[i] = body.run(w) * slap + 0.55 * edge.run(w) * crisp + 0.9 * puff.run(w) * air + 0.2 * thud;
  }
  const ticks = new Float32Array(n);
  crackle(ticks, sr, Math.round(sr * 0.006), n, (t) => 900 * Math.exp(-t / 0.035), (t) => 0.35 * Math.exp(-t / 0.08));
  const hp = new Biquad(sr, "highpass", 2000);
  for (let i = 0; i < n; i++) out[i] += hp.run(ticks[i]);
  return toPeak(out, 0.9);
}
