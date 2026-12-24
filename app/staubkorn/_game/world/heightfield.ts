import { clamp } from '../core/math';

export interface Rect {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

/** Grobform eines Bauteils: für Fahrphysik, Staubverteilung und Verdeckung. */
export interface Collider {
  kind: 'box' | 'cyl' | 'ramp';
  x: number;
  z: number;
  /** box/ramp: Breite/Tiefe, cyl: w = Durchmesser */
  w: number;
  d: number;
  rot: number;
  /** Oberkante. Rampe: steigt von y0 (+z-Seite) nach y1 (−z-Seite) */
  y1: number;
  y0: number;
  /** Eigene Staubdecke auf der Oberseite */
  cap: boolean;
  /** Eckenradius der Staubdecke */
  round: number;
  /** Bereichsnummer (Bauteil, das nach der Reinigung anläuft), 0 = keiner */
  region: number;
  /** 0..1: wie viel Staub hier anfangs liegt */
  dusty: number;
  /** Öffnung: überschreibt darunterliegende, höhere Formen (z. B. Lüfter im Kühlkörper) */
  cut?: boolean;
}

/** Höher reicht die Höhenkarte in der Textur nicht (8 Bit in Schritten von 0,1 mm) */
export const HEIGHT_MAX = 2.55;

/** Höhenkarte eines Bereichs, Raster in x/z. */
export class Heightfield {
  readonly nx: number;
  readonly nz: number;
  readonly h: Float32Array;
  readonly region: Uint8Array;
  /** 0..1: Anteil der üblichen Staubmenge */
  readonly dusty: Float32Array;
  /** Zuschlag auf die Schicht (Verwehungen) */
  readonly drift: Float32Array;
  /** Bereich für den Fortschritt, 0 = keiner */
  readonly zone: Uint8Array;
  /** 1 = hier ist kein Boden: Lücke zwischen den Etagen oder Absturzkante */
  readonly cliff: Uint8Array;
  /** höchster Punkt im ganzen Bereich */
  top = 0;

  constructor(readonly rect: Rect, readonly cell: number) {
    this.nx = Math.round((rect.x1 - rect.x0) / cell);
    this.nz = Math.round((rect.z1 - rect.z0) / cell);
    this.h = new Float32Array(this.nx * this.nz);
    this.region = new Uint8Array(this.nx * this.nz);
    this.dusty = new Float32Array(this.nx * this.nz).fill(1);
    this.drift = new Float32Array(this.nx * this.nz);
    this.zone = new Uint8Array(this.nx * this.nz);
    this.cliff = new Uint8Array(this.nx * this.nz);
  }

  /** Jede Zelle eines Rechtecks besuchen */
  each(r: Rect, fn: (k: number, x: number, z: number) => void) {
    const { rect, cell, nx, nz } = this;
    const i0 = clamp(Math.round((r.x0 - rect.x0) / cell), 0, nx), i1 = clamp(Math.round((r.x1 - rect.x0) / cell), 0, nx);
    const j0 = clamp(Math.round((r.z0 - rect.z0) / cell), 0, nz), j1 = clamp(Math.round((r.z1 - rect.z0) / cell), 0, nz);
    for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) fn(j * nx + i, rect.x0 + (i + 0.5) * cell, rect.z0 + (j + 0.5) * cell);
  }

  stamp(c: Collider) {
    this.top = Math.max(this.top, c.y1);
    const { rect, cell, nx, nz } = this;
    const cos = Math.cos(c.rot), sin = Math.sin(c.rot);
    const hw = c.w / 2, hd = c.kind === 'cyl' ? c.w / 2 : c.d / 2;
    const ext = c.kind === 'cyl' ? hw : Math.hypot(hw, hd);
    const i0 = clamp(Math.floor((c.x - ext - rect.x0) / cell), 0, nx - 1);
    const i1 = clamp(Math.ceil((c.x + ext - rect.x0) / cell), 0, nx - 1);
    const j0 = clamp(Math.floor((c.z - ext - rect.z0) / cell), 0, nz - 1);
    const j1 = clamp(Math.ceil((c.z + ext - rect.z0) / cell), 0, nz - 1);
    for (let j = j0; j <= j1; j++) {
      const dz = rect.z0 + (j + 0.5) * cell - c.z;
      for (let i = i0; i <= i1; i++) {
        const dx = rect.x0 + (i + 0.5) * cell - c.x;
        // Drehung um y wie in three.js (gegen den Uhrzeigersinn von oben)
        const lx = dx * cos - dz * sin;
        const lz = dx * sin + dz * cos;
        let y = c.y1;
        if (c.kind === 'cyl') {
          if (lx * lx + lz * lz > hw * hw) continue;
        } else {
          if (Math.abs(lx) > hw || Math.abs(lz) > hd) continue;
          if (c.kind === 'ramp') y = c.y0 + (c.y1 - c.y0) * clamp(0.5 - lz / c.d, 0, 1);
        }
        const k = j * nx + i;
        if (c.cut || y >= this.h[k]) {
          this.h[k] = y;
          this.dusty[k] = c.dusty;
          if (c.region) this.region[k] = c.region;
        }
      }
    }
  }

