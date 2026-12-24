import * as THREE from 'three';
import { BALANCE } from '../config/balance';
import { clamp, clamp01, lerp, Noise2, smoothstep } from '../core/math';
import { HEIGHT_MAX, type Heightfield } from '../world/heightfield';

export interface SuckResult {
  /** abgesaugte Menge in mg */
  mg: number;
  /** Fläche in cm², die gerade sichtbar Staub verloren hat */
  area: number;
}

/**
 * Staubschicht eines Bereichs auf dem Raster der Höhenkarte. Rechnet auf der CPU
 * (Ertrag und Bild kommen aus denselben Zahlen) und lädt nur das geänderte
 * Rechteck zur Grafikkarte.
 */
export class DustField {
  readonly nx: number;
  readonly nz: number;
  readonly mass: Float32Array;
  readonly initial: Float32Array;
  readonly pressed: Float32Array;
  /** vom Roboter erreichbar: zählt für den Fortschritt */
  readonly reachable: Uint8Array;
  readonly texture: THREE.DataTexture;
  private readonly source: THREE.DataTexture;
  private readonly data: Uint8Array;
  private dirty: [number, number, number, number] | null = null;
  private total = 0;
  private left = 0;
  private readonly regionTotal = new Float64Array(256);
  private readonly regionLeft = new Float64Array(256);
  private readonly box = new THREE.Box2();
  private readonly dst = new THREE.Vector2();

  constructor(readonly field: Heightfield, seed: number) {
    this.nx = field.nx;
    this.nz = field.nz;
    const n = this.nx * this.nz;
    this.mass = new Float32Array(n);
    this.initial = new Float32Array(n);
    this.pressed = new Float32Array(n);
    this.reachable = new Uint8Array(n).fill(1);
    this.data = new Uint8Array(n * 4);
    this.generate(seed);
    const make = () => {
      const t = new THREE.DataTexture(this.data, this.nx, this.nz, THREE.RGBAFormat);
      t.minFilter = t.magFilter = THREE.LinearFilter;
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      t.generateMipmaps = false;
      t.needsUpdate = true;
      return t;
    };
    this.texture = make();
    this.source = make();
  }

