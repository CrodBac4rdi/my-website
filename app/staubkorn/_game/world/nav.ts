import { clamp } from '../core/math';
import type { DriveMap } from './driveMap';
import type { Levels } from './levels';

export interface Dot {
  x: number;
  z: number;
}

/** Rasterweite der Wegsuche in cm */
const STEP = 0.24;
/** Kosten gerade und schräg */
const STRAIGHT = 2, DIAGONAL = 3;
/** So weit sucht `cell` nach der nächsten befahrbaren Zelle: Armlänge */
const AROUND = 9;

/** Wegsuche für die kleinen Roboter: grobes Raster der befahrbaren Fläche, Entfernungen per Flutung. */
export class Nav {
  readonly w: number;
  readonly h: number;
  readonly free: Uint8Array;
  /** Entfernungen der letzten Flutung in halben Rasterschritten, −1 = nicht erreichbar */
  readonly dist: Int32Array;
  private readonly from: Int32Array;
  /** Nummer des zusammenhängenden Gebiets, 0 = unerreichbar. Zwischen Gebieten helfen nur Seile. */
  private readonly area: Uint8Array;

  /** `seeds`: Stellen, von denen aus gefahren wird; die erste liegt in Gebiet 1 */
  constructor(private readonly map: DriveMap, readonly radius: number, seeds: readonly Dot[], private readonly levels: Levels) {
    const { rect } = map.field;
    this.w = Math.floor((rect.x1 - rect.x0) / STEP);
    this.h = Math.floor((rect.z1 - rect.z0) / STEP);
    const n = this.w * this.h;
    this.free = new Uint8Array(n);
    this.dist = new Int32Array(n);
    this.from = new Int32Array(n);
    for (let k = 0; k < n; k++) this.free[k] = map.clearance(this.x(k), this.z(k)) >= radius ? 1 : 0;
    this.area = new Uint8Array(n);
    let next = 1;
    for (const s of seeds) {
      const at = this.nearest(s.x, s.z, false);
      if (this.area[at]) continue;
      this.floodFrom(at);
      for (let k = 0; k < n; k++) if (this.dist[k] >= 0) this.area[k] = next;
      next++;
    }
  }

  x(k: number) {
    return this.map.field.rect.x0 + ((k % this.w) + 0.5) * STEP;
  }

  z(k: number) {
    return this.map.field.rect.z0 + (Math.floor(k / this.w) + 0.5) * STEP;
  }

  /** Entfernung in cm */
  cm(k: number) {
    return (this.dist[k] / STRAIGHT) * STEP;
  }

  areaAt(x: number, z: number) {
    return this.area[this.cell(x, z)];
  }

  /** Kommt man von diesem Gebiet aus mit dem Arm an die Stelle? `arm`: Reichweite in cm, je nachdem, wie hoch sie über dem Boden liegt */
  borders(x: number, z: number, area: number, arm: (rise: number) => number) {
    const { field } = this.map, { rect } = field, level = this.levels.at(z), top = field.at(x, z);
    const i = Math.floor((x - rect.x0) / STEP), j = Math.floor((z - rect.z0) / STEP);
    for (let b = -AROUND; b <= AROUND; b++)
      for (let a = -AROUND; a <= AROUND; a++) {
        if (i + a < 0 || j + b < 0 || i + a >= this.w || j + b >= this.h) continue;
        const k = (j + b) * this.w + i + a;
        if (this.area[k] !== area || this.levels.at(this.z(k)) !== level) continue;
        if (Math.hypot(this.x(k) - x, this.z(k) - z) <= arm(top - field.at(this.x(k), this.z(k)))) return true;
      }
    return false;
  }

  /** Entfernung eines Punkts bei der letzten Flutung, −1 = nicht erreichbar */
  reach(x: number, z: number) {
    const k = this.cell(x, z);
    return this.dist[k] < 0 ? -1 : this.cm(k);
  }

