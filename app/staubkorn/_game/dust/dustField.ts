import * as THREE from 'three';
import { BALANCE } from '../config/balance';
import { clamp, clamp01, lerp, Noise2, smoothstep } from '../core/math';
import { HEIGHT_MAX, type Heightfield, type Rect } from '../world/heightfield';

export interface SuckResult {
  /** abgesaugte Menge in mg */
  mg: number;
  /** Fläche in cm², die gerade sichtbar Staub verloren hat */
  area: number;
}

/** Kantenlänge einer Kachel in cm: Filz und Fasern werden kachelweise gezeichnet */
export const TILE = 4;

/** Raster des Spielstands in Zellen */
const SAVE_STEP = 4;

type Box = [i0: number, j0: number, i1: number, j1: number];

/** Rauschen auf grobem Raster, dazwischen geglättet: spart bei großen Karten viel Rechenzeit */
function sampled(nx: number, nz: number, step: number, fn: (i: number, j: number) => number) {
  const w = Math.ceil(nx / step) + 2, h = Math.ceil(nz / step) + 2, g = new Float32Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) g[j * w + i] = fn(i * step, j * step);
  return (i: number, j: number) => {
    const a = i / step, b = j / step, x = a | 0, y = b | 0, u = a - x, v = b - y, k = y * w + x;
    return (g[k] * (1 - u) + g[k + 1] * u) * (1 - v) + (g[k + w] * (1 - u) + g[k + w + 1] * u) * v;
  };
}