  private generate(seed: number) {
    const { nx, nz, field, mass } = this;
    const near = field.blurred(0.16), wide = field.blurred(0.75);
    const noise = new Noise2(seed);
    const cell = field.cell;
    // Der Luftstrom kam jahrelang aus Südwesten: Dünen im Windschatten der Bauteile
    const wx = -0.8, wz = 0.6;
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const k = j * nx + i;
        const x = field.rect.x0 + (i + 0.5) * cell, z = field.rect.z0 + (j + 0.5) * cell;
        const h = field.h[k];
        const crevice = clamp01((near[k] - h) / 0.22) * 0.6 + clamp01((wide[k] - h) / 0.5) * 0.55;
        // flache Bauteile verschwinden im Filz, nur hohe Kanten bleiben dünn bedeckt
        const small = h > 0.012 && h < 0.17;
        const ridge = small ? -0.7 : clamp01((h - near[k]) / 0.12);
        let lee = 0;
        for (const s of [0.35, 0.8, 1.4]) lee = Math.max(lee, clamp01((field.at(x + wx * s, z + wz * s) - h - 0.15) / (0.5 + s)));
        const dunes = noise.fbm(x * 0.55 + 7, z * 0.55, 3);
        const patch = noise.fbm(x * 1.7, z * 1.7 + 9, 3);
        const fine = noise.fbm(x * 5.1 + 3, z * 5.1, 2);
        let m = 0.37 + 0.62 * dunes + 0.44 * patch + 0.16 * fine + 0.5 * crevice + 0.42 * lee - 0.3 * ridge;
        if (h > 0.2) m += 0.06;
        mass[k] = clamp(m, 0.1, 1) * field.dusty[k];
      }
    }
    this.initial.set(mass);
    this.recount();
    for (let k = 0; k < nx * nz; k++) {
      this.data[k * 4 + 2] = Math.round(mass[k] * 255);
      this.data[k * 4 + 3] = Math.round(clamp01(field.h[k] / HEIGHT_MAX) * 255);
      this.write(k);
    }
  }

  /** Runde, saubere Stelle (z. B. um die Ladestation) schon vor Spielbeginn. */
  preclean(x: number, z: number, r: number, soft: number) {
    this.each(x, z, r + soft, (k, d) => {
      const keep = smoothstep(r, r + soft, d);
      this.mass[k] *= keep;
      this.initial[k] = this.mass[k];
      this.data[k * 4 + 2] = Math.round(this.mass[k] * 255);
      this.write(k);
    });
    this.recount();
  }

  private write(k: number) {
    this.data[k * 4] = Math.round(this.mass[k] * 255);
    this.data[k * 4 + 1] = Math.round(this.pressed[k] * 255);
  }

  recount() {
    this.total = this.left = 0;
    this.regionTotal.fill(0);
    this.regionLeft.fill(0);
    const reg = this.field.region;
    for (let k = 0; k < this.mass.length; k++) {
      if (!this.reachable[k]) continue;
      this.total += this.initial[k];
      this.left += this.mass[k];
      if (reg[k]) {
        this.regionTotal[reg[k]] += this.initial[k];
        this.regionLeft[reg[k]] += this.mass[k];
      }
    }
  }

  private each(x: number, z: number, r: number, fn: (k: number, d: number) => void) {
    const { nx, nz } = this;
    const { rect, cell } = this.field;
    const i0 = Math.max(0, Math.floor((x - r - rect.x0) / cell)), i1 = Math.min(nx - 1, Math.floor((x + r - rect.x0) / cell));
    const j0 = Math.max(0, Math.floor((z - r - rect.z0) / cell)), j1 = Math.min(nz - 1, Math.floor((z + r - rect.z0) / cell));
    if (i1 < i0 || j1 < j0) return;
    for (let j = j0; j <= j1; j++) {
      const dz = rect.z0 + (j + 0.5) * cell - z;
      for (let i = i0; i <= i1; i++) {
        const dx = rect.x0 + (i + 0.5) * cell - x;
        const d = Math.sqrt(dx * dx + dz * dz);
        if (d <= r) fn(j * nx + i, d);
      }
    }
    this.touch(i0, j0, i1, j1);
  }

  /**
   * Saugt am Punkt (x, z). `y`: Höhe der Düse – was tiefer liegt, bekommt weniger
   * Sog ab, bleibt aber erreichbar (Spalten, Bauteilkanten).
   */
  suck(x: number, z: number, radius: number, amount: number, y: number): SuckResult {
    const reg = this.field.region;
    const h = this.field.h;
    let sum = 0, cells = 0;
    this.each(x, z, radius, (k, d) => {
      const m = this.mass[k];
      const gap = y - h[k];
      if (m <= 0 || gap < -0.12 || gap > 1.5) return;
      const f = 1 - (d / radius) * (d / radius);
      // dünner Restfilm haftet etwas fester als lose Flusen
      const grip = m < 0.16 ? 0.62 : 1;
      let take = amount * Math.pow(f, 0.65) * grip * (gap < 0.3 ? 1 : 0.16 + 0.84 * smoothstep(1.1, 0.3, gap));
      if (m - take < 0.012) take = m;
      this.mass[k] = m - take;
      sum += take;
      cells++;
      if (this.reachable[k]) {
        this.left -= take;
        if (reg[k]) this.regionLeft[reg[k]] -= take;
      }
      this.write(k);
    });
    const area = this.field.cell * this.field.cell;
    return { mg: sum * area * BALANCE.dust.mgPerCm2, area: cells * area };
  }

  /** Reifen drücken Spuren in den Filz. */
  press(x: number, z: number, r: number, amount: number) {
    this.each(x, z, r, (k, d) => {
      const p = amount * (1 - smoothstep(r * 0.55, r, d));
      if (p > this.pressed[k]) {
        this.pressed[k] = p;
        this.write(k);
      }
    });
  }

  /** Region gleichmäßig ausdünnen (Lüfter schleudert Reststaub ab). Gibt mg zurück. */
  thinRegion(region: number, factor: number): number {
    const reg = this.field.region;
    let sum = 0;
    let i0 = this.nx, i1 = 0, j0 = this.nz, j1 = 0;
    for (let k = 0; k < reg.length; k++) {
      if (reg[k] !== region || this.mass[k] <= 0) continue;
      const m = this.mass[k] * factor < 0.01 ? 0 : this.mass[k] * factor;
      const take = this.mass[k] - m;
      sum += take;
      if (this.reachable[k]) {
        this.left -= take;
        this.regionLeft[region] -= take;
      }
      this.mass[k] = m;
      this.write(k);
      const i = k % this.nx, j = Math.floor(k / this.nx);
      i0 = Math.min(i0, i); i1 = Math.max(i1, i); j0 = Math.min(j0, j); j1 = Math.max(j1, j);
    }
    if (i1 >= i0) this.touch(i0, j0, i1, j1);
    return sum * this.field.cell * this.field.cell * BALANCE.dust.mgPerCm2;
  }

  /** Druckwelle beim Finale: alles innerhalb von r verliert seinen Staub, auch unerreichbare Ecken. */
  blowOff(x: number, z: number, r: number, factor: number) {
    const { rect, cell } = this.field;
    const reg = this.field.region;
    let i0 = this.nx, i1 = 0, j0 = this.nz, j1 = 0;
    for (let k = 0; k < this.mass.length; k++) {
      const m = this.mass[k];
      if (m === 0) continue;
      const i = k % this.nx, j = (k / this.nx) | 0;
      const X = rect.x0 + (i + 0.5) * cell, Z = rect.z0 + (j + 0.5) * cell;
      const edge = r + 0.4 * Math.sin(X * 2.3 + Z * 1.1) * Math.sin(Z * 1.9 - X * 0.7);
      if (edge <= 0 || (X - x) * (X - x) + (Z - z) * (Z - z) > edge * edge) continue;
      const next = m * factor < 0.02 ? 0 : m * factor;
      if (this.reachable[k]) {
        this.left -= m - next;
        if (reg[k]) this.regionLeft[reg[k]] -= m - next;
      }
      this.mass[k] = next;
      this.write(k);
      i0 = Math.min(i0, i); i1 = Math.max(i1, i); j0 = Math.min(j0, j); j1 = Math.max(j1, j);
    }
    if (i1 >= i0) this.touch(i0, j0, i1, j1);
  }

  private touch(i0: number, j0: number, i1: number, j1: number) {
    const q = this.dirty;
    this.dirty = q ? [Math.min(q[0], i0), Math.min(q[1], j0), Math.max(q[2], i1), Math.max(q[3], j1)] : [i0, j0, i1, j1];
  }

  massAt(x: number, z: number) {
    return this.mass[this.field.index(x, z)];
  }

  initialAt(x: number, z: number) {
    return this.initial[this.field.index(x, z)];
  }

  /** Dicke der Schicht in cm (grob, ohne Klumpen) */
  depthAt(x: number, z: number) {
    const k = this.field.index(x, z);
    return BALANCE.dust.maxThickness * smoothstep(0.06, 1, this.mass[k]) * 0.85 * (1 - 0.8 * this.pressed[k]);
  }

  /** 0..1, nur erreichbare Fläche */
  get cleaned() {
    return this.total > 0 ? clamp01(1 - this.left / this.total) : 1;
  }

  regionCleaned(region: number) {
    const t = this.regionTotal[region];
    return t > 0 ? clamp01(1 - this.regionLeft[region] / t) : 1;
  }

  /** Erreichbare Fläche: alles in Armreichweite von befahrbaren Stellen. */
  setReachable(mask: Uint8Array) {
    this.reachable.set(mask);
    this.recount();
  }

  /** Geändertes Rechteck zur Grafikkarte laden. */
  flush(renderer: THREE.WebGLRenderer) {
    if (!this.dirty) return;
    const [i0, j0, i1, j1] = this.dirty;
    this.dirty = null;
    this.box.min.set(i0, j0);
    this.box.max.set(i1 + 1, j1 + 1);
    renderer.copyTextureToTexture(this.source, this.texture, this.box, this.dst.set(i0, j0));
  }

  /** Spielstand: gepackt auf grobem Raster (für Etappe 2). */
  snapshot(step = 4): Uint8Array {
    const sx = Math.ceil(this.nx / step), sz = Math.ceil(this.nz / step);
    const out = new Uint8Array(sx * sz);
    for (let j = 0; j < sz; j++)
      for (let i = 0; i < sx; i++) {
        const k = Math.min(this.nz - 1, j * step) * this.nx + Math.min(this.nx - 1, i * step);
        out[j * sx + i] = Math.round((this.initial[k] > 0 ? this.mass[k] / this.initial[k] : 0) * 255);
      }
    return out;
  }

  restore(data: Uint8Array, step = 4) {
    const sx = Math.ceil(this.nx / step);
    for (let j = 0; j < this.nz; j++)
      for (let i = 0; i < this.nx; i++) {
        const fx = Math.min(sx - 1.001, i / step), fz = Math.min(data.length / sx - 1.001, j / step);
        const a = Math.floor(fx), b = Math.floor(fz);
        const k0 = b * sx + a;
        const v = lerp(lerp(data[k0], data[k0 + 1], fx - a), lerp(data[k0 + sx], data[k0 + sx + 1], fx - a), fz - b) / 255;
        const k = j * this.nx + i;
        this.mass[k] = this.initial[k] * v;
        this.write(k);
      }
    this.dirty = [0, 0, this.nx - 1, this.nz - 1];
    this.recount();
  }

  dispose() {
    this.texture.dispose();
    this.source.dispose();
  }
}