  /** Nächste befahrbare Zelle auf derselben Etage. Inseln ohne Zufahrt nur, wenn es nichts anderes gibt. */
  cell(x: number, z: number) {
    return this.nearest(x, z, true);
  }

  private nearest(x: number, z: number, known: boolean): number {
    const { rect } = this.map.field;
    const i = clamp(Math.floor((x - rect.x0) / STEP), 0, this.w - 1), j = clamp(Math.floor((z - rect.z0) / STEP), 0, this.h - 1);
    const at = j * this.w + i, level = this.levels.at(z);
    if (known ? this.area[at] : this.free[at]) return at;
    let best = at, gap = Infinity;
    for (let b = -AROUND; b <= AROUND; b++)
      for (let a = -AROUND; a <= AROUND; a++) {
        const x2 = i + a, z2 = j + b, k = z2 * this.w + x2;
        if (x2 < 0 || z2 < 0 || x2 >= this.w || z2 >= this.h || !this.free[k]) continue;
        const d = a * a + b * b + (known && !this.area[k] ? 1e4 : 0);
        if (d >= gap || this.levels.at(this.z(k)) !== level) continue;
        gap = d;
        best = k;
      }
    return best;
  }

  /** Entfernungen von hier zu allen Zellen. `closed` sperrt Zellen zusätzlich (z. B. verstopfte Durchfahrten). */
  flood(x: number, z: number, closed?: (x: number, z: number) => boolean) {
    this.floodFrom(this.cell(x, z), closed);
  }

  private floodFrom(start: number, closed?: (x: number, z: number) => boolean) {
    const { w, h, free, dist, from } = this;
    dist.fill(-1);
    // Kosten sind klein und ganzzahlig: vier umlaufende Eimer genügen
    const rounds: number[][] = [[start], [], [], []];
    dist[start] = 0;
    from[start] = start;
    for (let cost = 0, idle = 0; idle < 4; cost++) {
      const now = rounds[cost & 3];
      if (!now.length) {
        idle++;
        continue;
      }
      idle = 0;
      for (let n = 0; n < now.length; n++) {
        const k = now[n];
        if (dist[k] !== cost) continue;
        const i = k % w, j = (k / w) | 0;
        for (let b = -1; b <= 1; b++)
          for (let a = -1; a <= 1; a++) {
            if ((!a && !b) || i + a < 0 || j + b < 0 || i + a >= w || j + b >= h) continue;
            const t = k + b * w + a, c = cost + (a && b ? DIAGONAL : STRAIGHT);
            if (!free[t] || (a && b && (!free[k + a] || !free[k + b * w])) || (dist[t] >= 0 && dist[t] <= c)) continue;
            if (closed?.(this.x(t), this.z(t))) continue;
            dist[t] = c;
            from[t] = k;
            rounds[c & 3].push(t);
          }
      }
      now.length = 0;
    }
  }

  /** Weg von der Flutungsstelle zur Zelle, begradigt. Leer, wenn es keinen gibt. */
  path(k: number): Dot[] {
    if (this.dist[k] < 0) return [];
    const cells: number[] = [];
    for (let c = k; ; c = this.from[c]) {
      cells.push(c);
      if (this.from[c] === c) break;
    }
    cells.reverse();
    const out: Dot[] = [];
    let at = 0;
    while (at < cells.length - 1) {
      let next = Math.min(cells.length - 1, at + 28);
      while (next > at + 1 && !this.straight(cells[at], cells[next])) next--;
      out.push({ x: this.x(cells[next]), z: this.z(cells[next]) });
      at = next;
    }
    if (!out.length) out.push({ x: this.x(k), z: this.z(k) });
    return out;
  }

  private straight(a: number, b: number) {
    const ax = this.x(a), az = this.z(a), dx = this.x(b) - ax, dz = this.z(b) - az, n = Math.ceil(Math.hypot(dx, dz) / (STEP * 0.6));
    for (let i = 1; i < n; i++) if (this.map.clearance(ax + (dx * i) / n, az + (dz * i) / n) < this.radius * 0.96) return false;
    return true;
  }
}
