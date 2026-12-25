import { BALANCE } from '../config/balance';
import { clamp } from '../core/math';
import type { Heightfield } from './heightfield';

/** Exakte euklidische Abstandskarte (Felzenszwalb/Huttenlocher), Ergebnis in Zellen. */
function distance(mask: Uint8Array, nx: number, nz: number): Float32Array {
  const INF = 1e12;
  const f = new Float64Array(nx * nz);
  for (let i = 0; i < f.length; i++) f[i] = mask[i] ? 0 : INF;
  const n = Math.max(nx, nz);
  const v = new Int32Array(n), z = new Float64Array(n + 1), g = new Float64Array(n), d = new Float64Array(n);
  const pass = (len: number) => {
    let k = 0;
    v[0] = 0;
    z[0] = -INF;
    z[1] = INF;
    for (let q = 1; q < len; q++) {
      let s = (g[q] + q * q - (g[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      while (s <= z[k]) {
        k--;
        s = (g[q] + q * q - (g[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      }
      k++;
      v[k] = q;
      z[k] = s;
      z[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < len; q++) {
      while (z[k + 1] < q) k++;
      d[q] = (q - v[k]) * (q - v[k]) + g[v[k]];
    }
  };
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < nz; j++) g[j] = f[j * nx + i];
    pass(nz);
    for (let j = 0; j < nz; j++) f[j * nx + i] = d[j];
  }
  const out = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) g[i] = f[j * nx + i];
    pass(nx);
    for (let i = 0; i < nx; i++) out[j * nx + i] = Math.sqrt(d[i]);
  }
  return out;
}

/** Standhöhen, die `reachable` getrennt betrachtet: Auf einer Rampe reicht der Arm je nach Höhe verschieden weit */
const BANDS = [0, 0.3, 0.6, 0.9, 1.2, 1.5, 1.8, 2.1, 2.6] as const;

/** Wo der Roboter fahren kann: Abstand zur nächsten Stufe oder Bereichskante. */
export class DriveMap {
  /** Abstand in cm */
  private readonly d: Float32Array;

  constructor(readonly field: Heightfield) {
    const { nx, nz, h, cell } = field;
    const edge = new Uint8Array(nx * nz);
    const step = BALANCE.robot.stepHeight;
    // Kanten über zwei Zellen messen: Rampen bleiben befahrbar, Stufen nicht
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const k = j * nx + i;
        if (field.cliff[k]) edge[k] = 1;
        if (i + 1 < nx && Math.abs(h[k + 1] - h[k]) > step) edge[k] = edge[k + 1] = 1;
        if (j + 1 < nz && Math.abs(h[k + nx] - h[k]) > step) edge[k] = edge[k + nx] = 1;
      }
    const m = Math.round(0.06 / cell);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) if (i < m || j < m || i >= nx - m || j >= nz - m) edge[j * nx + i] = 1;
    this.d = distance(edge, nx, nz);
    for (let i = 0; i < this.d.length; i++) this.d[i] *= cell;
  }

  clearance(x: number, z: number) {
    const f = this.field;
    const fx = clamp((x - f.rect.x0) / f.cell - 0.5, 0, f.nx - 1.001), fz = clamp((z - f.rect.z0) / f.cell - 0.5, 0, f.nz - 1.001);
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * f.nx + i, d = this.d;
    return (d[k] * (1 - u) + d[k + 1] * u) * (1 - v) + (d[k + f.nx] * (1 - u) + d[k + f.nx + 1] * u) * v;
  }

  /** Schiebt einen Kreis aus Hindernissen heraus, gibt die Stoßstärke zurück. */
  resolve(p: { x: number; z: number }, r: number): { nx: number; nz: number; depth: number } | null {
    let nx = 0, nz = 0, depth = 0;
    for (let it = 0; it < 4; it++) {
      const d = this.clearance(p.x, p.z);
      if (d >= r) break;
      const e = 0.05;
      let gx = this.clearance(p.x + e, p.z) - this.clearance(p.x - e, p.z), gz = this.clearance(p.x, p.z + e) - this.clearance(p.x, p.z - e);
      const l = Math.hypot(gx, gz);
      if (l < 1e-5) break;
      gx /= l;
      gz /= l;
      p.x += gx * (r - d);
      p.z += gz * (r - d);
      nx = gx;
      nz = gz;
      depth = Math.max(depth, r - d);
    }
    return depth > 0 ? { nx, nz, depth } : null;
  }

  /** Alle Zellen, zu denen der Roboter von diesen Stellen aus fahren kann. */
  roam(from: readonly { x: number; z: number }[], radius: number): Uint8Array {
    const { nx, nz } = this.field;
    const seen = new Uint8Array(nx * nz);
    const queue = new Int32Array(nx * nz);
    let a = 0, b = 0;
    for (const s of from) {
      const k = this.field.index(s.x, s.z);
      if (seen[k]) continue;
      seen[k] = 1;
      queue[b++] = k;
    }
    while (a < b) {
      const k = queue[a++];
      const i = k % nx, j = (k / nx) | 0;
      for (const [n, inside] of [[k - 1, i > 0], [k + 1, i < nx - 1], [k - nx, j > 0], [k + nx, j < nz - 1]] as const) {
        if (inside && !seen[n] && this.d[n] >= radius) {
          seen[n] = 1;
          queue[b++] = n;
        }
      }
    }
    return seen;
  }

  /**
   * Staubzellen, die sich wirklich absaugen lassen: Es muss eine Düsenstellung
   * geben, die der Arm von einer befahrbaren Stelle aus schafft und die nicht
   * zu hoch über der Zelle liegt. Nur diese Fläche zählt für „sauber".
   */
  reachable(from: readonly { x: number; z: number }[], o: { radius: number; rim: number; suction: number; reachUp: number; reach: (top: number) => number }): Uint8Array {
    const { nx, nz, h, cell } = this.field;
    const seen = this.roam(from, o.radius), out = new Uint8Array(nx * nz);
    const disc = (r: number) => {
      const n = Math.ceil(r / cell), list: [number, number][] = [];
      for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) if (Math.hypot(i, j) * cell <= r) list.push([i, j]);
      return list;
    };
    // jede zweite Zelle als Düsenstellung genügt
    // Vor hohen Teilen hält der Arm etwas Abstand, deshalb zählt nur der innere Saugfleck
    const rim = disc(o.rim + 0.06).filter(([i, j]) => (i + j) % 2 === 0), spot = disc(o.suction * 0.74);
    // Was die Düse schafft, zählt ab den Rädern: Wer oben auf der Festplatte steht, kommt höher als vom Boden aus.
    for (let b = 0; b + 1 < BANDS.length; b++) {
      const low = BANDS[b], high = BANDS[b + 1];
      let any = false;
      const stand = seen.map((s, k) => {
        const on = s && (h[k] >= low || b === 0) && h[k] < high ? 1 : 0;
        if (on) any = true;
        return on;
      });
      if (!any) continue;
      const dist = distance(stand, nx, nz);
      for (let j = 0; j < nz; j += 2)
        for (let i = 0; i < nx; i += 2) {
          const far = dist[j * nx + i] * cell;
          if (far > 2.1) continue;
          let top = -10;
          for (const [a, b] of rim) {
            const x = i + a, z = j + b;
            if (x >= 0 && z >= 0 && x < nx && z < nz) top = Math.max(top, h[z * nx + x]);
          }
          // Es gilt die ungünstigere Kante der Stufe: hinauf von ihrem unteren, hinab von ihrem oberen Rand
          if (top - low > o.reachUp || far > Math.min(o.reach(top - low), o.reach(top - high))) continue;
          for (const [a, b] of spot) {
            const x = i + a, z = j + b;
            if (x < 0 || z < 0 || x >= nx || z >= nz) continue;
            // Zu tief unter der Düse kommt nichts mehr an, und auf ein höheres Teil daneben reicht sie nicht
            const k = z * nx + x, gap = top - h[k];
            if (gap < 0.9 && gap > -0.1) out[k] = 1;
          }
        }
    }
    return out;
  }
}