/**
 * Staubschicht auf dem Raster der Höhenkarte. Rechnet auf der CPU (Ertrag und Bild
 * kommen aus denselben Zahlen) und lädt nur geänderte Rechtecke zur Grafikkarte.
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
  /** Kacheln: Anzahl je Richtung und Restmasse, auch unerreichbare */
  readonly tilesX: number;
  readonly tilesZ: number;
  readonly tileMass: Float64Array;
  /** zählt hoch, wenn neuer Staub dazukommt */
  added = 0;
  private readonly tileOf: Uint16Array;
  private readonly source: THREE.DataTexture;
  private readonly data: Uint8Array<ArrayBuffer>;
  private readonly dirty: Box[] = [];
  private total = 0;
  private left = 0;
  private readonly regionTotal = new Float64Array(256);
  private readonly regionLeft = new Float64Array(256);
  private readonly regionBox = new Map<number, Box>();
  private readonly zoneTotal = new Float64Array(16);
  private readonly zoneLeft = new Float64Array(16);
  private readonly box = new THREE.Box2();
  private readonly dst = new THREE.Vector2();

  constructor(readonly field: Heightfield, seed: number) {
    const nx = (this.nx = field.nx), nz = (this.nz = field.nz), n = nx * nz;
    this.mass = new Float32Array(n);
    this.initial = new Float32Array(n);
    this.pressed = new Float32Array(n);
    this.reachable = new Uint8Array(n).fill(1);
    this.data = new Uint8Array(n * 4);
    const t = Math.round(TILE / field.cell);
    this.tilesX = Math.ceil(nx / t);
    this.tilesZ = Math.ceil(nz / t);
    this.tileMass = new Float64Array(this.tilesX * this.tilesZ);
    this.tileOf = new Uint16Array(n);
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const k = j * nx + i, r = field.region[k];
        this.tileOf[k] = Math.floor(j / t) * this.tilesX + Math.floor(i / t);
        if (!r) continue;
        const b = this.regionBox.get(r);
        if (b) {
          b[0] = Math.min(b[0], i);
          b[2] = Math.max(b[2], i);
          b[3] = j;
        } else this.regionBox.set(r, [i, j, i, j]);
      }
    this.generate(seed);
    const make = () => {
      const t = new THREE.DataTexture(this.data, nx, nz, THREE.RGBAFormat);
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
    const { nx, nz, field, mass } = this, { rect, cell } = field;
    const near = field.blurred(0.16), wide = field.blurred(0.75);
    const noise = new Noise2(seed);
    const X = (i: number) => rect.x0 + (i + 0.5) * cell, Z = (j: number) => rect.z0 + (j + 0.5) * cell;
    const dunes = sampled(nx, nz, 4, (i, j) => noise.fbm(X(i) * 0.55 + 7, Z(j) * 0.55, 3));
    const patch = sampled(nx, nz, 2, (i, j) => 0.44 * noise.fbm(X(i) * 1.7, Z(j) * 1.7 + 9, 2) + 0.12 * noise.get(X(i) * 5.1 + 3, Z(j) * 5.1));
    // Der Luftstrom kam jahrelang von der Front: Dünen im Windschatten der Bauteile
    const lee = sampled(nx, nz, 3, (i, j) => {
      const x = X(i), z = Z(j), h = field.at(x, z);
      let v = 0;
      for (const s of [0.35, 0.8, 1.4]) v = Math.max(v, clamp01((field.at(x + s, z) - h - 0.15) / (0.5 + s)));
      return v;
    });
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const k = j * nx + i;
        if (field.dusty[k] <= 0) continue;
        const h = field.h[k];
        const crevice = clamp01((near[k] - h) / 0.22) * 0.6 + clamp01((wide[k] - h) / 0.5) * 0.55;
        // flache Bauteile verschwinden im Filz, nur hohe Kanten bleiben dünn bedeckt
        const small = h > 0.012 && h < 0.17;
        const ridge = small ? -0.7 : clamp01((h - near[k]) / 0.12);
        const m = 0.37 + field.drift[k] + 0.62 * dunes(i, j) + patch(i, j) + 0.5 * crevice + 0.42 * lee(i, j) - 0.3 * ridge + (h > 0.2 ? 0.06 : 0);
        mass[k] = clamp(m, 0.1, 1) * field.dusty[k];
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

  /** Kleiner Hügel schon vor Spielbeginn: Darunter liegt etwas. */
  heap(x: number, z: number, r: number, amount: number) {
    this.each(x, z, r, (k, d) => {
      if (this.field.dusty[k] <= 0) return;
      this.mass[k] = Math.min(1, this.mass[k] + amount * smoothstep(r, r * 0.3, d));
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

  /** Neue Masse einer Zelle samt Buchführung */
  private put(k: number, next: number) {
    const d = this.mass[k] - next;
    this.mass[k] = next;
    this.tileMass[this.tileOf[k]] -= d;
    if (this.reachable[k]) {
      this.left -= d;
      this.regionLeft[this.field.region[k]] -= d;
      this.zoneLeft[this.field.zone[k]] -= d;
    }
    this.write(k);
  }

  recount() {
    this.total = this.left = 0;
    for (const a of [this.regionTotal, this.regionLeft, this.zoneTotal, this.zoneLeft, this.tileMass]) a.fill(0);
    const { region, zone } = this.field;
    for (let k = 0; k < this.mass.length; k++) {
      const m = this.mass[k], i = this.initial[k];
      this.tileMass[this.tileOf[k]] += m;
      if (!this.reachable[k]) continue;
      this.total += i;
      this.left += m;
      this.regionTotal[region[k]] += i;
      this.regionLeft[region[k]] += m;
      this.zoneTotal[zone[k]] += i;
      this.zoneLeft[zone[k]] += m;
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
      this.put(k, m - take);
      sum += take;
      cells++;
    });
    const area = this.field.cell * this.field.cell;
    return { mg: sum * area * BALANCE.dust.mgPerCm2, area: cells * area };
  }

  /** Druckluft: löst Staub im Fächer ab (x, z), Richtung (dx, dz), vorn bis `reach`. Gibt mg zurück. */
  blow(x: number, z: number, dx: number, dz: number, reach: number, width: number, keep: number, y: number): number {
    const { rect, cell, h } = this.field;
    let sum = 0;
    const cx = x + dx * reach * 0.5, cz = z + dz * reach * 0.5;
    this.each(cx, cz, reach * 0.5 + width, (k) => {
      const m = this.mass[k];
      if (m <= 0 || Math.abs(h[k] - y) > 0.9) return;
      const px = rect.x0 + ((k % this.nx) + 0.5) * cell - x, pz = rect.z0 + (Math.floor(k / this.nx) + 0.5) * cell - z;
      const along = px * dx + pz * dz, side = Math.abs(px * dz - pz * dx);
      const w = width * (0.35 + 0.65 * clamp01(along / reach));
      if (along < 0 || along > reach || side > w) return;
      // Der Rand franst aus
      const edge = smoothstep(1, 0.7, side / w) * smoothstep(1, 0.8, along / reach);
      const next = m * lerp(1, keep, edge);
      this.put(k, next < 0.03 ? 0 : next);
      sum += m - this.mass[k];
    });
    return sum * cell * cell * BALANCE.dust.mgPerCm2;
  }

  /** Neuer Staub fällt herab (Staublawine). */
  pour(x: number, z: number, r: number, amount: number) {
    this.each(x, z, r, (k, d) => {
      if (this.field.dusty[k] <= 0) return;
      const add = amount * smoothstep(r, r * 0.35, d);
      if (add <= 0.02) return;
      this.pressed[k] *= 1 - Math.min(1, add * 2);
      this.put(k, Math.min(1, this.mass[k] + add));
    });
    this.added++;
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
    const b = this.regionBox.get(region);
    if (!b) return 0;
    const reg = this.field.region;
    let sum = 0;
    for (let j = b[1]; j <= b[3]; j++)
      for (let k = j * this.nx + b[0]; k <= j * this.nx + b[2]; k++) {
        const m = this.mass[k];
        if (reg[k] !== region || m <= 0) continue;
        const next = m * factor < 0.01 ? 0 : m * factor;
        sum += m - next;
        this.put(k, next);
      }
    if (sum > 0) this.touch(...b);
    return sum * this.field.cell * this.field.cell * BALANCE.dust.mgPerCm2;
  }

  /** Druckwelle: Alles, was `reached` meldet, verliert seinen Staub, auch unerreichbare Ecken. `zone` 0 = überall, `within` = höchstens hier. Gibt mg zurück */
  blowOff(reached: (x: number, z: number) => boolean, factor: number, zone = 0, within: Rect | null = null) {
    const { rect, cell, zone: zones } = this.field, { nx, nz } = this;
    let sum = 0;
    for (let t = 0; t < this.tileMass.length; t++) {
      if (this.tileMass[t] <= 1e-3) continue;
      const n = Math.round(TILE / cell), i0 = (t % this.tilesX) * n, j0 = Math.floor(t / this.tilesX) * n;
      const i1 = Math.min(nx, i0 + n), j1 = Math.min(nz, j0 + n);
      if (within && (rect.x0 + i0 * cell > within.x1 || rect.x0 + i1 * cell < within.x0 || rect.z0 + j0 * cell > within.z1 || rect.z0 + j1 * cell < within.z0)) continue;
      let hit = false;
      for (let j = j0; j < j1; j++)
        for (let i = i0; i < i1; i++) {
          const k = j * nx + i, m = this.mass[k];
          if (m === 0 || (zone && zones[k] !== zone) || !reached(rect.x0 + (i + 0.5) * cell, rect.z0 + (j + 0.5) * cell)) continue;
          const next = m * factor < 0.02 ? 0 : m * factor;
          this.put(k, next);
          sum += m - next;
          hit = true;
        }
      if (hit) this.touch(i0, j0, i1 - 1, j1 - 1);
    }
    return sum * cell * cell * BALANCE.dust.mgPerCm2;
  }

  /** Geändertes Rechteck merken. Nahe Rechtecke verschmelzen, weit entfernte Helfer behalten ihr eigenes. */
  private touch(i0: number, j0: number, i1: number, j1: number) {
    const size = (b: Box) => (b[2] - b[0] + 1) * (b[3] - b[1] + 1);
    let best = -1, cost = Infinity;
    this.dirty.forEach((q, n) => {
      const grown = size([Math.min(q[0], i0), Math.min(q[1], j0), Math.max(q[2], i1), Math.max(q[3], j1)]) - size(q);
      if (grown < cost) {
        cost = grown;
        best = n;
      }
    });
    if (best < 0 || (cost > size([i0, j0, i1, j1]) * 1.6 && this.dirty.length < 10)) {
      this.dirty.push([i0, j0, i1, j1]);
      return;
    }
    const q = this.dirty[best];
    q[0] = Math.min(q[0], i0);
    q[1] = Math.min(q[1], j0);
    q[2] = Math.max(q[2], i1);
    q[3] = Math.max(q[3], j1);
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

  /** 0..1 je Bereich (Nummer aus `field.zone`) */
  zoneCleaned(zone: number) {
    const t = this.zoneTotal[zone];
    return t > 0 ? clamp01(1 - this.zoneLeft[zone] / t) : 1;
  }

  /** Geänderte Rechtecke zur Grafikkarte laden. */
  flush(renderer: THREE.WebGLRenderer) {
    for (const [i0, j0, i1, j1] of this.dirty) {
      this.box.min.set(i0, j0);
      this.box.max.set(i1 + 1, j1 + 1);
      renderer.copyTextureToTexture(this.source, this.texture, this.box, this.dst.set(i0, j0));
    }
    this.dirty.length = 0;
  }

  /** Spielstand: Restanteil auf grobem Raster, 128 = unberührt. Lange gleiche Strecken werden zusammengefasst. */
  snapshot(): Uint8Array {
    const { nx, nz } = this, out: number[] = [];
    let run = 0, last = -1;
    const end = () => {
      if (last >= 0) out.push(last, run);
    };
    for (let j = 0; j < nz; j += SAVE_STEP)
      for (let i = 0; i < nx; i += SAVE_STEP) {
        const k = j * nx + i, a = this.initial[k];
        // Stufen von 1/16 reichen: Der Staub hat seine feine Struktur schon im Anfangszustand
        const v = Math.min(255, Math.round((a > 0 ? this.mass[k] / Math.max(a, 0.12) : 0) * 16) * 8);
        if (v === last && run < 255) run++;
        else {
          end();
          last = v;
          run = 1;
        }
      }
    end();
    return Uint8Array.from(out);
  }

  /** Gegenstück zu `snapshot`. false: Die Karte gehört nicht zu diesem Aufbau, alles bleibt wie frisch verstaubt. */
  restore(packed: Uint8Array): boolean {
    const { nx, nz } = this, sx = Math.ceil(nx / SAVE_STEP), sz = Math.ceil(nz / SAVE_STEP), v = new Float32Array(sx * sz);
    let at = 0;
    for (let i = 0; i + 1 < packed.length; i += 2) for (let r = 0; r < packed[i + 1] && at < v.length; r++) v[at++] = packed[i] / 128;
    if (at !== v.length) return false;
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const fx = Math.min(sx - 1.001, i / SAVE_STEP), fz = Math.min(sz - 1.001, j / SAVE_STEP), a = fx | 0, b = fz | 0, k0 = b * sx + a, k = j * nx + i;
        const m = this.initial[k] === 0 ? 0 : Math.max(this.initial[k], 0.12) * lerp(lerp(v[k0], v[k0 + 1], fx - a), lerp(v[k0 + sx], v[k0 + sx + 1], fx - a), fz - b);
        this.mass[k] = m < 0.03 ? 0 : Math.min(1, m);
        this.write(k);
      }
    this.dirty.length = 0;
    this.dirty.push([0, 0, nx - 1, nz - 1]);
    this.recount();
    return true;
  }

  dispose() {
    this.texture.dispose();
    this.source.dispose();
  }
}
