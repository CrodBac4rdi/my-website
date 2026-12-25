import { makeRng } from '../core/math';

/** Leuchtelemente: gehen flackernd an wie nach langem Stillstand, dann ruhig. */
export class PowerBank {
  private readonly on = new Map<number, { t: number; power: number; delay: number }>();
  private readonly rng = makeRng(17);
  /** Gesamthelligkeit, 0 = Stromausfall */
  dim = 1;

  constructor(private readonly out: Float32Array) {}

  turnOn(slot: number, power: number, delay = 0) {
    if (!this.on.has(slot)) this.on.set(slot, { t: 0, power, delay });
  }

  set(slot: number, power: number) {
    this.on.set(slot, { t: 99, power, delay: 0 });
  }

  isOn(slot: number) {
    return this.on.has(slot);
  }

  level(slot: number) {
    return this.out[slot];
  }

  update(dt: number) {
    for (const [slot, s] of this.on) {
      if (s.delay > 0) {
        s.delay -= dt;
        continue;
      }
      s.t += dt;
      let v = 1;
      if (s.t < 0.9) {
        // Startflackern: kurze Aussetzer, die seltener werden
        const p = s.t / 0.9;
        v = this.rng() < 0.55 * (1 - p) ? 0.08 : 0.4 + 0.6 * p;
      }
      this.out[slot] = s.power * v * this.dim;
    }
  }
}

const DIGITS = [0b0111111, 0b0000110, 0b1011011, 0b1001111, 0b1100110, 0b1101101, 0b1111101, 0b0000111, 0b1111111, 0b1101111];

/** Zwei Zeichen in 14 Leuchtsegmenten, je ein Bit pro Segment: oben, rechts oben, rechts unten, unten, links unten, links oben, Mitte */
export function showGlyphs(out: Float32Array, slot: number, glyphs: readonly number[], bright: number) {
  glyphs.forEach((g, i) => {
    for (let s = 0; s < 7; s++) out[slot + i * 7 + s] = (g >> s) & 1 ? bright : 0.02 * Math.min(1, bright);
  });
}

/** Schreibt eine zweistellige Zahl in 14 Leuchtsegmente. */
export function showNumber(out: Float32Array, slot: number, n: number, bright: number) {
  const v = Math.max(0, Math.min(99, Math.round(n)));
  showGlyphs(out, slot, [DIGITS[Math.floor(v / 10)], DIGITS[v % 10]], bright);
}

// Außenrand beider Ziffern im Uhrzeigersinn: oben, rechts, unten, links
const RING = [0, 7, 8, 9, 10, 3, 4, 5];

/** Lauflicht um beide Ziffern: Der Bereich ist fertig. */
export function showChase(out: Float32Array, slot: number, t: number) {
  for (let s = 0; s < 14; s++) out[slot + s] = 0.02;
  const head = (t * 11) % RING.length;
  RING.forEach((s, i) => {
    const age = (head - i + RING.length) % RING.length;
    out[slot + s] = Math.max(0.02, 1.1 - age * 0.32);
  });
}
