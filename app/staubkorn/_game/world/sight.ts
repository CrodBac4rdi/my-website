import type * as THREE from 'three';
import type { Level } from './levels';

type Dot = { x: number; y: number; z: number };

const CELL = 0.5;
/** Ab so viel Fläche je Zelle (1 = eine Zellwand) versperrt sie die Sicht: Geschlossene Flächen zählen sofort, Dünnes erst im Bündel */
const FACE = 0.35, BULK = 1.6;
/** Knapp unter dem Boden beginnen, damit er die unterste Zelle füllt und nicht die erste darüber */
const SINK = CELL - 0.02;
/** Unmittelbar um den Startpunkt zählt nichts: Dort steht der Roboter selbst dicht an Teilen */
const START = 0.8;
/** Dasselbe für die Düse */
const AHEAD = 2;

/**
 * Grobes Raster aller festen Teile. Daran erkennt die Kamera, ob ihr etwas die Sicht versperrt.
 * Einzelne Kabel und dünne Masten tun das nicht, Kabelbündel, Pfosten und Wände schon.
 */
export class Sight {
  private readonly solid: Uint8Array;
  private readonly x0: number;
  private readonly y0: number;
  private readonly z0: number;
  private readonly nx: number;
  private readonly ny: number;
  private readonly nz: number;

  constructor(geos: readonly THREE.BufferGeometry[], levels: readonly Level[]) {
    const rooms = levels.map((l) => l.room);
    this.x0 = Math.min(...rooms.map((r) => r.x0));
    this.z0 = Math.min(...rooms.map((r) => r.z0));
    this.y0 = Math.min(...levels.map((l) => l.y)) - SINK;
    this.nx = Math.ceil((Math.max(...rooms.map((r) => r.x1)) - this.x0) / CELL);
    this.ny = Math.ceil((Math.max(...rooms.map((r) => r.y1)) - this.y0) / CELL);
    this.nz = Math.ceil((Math.max(...rooms.map((r) => r.z1)) - this.z0) / CELL);
    // Je Zelle: Summe der Flächennormalen und Fläche. In Dünnem heben sich die Normalen auf
    const sum = new Float32Array(this.nx * this.ny * this.nz * 4);
    for (const g of geos) this.scan(g, sum);
    this.solid = new Uint8Array(sum.length / 4);
    const wall = CELL * CELL;
    for (let k = 0; k < this.solid.length; k++) {
      const s = k * 4;
      if (sum[s + 3] > BULK * wall || Math.hypot(sum[s], sum[s + 1], sum[s + 2]) > FACE * wall) this.solid[k] = 1;
    }
  }

  private index(x: number, y: number, z: number) {
    const i = Math.floor((x - this.x0) / CELL), j = Math.floor((y - this.y0) / CELL), l = Math.floor((z - this.z0) / CELL);
    return i < 0 || j < 0 || l < 0 || i >= this.nx || j >= this.ny || l >= this.nz ? -1 : (l * this.ny + j) * this.nx + i;
  }

  private scan(g: THREE.BufferGeometry, sum: Float32Array) {
    const p = g.attributes.position.array, idx = g.index?.array, n = idx ? idx.length : p.length / 3, step = CELL * 0.7;
    for (let i = 0; i < n; i += 3) {
      let a = (idx ? idx[i] : i) * 3, b = (idx ? idx[i + 1] : i + 1) * 3, c = (idx ? idx[i + 2] : i + 2) * 3;
      const ab = Math.hypot(p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]);
      const bc = Math.hypot(p[c] - p[b], p[c + 1] - p[b + 1], p[c + 2] - p[b + 2]);
      const ca = Math.hypot(p[a] - p[c], p[a + 1] - p[c + 1], p[a + 2] - p[c + 2]);
      // Der kürzesten Kante liegt a gegenüber: Schmale Streifen brauchen dann nur eine Reihe Stichproben
      const short = Math.min(ab, bc, ca), long = Math.max(ab, bc, ca);
      if (short === ab) [a, b, c] = [c, a, b];
      else if (short === ca) [a, b, c] = [b, c, a];
      const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
      const nx = (uy * vz - uz * vy) / 2, ny = (uz * vx - ux * vz) / 2, nz = (ux * vy - uy * vx) / 2, area = Math.hypot(nx, ny, nz);
      const m = Math.ceil(long / step), w = Math.ceil(short / step);
      for (let s = 0; s < m; s++) {
        const f = (s + 0.5) / m, part = (2 * f) / (m * w);
        for (let t = 0; t < w; t++) {
          const e = (t + 0.5) / w, k = this.index(p[a] + f * (ux + e * (vx - ux)), p[a + 1] + f * (uy + e * (vy - uy)), p[a + 2] + f * (uz + e * (vz - uz))) * 4;
          if (k < 0) continue;
          sum[k] += nx * part;
          sum[k + 1] += ny * part;
          sum[k + 2] += nz * part;
          sum[k + 3] += area * part;
        }
      }
    }
  }

  /** Trifft die Strecke p → q auf ein festes Teil? `from`: So weit vom Anfang zählt nichts. `need`: so viele Proben müssen hängen bleiben */
  private hits(px: number, py: number, pz: number, q: Dot, from = START, need = 1) {
    const dx = q.x - px, dy = q.y - py, dz = q.z - pz, len = Math.hypot(dx, dy, dz);
    let n = 0;
    for (let t = from; t < len; t += CELL / 2) {
      const f = t / len, k = this.index(px + dx * f, py + dy * f, pz + dz * f);
      if (k >= 0 && this.solid[k] && ++n === need) return 1;
    }
    return 0;
  }

  /**
   * Steht etwas Breites vor der Düse? Dann bleiben Strahlen zu ihrer Mitte und zu beiden Rändern hängen.
   * Zählt nur, was ein Stück davor steht: Für Teile am Boden gleich nebenan ist das Raster zu grob, die kennt die Höhenkarte.
   */
  covers(at: Dot, eye: Dot) {
    const dx = eye.x - at.x, dz = eye.z - at.z, l = Math.hypot(dx, dz) || 1, sx = (dz / l) * 0.3, sz = (-dx / l) * 0.3, y = at.y + 0.3;
    return this.hits(at.x, y, at.z, eye, AHEAD, 2) + this.hits(at.x + sx, y, at.z + sz, eye, AHEAD, 2) + this.hits(at.x - sx, y, at.z - sz, eye, AHEAD, 2) > 2;
  }

  /** Ist der Roboter (`at` = Boden unter ihm) von `eye` aus verdeckt? Dafür müssen drei von fünf Strahlen zu seinem Umriss hängen bleiben. */
  blocked(at: Dot, eye: Dot) {
    const dx = eye.x - at.x, dz = eye.z - at.z, l = Math.hypot(dx, dz) || 1, sx = (dz / l) * 0.35, sz = (-dx / l) * 0.35;
    return (
      this.hits(at.x, at.y + 0.6, at.z, eye) + this.hits(at.x, at.y + 1.0, at.z, eye) + this.hits(at.x, at.y + 1.4, at.z, eye) +
      this.hits(at.x + sx, at.y + 0.55, at.z + sz, eye) + this.hits(at.x - sx, at.y + 0.55, at.z - sz, eye) > 2
    );
  }
}
