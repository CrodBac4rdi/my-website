/** Kleine Mathe-Helfer. Einheit im ganzen Spiel: 1 = 1 cm. */

export const TAU = Math.PI * 2;

export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export function smoothstep(a: number, b: number, x: number) {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}

/** Bildratenunabhängige Annäherung an einen Zielwert. */
export const damp = (cur: number, target: number, lambda: number, dt: number) =>
  lerp(cur, target, 1 - Math.exp(-lambda * dt));

export function wrapAngle(a: number) {
  a = (a + Math.PI) % TAU;
  if (a < 0) a += TAU;
  return a - Math.PI;
}

export const dampAngle = (cur: number, target: number, lambda: number, dt: number) =>
  cur + wrapAngle(target - cur) * (1 - Math.exp(-lambda * dt));

/** Gedämpfte Feder (semi-implizit), gibt [Position, Geschwindigkeit] zurück. */
export function spring(x: number, v: number, target: number, freq: number, damping: number, dt: number): [number, number] {
  const w = freq * TAU;
  const f = 1 + 2 * dt * damping * w;
  const hoo = dt * w * w;
  const det = 1 / (f + dt * hoo);
  return [(f * x + dt * v + dt * hoo * target) * det, (v + hoo * (target - x)) * det];
}

export interface Rng {
  (): number;
  range(a: number, b: number): number;
  int(a: number, b: number): number;
  pick<T>(arr: readonly T[]): T;
  chance(p: number): boolean;
}

/** Deterministischer Zufall (mulberry32): gleicher Seed = gleicher PC. */
export function makeRng(seed: number): Rng {
  let a = seed >>> 0;
  const next = (() => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }) as Rng;
  next.range = (lo, hi) => lo + next() * (hi - lo);
  next.int = (lo, hi) => Math.floor(lo + next() * (hi - lo + 1));
  next.pick = (arr) => arr[Math.floor(next() * arr.length)];
  next.chance = (p) => next() < p;
  return next;
}

const COS16 = Float64Array.from({ length: 16 }, (_, i) => Math.cos((i / 16) * TAU));
const SIN16 = Float64Array.from({ length: 16 }, (_, i) => Math.sin((i / 16) * TAU));

/** Gradientenrauschen 2D, optional kachelbar über `period`. */
export class Noise2 {
  private readonly perm = new Uint8Array(512);

  constructor(seed: number) {
    const rng = makeRng(seed);
    const p = Array.from({ length: 256 }, (_, i) => i);
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [p[i], p[j]] = [p[j], p[i]];
    }
    for (let i = 0; i < 512; i++) this.perm[i] = p[i & 255];
  }

  private grad(ix: number, iy: number, x: number, y: number) {
    const h = this.perm[(this.perm[ix & 255] + iy) & 511] & 15;
    return COS16[h] * x + SIN16[h] * y;
  }

  /** ungefähr -1..1 */
  get(x: number, y: number, period = 0) {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = x - x0;
    const fy = y - y0;
    const wrap = (v: number) => (period > 0 ? ((v % period) + period) % period : v);
    const X0 = wrap(x0);
    const X1 = wrap(x0 + 1);
    const Y0 = wrap(y0);
    const Y1 = wrap(y0 + 1);
    const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
    const v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    return (
      1.5 *
      lerp(
        lerp(this.grad(X0, Y0, fx, fy), this.grad(X1, Y0, fx - 1, fy), u),
        lerp(this.grad(X0, Y1, fx, fy - 1), this.grad(X1, Y1, fx - 1, fy - 1), u),
        v,
      )
    );
  }

  fbm(x: number, y: number, octaves: number, period = 0) {
    let sum = 0;
    let amp = 0.5;
    let f = 1;
    for (let i = 0; i < octaves; i++) {
      sum += amp * this.get(x * f + i * 17, y * f + i * 31, period * f);
      amp *= 0.5;
      f *= 2;
    }
    return sum;
  }

  /** Zellrauschen: Abstand zum nächsten Zellpunkt (0..~1). */
  worley(x: number, y: number, period = 0) {
    const cx = Math.floor(x);
    const cy = Math.floor(y);
    let best = 9;
    for (let j = -1; j <= 1; j++) {
      for (let i = -1; i <= 1; i++) {
        const gx = cx + i;
        const gy = cy + j;
        const wx = period > 0 ? ((gx % period) + period) % period : gx;
        const wy = period > 0 ? ((gy % period) + period) % period : gy;
        const h = this.perm[(this.perm[wx & 255] + wy) & 511];
        const h2 = this.perm[(h + 71) & 511];
        const dx = gx + h / 256 - x;
        const dy = gy + h2 / 256 - y;
        const d = dx * dx + dy * dy;
        if (d < best) best = d;
      }
    }
    return Math.sqrt(best);
  }
}
