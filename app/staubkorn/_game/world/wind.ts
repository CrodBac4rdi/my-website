import * as THREE from 'three';
import { clamp01, damp, smoothstep } from '../core/math';
import type { Shared } from '../render/shared';
import type { Heightfield } from './heightfield';

/** Woher es weht: Von x aus nach links, mit Reichweite in cm, für alle z von z0 bis z1 (Karte). */
export interface WindSource {
  x: number;
  z0: number;
  z1: number;
  reach: number;
  gain: number;
}

const STEP = 0.2;
/** So schnell wandern die Böen (cm/s) */
const TRAVEL = 11;

/** Luftstrom der Gehäuselüfter. Dieselbe Formel wie `windAt` im Shader, damit Bild und Kraft zusammenpassen. */
export class Wind {
  /** Zielstärke 0..1, 0 = Lüfter stehen */
  level = 0;
  private base = 0;
  private gust = 0;
  private way = 0;
  private flow = 0;
  private readonly nx: number;
  private readonly nz: number;
  private readonly calm: Uint8Array<ArrayBuffer>;
  private readonly texture: THREE.DataTexture;

  constructor(private readonly shared: Shared, private readonly field: Heightfield, sources: readonly WindSource[]) {
    const { rect } = field;
    const nx = (this.nx = Math.ceil((rect.x1 - rect.x0) / STEP)), nz = (this.nz = Math.ceil((rect.z1 - rect.z0) / STEP));
    const raw = new Float32Array(nx * nz);
    for (let j = 0; j < nz; j++) {
      const z = rect.z0 + (j + 0.5) * STEP;
      const src = sources.find((s) => z >= s.z0 && z <= s.z1);
      if (!src) continue;
      // von rechts nach links: Hinter hohen Teilen fällt der Schatten flach aus
      let cover = 0;
      for (let i = nx - 1; i >= 0; i--) {
        const x = rect.x0 + (i + 0.5) * STEP, d = src.x - x, h = field.maxAround(x, z, 0.12);
        if (d < 0) continue;
        cover = Math.max(cover - STEP * 0.2, h);
        const edge = smoothstep(src.z0, src.z0 + 2, z) * smoothstep(src.z1, src.z1 - 2, z);
        raw[j * nx + i] = src.gain * Math.exp(-d / src.reach) * (0.35 + 0.65 * edge) * (1 - 0.92 * smoothstep(0.15, 0.7, cover - h));
      }
    }
    this.calm = new Uint8Array(nx * nz * 4);
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        let s = 0, n = 0;
        for (let b = -2; b <= 2; b++)
          for (let a = -2; a <= 2; a++) {
            const x = i + a, y = j + b;
            if (x < 0 || y < 0 || x >= nx || y >= nz) continue;
            s += raw[y * nx + x];
            n++;
          }
        this.calm[(j * nx + i) * 4] = Math.round(clamp01(s / n) * 255);
      }
    const t = (this.texture = new THREE.DataTexture(this.calm, nx, nz, THREE.RGBAFormat));
    t.minFilter = t.magFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    shared.uWindMap.value = t;
  }

  /** Stärke am Ort 0..1,5; weht nach −x */
  at(x: number, z: number) {
    if (this.base + this.gust < 0.004) return 0;
    const { rect } = this.field;
    const i = Math.min(this.nx - 1, Math.max(0, Math.floor((x - rect.x0) / STEP))), j = Math.min(this.nz - 1, Math.max(0, Math.floor((z - rect.z0) / STEP)));
    const f = x + this.way;
    const front = smoothstep(0.15, 1, Math.sin(f * 0.4 + 0.7 * Math.sin(z * 0.31 + f * 0.05)));
    const ripple = 0.5 + 0.5 * Math.sin(f * 2.7 + z * 0.9 + 1.6 * Math.sin(z * 0.8 + f * 0.45));
    return (this.calm[(j * this.nx + i) * 4] / 255) * (this.base * (0.5 + 0.5 * ripple) + this.gust * front * (0.55 + 0.45 * ripple));
  }

  update(dt: number) {
    this.base = damp(this.base, this.level * 0.42, 0.6, dt);
    this.gust = damp(this.gust, this.level * 0.95, 0.4, dt);
    this.way += dt * TRAVEL * (0.3 + 0.7 * this.level);
    this.flow += dt * 9 * (this.base + this.gust);
    this.shared.uWind.value.set(this.base, this.gust, this.way, this.flow);
  }

  dispose() {
    this.texture.dispose();
  }
}