  index(x: number, z: number) {
    const i = clamp(Math.floor((x - this.rect.x0) / this.cell), 0, this.nx - 1);
    const j = clamp(Math.floor((z - this.rect.z0) / this.cell), 0, this.nz - 1);
    return j * this.nx + i;
  }

  /** Bilinear geglättete Höhe */
  at(x: number, z: number) {
    const fx = clamp((x - this.rect.x0) / this.cell - 0.5, 0, this.nx - 1.001);
    const fz = clamp((z - this.rect.z0) / this.cell - 0.5, 0, this.nz - 1.001);
    const i = Math.floor(fx), j = Math.floor(fz);
    const u = fx - i, v = fz - j;
    const k = j * this.nx + i;
    const h = this.h;
    return (h[k] * (1 - u) + h[k + 1] * u) * (1 - v) + (h[k + this.nx] * (1 - u) + h[k + this.nx + 1] * u) * v;
  }

  inside(x: number, z: number, margin = 0) {
    const r = this.rect;
    return x > r.x0 + margin && x < r.x1 - margin && z > r.z0 + margin && z < r.z1 - margin;
  }

  /** Höchster Punkt im Umkreis */
  maxAround(x: number, z: number, r: number) {
    const { cell, nx, nz, rect } = this;
    const i0 = clamp(Math.floor((x - r - rect.x0) / cell), 0, nx - 1), i1 = clamp(Math.floor((x + r - rect.x0) / cell), 0, nx - 1);
    const j0 = clamp(Math.floor((z - r - rect.z0) / cell), 0, nz - 1), j1 = clamp(Math.floor((z + r - rect.z0) / cell), 0, nz - 1);
    let m = 0;
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const dx = rect.x0 + (i + 0.5) * cell - x, dz = rect.z0 + (j + 0.5) * cell - z;
        if (dx * dx + dz * dz <= r * r) m = Math.max(m, this.h[j * nx + i]);
      }
    return m;
  }

  /** Erster Treffer eines Strahls mit der Oberfläche; null = daneben. Durch alles, was höher als `over` ist, geht er hindurch. */
  raycast(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, maxT: number, over = Infinity): { x: number; y: number; z: number; t: number } | null {
    let t = 0;
    if (oy > this.top && dy < 0) t = (this.top - oy) / dy;
    let prev = t;
    while (t < maxT) {
      const y = oy + dy * t;
      const x = ox + dx * t, z = oz + dz * t;
      if (over < Infinity && this.maxAround(x, z, this.cell * 1.5) > over) {
        prev = t;
        t += 0.03;
        continue;
      }
      const g = this.at(x, z);
      if (y <= g) {
        let a = prev, b = t;
        for (let i = 0; i < 6; i++) {
          const m = (a + b) / 2;
          if (oy + dy * m <= this.at(ox + dx * m, oz + dz * m)) b = m;
          else a = m;
        }
        const hx = ox + dx * b, hz = oz + dz * b;
        return { x: hx, y: Math.min(this.at(hx, hz), oy + dy * a), z: hz, t: b };
      }
      prev = t;
      t += Math.max(0.03, Math.min(0.25, (y - g) * 0.35));
    }
    return null;
  }

  /** Gleitender Mittelwert (zwei Durchläufe) */
  blurred(radius: number): Float32Array {
    const r = Math.max(1, Math.round(radius / this.cell));
    const { nx, nz, h } = this;
    const tmp = new Float32Array(nx * nz), out = new Float32Array(nx * nz);
    for (let j = 0; j < nz; j++) {
      let s = 0;
      for (let i = -r; i <= r; i++) s += h[j * nx + clamp(i, 0, nx - 1)];
      for (let i = 0; i < nx; i++) {
        tmp[j * nx + i] = s / (2 * r + 1);
        s += h[j * nx + Math.min(nx - 1, i + r + 1)] - h[j * nx + Math.max(0, i - r)];
      }
    }
    for (let i = 0; i < nx; i++) {
      let s = 0;
      for (let j = -r; j <= r; j++) s += tmp[clamp(j, 0, nz - 1) * nx + i];
      for (let j = 0; j < nz; j++) {
        out[j * nx + i] = s / (2 * r + 1);
        s += tmp[Math.min(nz - 1, j + r + 1) * nx + i] - tmp[Math.max(0, j - r) * nx + i];
      }
    }
    return out;
  }
}
