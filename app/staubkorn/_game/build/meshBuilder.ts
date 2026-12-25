import * as THREE from 'three';

/** Mikrostruktur-Ebenen in der Detailtextur (siehe render/textures.ts). */
export const PATTERN = { smooth: 0, grain: 1, brushed: 2, blasted: 3, scratched: 4, braid: 5, rubber: 6, powder: 7, wood: 8 } as const;
export type Pattern = keyof typeof PATTERN;

/** Oberfläche eines Bauteils. Wird pro Vertex gespeichert → ganzer PC in wenigen Draw Calls. */
export interface Surface {
  /** sRGB-Hexfarbe */
  color: number;
  rough: number;
  metal: number;
  /** Stärke der Mikrostruktur */
  bump?: number;
  pattern?: Pattern;
  /** Klarlack (nur Materialien mit Clearcoat) */
  coat?: number;
  /** Wie gut Staub haftet (0 = bleibt sauber) */
  dust?: number;
  /** Index in uPower: leuchtet mit dieser Leistung */
  glow?: number;
  glowGain?: number;
}

/** Ausschnitt im Etiketten-Atlas: u0, v0, u1, v1 */
export type UvRect = readonly [number, number, number, number];
/** Etikett auf ein `grid` legen: u nach rechts, v nach unten */
export const uvOf = (r: UvRect) => (u: number, v: number) => [r[0] + (r[2] - r[0]) * u, r[1] + (r[3] - r[1]) * v] as const;
export type P2 = readonly [number, number];

const byte = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));

/**
 * Sammelt Geometrie in einem einzigen Puffer. Alle Grundkörper haben gefaste
 * Kanten mit weichen Normalen: In der Makroaufnahme fängt jede Kante Licht.
 */
export class MeshBuilder {
  private pos: number[] = [];
  private nrm: number[] = [];
  private uvs: number[] = [];
  private col: number[] = [];
  private pbr: number[] = [];
  private misc: number[] = [];
  private idx: number[] = [];
  private n = 0;
  private stack: THREE.Matrix4[] = [];
  private m = new THREE.Matrix4();
  private tmp = new THREE.Matrix4();
  private c = [255, 255, 255, 255];
  private p = [128, 0, 0, 255];
  private x = [0, 0, 0, 0];
  /** Staubschleier-Gruppe der Kulisse (Index in uVeil) */
  veil = 0;

  get vertexCount() {
    return this.n;
  }

  get triangleCount() {
    return this.idx.length / 3;
  }

  // ---- Zustand ---------------------------------------------------------

  use(s: Surface) {
    this.c = [(s.color >> 16) & 255, (s.color >> 8) & 255, s.color & 255, byte(s.coat ?? 0)];
    this.p = [byte(s.rough), byte(s.metal), byte(s.bump ?? 0.3), byte(s.dust ?? 1)];
    this.x = [PATTERN[s.pattern ?? 'smooth'], 0, s.glow ?? 0, Math.min(255, Math.round((s.glowGain ?? 1) * 16))];
    return this;
  }

  /** Lokales Koordinatensystem für `fn` verschieben/drehen. */
  at(x: number, y: number, z: number, fn: () => void, rotY = 0, rotX = 0, rotZ = 0) {
    this.stack.push(this.m.clone());
    this.tmp.makeRotationFromEuler(new THREE.Euler(rotX, rotY, rotZ, 'YXZ')).setPosition(x, y, z);
    this.m.multiply(this.tmp);
    fn();
    this.m.copy(this.stack.pop()!);
    return this;
  }

  /** Beliebige Matrix (starr oder gleichmäßig skaliert). */
  with(matrix: THREE.Matrix4, fn: () => void) {
    this.stack.push(this.m.clone());
    this.m.multiply(matrix);
    fn();
    this.m.copy(this.stack.pop()!);
    return this;
  }

  // ---- Vertices ----------------------------------------------------------

  private v(px: number, py: number, pz: number, nx: number, ny: number, nz: number, u = 0, w = 0) {
    const e = this.m.elements;
    this.pos.push(
      e[0] * px + e[4] * py + e[8] * pz + e[12],
      e[1] * px + e[5] * py + e[9] * pz + e[13],
      e[2] * px + e[6] * py + e[10] * pz + e[14],
    );
    const ax = e[0] * nx + e[4] * ny + e[8] * nz;
    const ay = e[1] * nx + e[5] * ny + e[9] * nz;
    const az = e[2] * nx + e[6] * ny + e[10] * nz;
    const l = Math.hypot(ax, ay, az) || 1;
    this.nrm.push(ax / l, ay / l, az / l);
    this.uvs.push(u, w);
    this.col.push(this.c[0], this.c[1], this.c[2], this.c[3]);
    this.pbr.push(this.p[0], this.p[1], this.p[2], this.p[3]);
    this.misc.push(this.x[0], this.x[1] + this.veil * 2, this.x[2], this.x[3]);
    return this.n++;
  }

  /** Dreieck, das sich selbst nach den Normalen ausrichtet (keine Windungsfehler). */
  private tri(a: number, b: number, c: number) {
    const P = this.pos;
    const N = this.nrm;
    const ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2];
    const ux = P[b * 3] - ax, uy = P[b * 3 + 1] - ay, uz = P[b * 3 + 2] - az;
    const vx = P[c * 3] - ax, vy = P[c * 3 + 1] - ay, vz = P[c * 3 + 2] - az;
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
    if (cx * cx + cy * cy + cz * cz < 1e-18) return;
    const d =
      cx * (N[a * 3] + N[b * 3] + N[c * 3]) +
      cy * (N[a * 3 + 1] + N[b * 3 + 1] + N[c * 3 + 1]) +
      cz * (N[a * 3 + 2] + N[b * 3 + 2] + N[c * 3 + 2]);
    if (d >= 0) this.idx.push(a, b, c);
    else this.idx.push(a, c, b);
  }

  private quad(a: number, b: number, c: number, d: number) {
    this.tri(a, b, c);
    this.tri(a, c, d);
  }

  // ---- Grundkörper ---------------------------------------------------------

  /**
   * Quader mit Fase, steht auf y (Standard 0), in x/z zentriert.
   * `taper`: Oberseite rundum so viel kleiner (Entformungsschräge).
   * `openBottom`: steht fest auf etwas, unten also weder Fase noch Fläche. Spart bei Kleinteilen ein Drittel der Dreiecke.
   */
  box(
    w: number, h: number, d: number,
    o: { y?: number; bevel?: number; taper?: number; top?: UvRect; front?: UvRect; back?: UvRect; left?: UvRect; right?: UvRect; openBottom?: boolean } = {},
  ) {
    const y0 = o.y ?? 0;
    const t = o.taper ?? 0;
    const b = Math.min(o.bevel ?? 0.008, w * 0.49, h * 0.49, d * 0.49);
    const slope = t / h;
    const X: number[] = [], Y: number[] = [], Z: number[] = [];
    const uvIn = (r: UvRect | undefined, a: number, c: number): [number, number] =>
      r ? [r[0] + (r[2] - r[0]) * a, r[1] + (r[3] - r[1]) * c] : [0, 0];
    for (let i = 0; i < 8; i++) {
      const sx = i & 1 ? 1 : -1, sy = i & 2 ? 1 : -1, sz = i & 4 ? 1 : -1;
      const inset = sy > 0 ? t : 0;
      const hx = w / 2 - inset, hz = d / 2 - inset;
      const y = sy > 0 ? y0 + h : y0, by = sy < 0 && o.openBottom ? 0 : b;
      const fx = (sx * (hx - b)) / (2 * hx) + 0.5;
      const fz = (sz * (hz - b)) / (2 * hz) + 0.5;
      const fy = sy > 0 ? b / h : 1 - b / h;
      const side = uvIn(sx > 0 ? o.right : o.left, sx > 0 ? 1 - fz : fz, fy);
      X.push(this.v(sx * hx, y - sy * by, sz * (hz - b), sx, slope, 0, side[0], side[1]));
      const top = sy > 0 ? uvIn(o.top, fx, fz) : ([0, 0] as const);
      Y.push(this.v(sx * (hx - b), y, sz * (hz - b), 0, sy, 0, top[0], top[1]));
      const fr = uvIn(sz > 0 ? o.front : o.back, sz > 0 ? fx : 1 - fx, fy);
      Z.push(this.v(sx * (hx - b), y - sy * by, sz * hz, 0, slope, sz, fr[0], fr[1]));
    }
    this.quad(X[1], X[3], X[7], X[5]);
    this.quad(X[0], X[2], X[6], X[4]);
    this.quad(Y[2], Y[3], Y[7], Y[6]);
    if (!o.openBottom) this.quad(Y[0], Y[1], Y[5], Y[4]);
    this.quad(Z[4], Z[5], Z[7], Z[6]);
    this.quad(Z[0], Z[1], Z[3], Z[2]);
    if (b > 0) {
      // Kanten entlang x (Y–Z), y (X–Z), z (X–Y)
      for (const [i, j] of o.openBottom ? [[2, 3], [6, 7]] : [[0, 1], [2, 3], [4, 5], [6, 7]]) this.quad(Y[i], Y[j], Z[j], Z[i]);
      for (const [i, j] of [[0, 2], [1, 3], [4, 6], [5, 7]]) this.quad(X[i], X[j], Z[j], Z[i]);
      for (const [i, j] of o.openBottom ? [[2, 6], [3, 7]] : [[0, 4], [1, 5], [2, 6], [3, 7]]) this.quad(X[i], X[j], Y[j], Y[i]);
      for (let i = 0; i < 8; i++) if (i & 2 || !o.openBottom) this.tri(X[i], Y[i], Z[i]);
    }
    return this;
  }

  /**
   * Drehkörper um y. Profil von unten-innen über außen nach oben-innen [r, y].
   * `wrap`: Etikett rundum auf senkrechten Flächen.
   */
  lathe(profile: readonly P2[], seg = 24, o: { crease?: number; wrap?: UvRect; a0?: number; a1?: number } = {}) {
    const cosCrease = Math.cos(((o.crease ?? 46) * Math.PI) / 180);
    const a0 = o.a0 ?? 0;
    const a1 = o.a1 ?? Math.PI * 2;
    const segN: P2[] = [];
    for (let i = 0; i < profile.length - 1; i++) {
      const dr = profile[i + 1][0] - profile[i][0];
      const dy = profile[i + 1][1] - profile[i][1];
      const l = Math.hypot(dr, dy) || 1;
      segN.push([dy / l, -dr / l]);
    }
    let wy0 = Infinity, wy1 = -Infinity;
    if (o.wrap) {
      for (let i = 0; i < segN.length; i++) {
        if (segN[i][0] > 0.95) {
          wy0 = Math.min(wy0, profile[i][1], profile[i + 1][1]);
          wy1 = Math.max(wy1, profile[i][1], profile[i + 1][1]);
        }
      }
    }
    const blend = (a: P2, b: P2 | undefined): P2 => {
      if (!b || a[0] * b[0] + a[1] * b[1] < cosCrease) return a;
      const x = a[0] + b[0], y = a[1] + b[1];
      const l = Math.hypot(x, y) || 1;
      return [x / l, y / l];
    };
    for (let i = 0; i < segN.length; i++) {
      const p0 = profile[i], p1 = profile[i + 1];
      const n0 = blend(segN[i], segN[i - 1]);
      const n1 = blend(segN[i], segN[i + 1]);
      const wrapped = o.wrap && segN[i][0] > 0.95;
      let prevA = -1, prevB = -1;
      for (let s = 0; s <= seg; s++) {
        const f = s / seg;
        const a = a0 + (a1 - a0) * f;
        const ca = Math.cos(a), sa = Math.sin(a);
        let u = 0, va = 0, vb = 0;
        if (wrapped && o.wrap) {
          u = o.wrap[0] + (o.wrap[2] - o.wrap[0]) * (1 - f);
          va = o.wrap[3] + (o.wrap[1] - o.wrap[3]) * ((p0[1] - wy0) / (wy1 - wy0));
          vb = o.wrap[3] + (o.wrap[1] - o.wrap[3]) * ((p1[1] - wy0) / (wy1 - wy0));
        }
        const A = this.v(ca * p0[0], p0[1], sa * p0[0], ca * n0[0], n0[1], sa * n0[0], u, va);
        const B = this.v(ca * p1[0], p1[1], sa * p1[0], ca * n1[0], n1[1], sa * n1[0], u, vb);
        if (s > 0) this.quad(prevA, A, B, prevB);
        prevA = A;
        prevB = B;
      }
    }
    return this;
  }

  /** Zylinder mit Fasen, steht auf y. */
  cyl(r: number, h: number, o: { y?: number; seg?: number; bevel?: number; bottom?: boolean; wrap?: UvRect; rTop?: number; top?: UvRect } = {}) {
    const y = o.y ?? 0;
    const b = Math.min(o.bevel ?? 0.01, h * 0.45, r * 0.6);
    const rt = o.rTop ?? r;
    const seg = o.seg ?? 24;
    const prof: P2[] = [];
    if (o.bottom) prof.push([0, y], [r - b, y]);
    prof.push([r, y + (o.bottom ? b : 0)], [rt, y + h - b], [rt - b, y + h]);
    if (!o.top) prof.push([0, y + h]);
    this.lathe(prof, seg, { wrap: o.wrap });
    if (o.top) this.reliefDisc(rt - b, y + h, seg, 1, () => 0, o.top);
    return this;
  }

  /** Scheibe mit Höhenrelief (z. B. Berstkerben, Kreuzschlitz). Normalen aus der Funktion. */
  reliefDisc(r: number, y: number, seg: number, rings: number, height: (x: number, z: number) => number, uv?: UvRect) {
    const e = Math.max(0.0015, r * 0.004);
    const uvAt = (x: number, z: number): [number, number] =>
      uv ? [uv[0] + (uv[2] - uv[0]) * (x / (2 * r) + 0.5), uv[1] + (uv[3] - uv[1]) * (z / (2 * r) + 0.5)] : [0, 0];
    const vert = (x: number, z: number) => {
      const dx = (height(x + e, z) - height(x - e, z)) / (2 * e);
      const dz = (height(x, z + e) - height(x, z - e)) / (2 * e);
      const t = uvAt(x, z);
      return this.v(x, y + height(x, z), z, -dx, 1, -dz, t[0], t[1]);
    };
    const center = vert(0, 0);
    let prev: number[] = [];
    for (let k = 1; k <= rings; k++) {
      const rr = (r * k) / rings;
      const ring: number[] = [];
      for (let s = 0; s < seg; s++) {
        const a = (s / seg) * Math.PI * 2;
        ring.push(vert(Math.cos(a) * rr, Math.sin(a) * rr));
      }
      for (let s = 0; s < seg; s++) {
        const s1 = (s + 1) % seg;
        if (k === 1) this.tri(center, ring[s], ring[s1]);
        else this.quad(prev[s], ring[s], ring[s1], prev[s1]);
      }
      prev = ring;
    }
    return this;
  }

  /**
   * Freie Fläche f(u, v) auf einem Raster; Normalen aus den Nachbarpunkten.
   * `wrapU`: u schließt sich (Rohr/Hülle). `flip`: Normalen umdrehen.
   */
  grid(
    nu: number, nv: number, f: (u: number, v: number) => readonly [number, number, number],
    o: { wrapU?: boolean; flip?: boolean; uv?: (u: number, v: number) => readonly [number, number]; detailUv?: boolean } = {},
  ) {
    const P: (readonly [number, number, number])[] = [];
    const cols = nu + 1;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) P.push(f(o.wrapU && i === nu ? 0 : i / nu, j / nv));
    const at = (i: number, j: number) => {
      if (o.wrapU) i = ((i % nu) + nu) % nu;
      else i = Math.max(0, Math.min(nu, i));
      return P[Math.max(0, Math.min(nv, j)) * cols + i];
    };
    const keep = this.x[1];
    if (o.detailUv) this.x[1] = 1;
    const base = this.n;
    const sign = o.flip ? -1 : 1;
    for (let j = 0; j <= nv; j++) {
      for (let i = 0; i <= nu; i++) {
        const a = at(i + 1, j), b = at(i - 1, j), c = at(i, j + 1), d = at(i, j - 1), p = at(i, j);
        const ux = a[0] - b[0], uy = a[1] - b[1], uz = a[2] - b[2];
        const vx = c[0] - d[0], vy = c[1] - d[1], vz = c[2] - d[2];
        const t = o.uv ? o.uv(i / nu, j / nv) : ([0, 0] as const);
        this.v(p[0], p[1], p[2], sign * (vy * uz - vz * uy), sign * (vz * ux - vx * uz), sign * (vx * uy - vy * ux), t[0], t[1]);
      }
    }
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = base + j * cols + i;
        this.quad(a, a + 1, a + cols + 1, a + cols);
      }
    this.x[1] = keep;
    return this;
  }

  /** Rohr entlang eines Pfads (Kabel, Schlauch, Draht). */
  tube(path: readonly THREE.Vector3[], radius: number | ((t: number) => number), radial = 8, o: { caps?: boolean; detailUv?: boolean } = {}) {
    const n = path.length;
    const rAt = typeof radius === 'number' ? () => radius : radius;
    const tan = path.map((_, i) => path[Math.min(n - 1, i + 1)].clone().sub(path[Math.max(0, i - 1)]).normalize());
    const N = new THREE.Vector3(Math.abs(tan[0].y) > 0.9 ? 1 : 0, Math.abs(tan[0].y) > 0.9 ? 0 : 1, 0);
    N.sub(tan[0].clone().multiplyScalar(N.dot(tan[0]))).normalize();
    const B = new THREE.Vector3();
    const keep = this.x[1];
    if (o.detailUv) this.x[1] = 1;
    const rings: number[][] = [];
    let len = 0;
    for (let i = 0; i < n; i++) {
      if (i > 0) {
        len += path[i].distanceTo(path[i - 1]);
        N.sub(tan[i].clone().multiplyScalar(N.dot(tan[i]))).normalize();
      }
      B.crossVectors(tan[i], N);
      const r = rAt(i / (n - 1));
      const ring: number[] = [];
      for (let s = 0; s <= radial; s++) {
        const a = (s / radial) * Math.PI * 2;
        const c = Math.cos(a), q = Math.sin(a);
        const nx = N.x * c + B.x * q, ny = N.y * c + B.y * q, nz = N.z * c + B.z * q;
        const u = o.detailUv ? (s / radial) * Math.PI * 2 * r : 0;
        ring.push(this.v(path[i].x + nx * r, path[i].y + ny * r, path[i].z + nz * r, nx, ny, nz, u, o.detailUv ? len : 0));
      }
      rings.push(ring);
    }
    for (let i = 1; i < n; i++)
      for (let s = 0; s < radial; s++) this.quad(rings[i - 1][s], rings[i - 1][s + 1], rings[i][s + 1], rings[i][s]);
    this.x[1] = 0;
    if (o.caps !== false) {
      for (const [i, sgn] of [[0, -1], [n - 1, 1]] as const) {
        const t = tan[i];
        const c = this.v(path[i].x, path[i].y, path[i].z, t.x * sgn, t.y * sgn, t.z * sgn);
        const ring = rings[i].map((k) => {
          const e = this.pos;
          return [e[k * 3], e[k * 3 + 1], e[k * 3 + 2]];
        });
        // Punkte sind schon transformiert → direkt übernehmen
        const cap = ring.map((p) => {
          const id = this.v(0, 0, 0, t.x * sgn, t.y * sgn, t.z * sgn);
          this.pos[id * 3] = p[0];
          this.pos[id * 3 + 1] = p[1];
          this.pos[id * 3 + 2] = p[2];
          return id;
        });
        for (let s = 0; s < radial; s++) this.tri(c, cap[s], cap[s + 1]);
      }
    }
    this.x[1] = keep;
    return this;
  }

  /**
   * Umriss (x/z) nach oben ziehen, mit Fase an der Oberkante und Löchern.
   * Gebogene Umrisse werden bis `crease` Grad glatt schattiert.
   */
  extrude(
    outline: readonly P2[], h: number,
    o: { y?: number; bevel?: number; holes?: readonly (readonly P2[])[]; crease?: number; bottom?: boolean; top?: { rect: UvRect; w: number; d: number }; chamfer?: Surface } = {},
  ) {
    const y0 = o.y ?? 0;
    const b = Math.min(o.bevel ?? 0.008, h * 0.45);
    const cosCrease = Math.cos(((o.crease ?? 40) * Math.PI) / 180);
    const area = (p: readonly P2[]) => {
      let s = 0;
      for (let i = 0; i < p.length; i++) {
        const q = p[(i + 1) % p.length];
        s += p[i][0] * q[1] - q[0] * p[i][1];
      }
      return s / 2;
    };
    const topUv = (x: number, z: number): [number, number] => {
      if (!o.top) return [0, 0];
      const { rect, w, d } = o.top;
      return [rect[0] + (rect[2] - rect[0]) * (x / w + 0.5), rect[1] + (rect[3] - rect[1]) * (z / d + 0.5)];
    };
    const loops = [outline, ...(o.holes ?? [])].map((pts, li) => {
      const ccw = area(pts) > 0;
      const wantCcw = li === 0;
      const p = ccw === wantCcw ? [...pts] : [...pts].reverse();
      const n = p.length;
      // Außennormalen der Kanten (Loch: zeigt ins Loch)
      const en = p.map((a, i) => {
        const c = p[(i + 1) % n];
        const dx = c[0] - a[0], dz = c[1] - a[1];
        const l = Math.hypot(dx, dz) || 1;
        return [dz / l, -dx / l] as const;
      });
      const inner = p.map((a, i) => {
        const n0 = en[(i + n - 1) % n], n1 = en[i];
        const x = n0[0] + n1[0], z = n0[1] + n1[1];
        const k = Math.max(0.25, 1 + n0[0] * n1[0] + n0[1] * n1[1]);
        return [a[0] - (x / k) * b, a[1] - (z / k) * b] as const;
      });
      return { p, en, inner, n };
    });
    // Wände + Fase
    for (const { p, en, inner, n } of loops) {
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const e = en[i], ep = en[(i + n - 1) % n], enx = en[j];
        const smooth = (q: P2): P2 => (e[0] * q[0] + e[1] * q[1] > cosCrease ? [e[0] + q[0], e[1] + q[1]] : e);
        const na = smooth(ep), nb = smooth(enx);
        const a0 = this.v(p[i][0], y0, p[i][1], na[0], 0, na[1]);
        const b0 = this.v(p[j][0], y0, p[j][1], nb[0], 0, nb[1]);
        const a1 = this.v(p[i][0], y0 + h - b, p[i][1], na[0], 0, na[1]);
        const b1 = this.v(p[j][0], y0 + h - b, p[j][1], nb[0], 0, nb[1]);
        this.quad(a0, b0, b1, a1);
        const ta = topUv(inner[i][0], inner[i][1]), tb = topUv(inner[j][0], inner[j][1]);
        if (o.chamfer) {
          // blank gefräste Fase: eigene Oberfläche mit flacher Normale
          const keep = [this.c, this.p, this.x];
          this.use(o.chamfer);
          const c0 = this.v(p[i][0], y0 + h - b, p[i][1], na[0], 1, na[1]);
          const c1 = this.v(p[j][0], y0 + h - b, p[j][1], nb[0], 1, nb[1]);
          const c2 = this.v(inner[j][0], y0 + h, inner[j][1], nb[0], 1, nb[1]);
          const c3 = this.v(inner[i][0], y0 + h, inner[i][1], na[0], 1, na[1]);
          this.quad(c0, c1, c2, c3);
          [this.c, this.p, this.x] = keep;
          continue;
        }
        const a2 = this.v(inner[i][0], y0 + h, inner[i][1], 0, 1, 0, ta[0], ta[1]);
        const b2 = this.v(inner[j][0], y0 + h, inner[j][1], 0, 1, 0, tb[0], tb[1]);
        this.quad(a1, b1, b2, a2);
      }
    }
    // Deckel
    const toV = (l: readonly P2[]) => l.map((q) => new THREE.Vector2(q[0], q[1]));
    const caps: [number, number, 'inner' | 'p'][] = [[y0 + h, 1, 'inner']];
    if (o.bottom) caps.push([y0, -1, 'p']);
    for (const [y, ny, key] of caps) {
      const c = toV(loops[0][key]);
      const hs = loops.slice(1).map((l) => toV(l[key]));
      const faces = THREE.ShapeUtils.triangulateShape(c, hs);
      const ids = [...c, ...hs.flat()].map((q) => {
        const t = ny > 0 ? topUv(q.x, q.y) : ([0, 0] as const);
        return this.v(q.x, y, q.y, 0, ny, 0, t[0], t[1]);
      });
      for (const [a, bb, cc] of faces) this.tri(ids[a], ids[bb], ids[cc]);
    }
    return this;
  }

  /**
   * Weich gerundeter Kasten (Gehäuseschale): `rc` Eckenradius im Grundriss, `rt`/`rb`
   * Radius der oberen/unteren Kante. `warp` verformt frei, Normalen folgen.
   */
  pillow(
    w: number, h: number, d: number,
    o: { y?: number; rc?: number; rt?: number; rb?: number; seg?: number; steps?: number; closed?: boolean; top?: UvRect; warp?: (x: number, y: number, z: number) => readonly [number, number, number] } = {},
  ) {
    const y0 = o.y ?? 0, seg = o.seg ?? 6, steps = o.steps ?? 5;
    const rc = Math.min(o.rc ?? 0.1, w / 2, d / 2);
    const rt = Math.min(o.rt ?? 0.05, h * 0.95, w * 0.49, d * 0.49), rb = Math.min(o.rb ?? 0.02, h - rt, w * 0.49, d * 0.49);
    const put = (x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number) => {
      if (!o.warp) return this.v(x, y, z, nx, ny, nz, u, v);
      const e = 0.002, f = o.warp;
      const p = f(x, y, z);
      // Normale über die Ableitung der Verformung (Kreuzprodukt zweier Tangenten)
      const t = Math.abs(ny) > 0.9 ? [1, 0, 0] : [-nz, 0, nx];
      const b = [ny * t[2] - nz * t[1], nz * t[0] - nx * t[2], nx * t[1] - ny * t[0]];
      const q = f(x + t[0] * e, y + t[1] * e, z + t[2] * e), r = f(x + b[0] * e, y + b[1] * e, z + b[2] * e);
      const ax = q[0] - p[0], ay = q[1] - p[1], az = q[2] - p[2], bx = r[0] - p[0], by = r[1] - p[1], bz = r[2] - p[2];
      return this.v(p[0], p[1], p[2], ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx, u, v);
    };
    // Ringe: [Einzug, Höhe, Normale radial, Normale hoch]
    const rings: [number, number, number, number][] = [];
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * (Math.PI / 2);
      rings.push([rb * (1 - Math.sin(a)), y0 + rb * (1 - Math.cos(a)), Math.sin(a), -Math.cos(a)]);
    }
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * (Math.PI / 2);
      rings.push([rt * (1 - Math.cos(a)), y0 + h - rt + rt * Math.sin(a), Math.cos(a), Math.sin(a)]);
    }
    const n = 4 * (seg + 1);
    const at = (inset: number, i: number): [number, number, number, number] => {
      const corner = Math.floor(i / (seg + 1)), k = i % (seg + 1);
      const [sx, sz, a0] = [[1, -1, -90], [1, 1, 0], [-1, 1, 90], [-1, -1, 180]][corner];
      const a = ((a0 + (90 * k) / seg) * Math.PI) / 180;
      const r = Math.max(0, rc - inset), shift = Math.max(rc, inset);
      return [sx * (w / 2 - shift) + Math.cos(a) * r, sz * (d / 2 - shift) + Math.sin(a) * r, Math.cos(a), Math.sin(a)];
    };
    const uv = (x: number, z: number): [number, number] => {
      if (!o.top) return [0, 0];
      const W = w - 2 * rt, D = d - 2 * rt;
      return [o.top[0] + (o.top[2] - o.top[0]) * (x / W + 0.5), o.top[1] + (o.top[3] - o.top[1]) * (z / D + 0.5)];
    };
    let prev: number[] = [];
    for (const [inset, y, nr, nu] of rings) {
      const ring: number[] = [];
      for (let i = 0; i < n; i++) {
        const [x, z, cx, cz] = at(inset, i);
        ring.push(put(x, y, z, cx * nr, nu, cz * nr, 0, 0));
      }
      if (prev.length) for (let i = 0; i < n; i++) this.quad(prev[i], prev[(i + 1) % n], ring[(i + 1) % n], ring[i]);
      prev = ring;
    }
    for (const top of o.closed === false ? [true] : [true, false]) {
      const inset = top ? rt : rb, y = top ? y0 + h : y0, ny = top ? 1 : -1;
      const c = put(0, y, 0, 0, ny, 0, ...uv(0, 0));
      const ring = Array.from({ length: n }, (_, i) => {
        const [x, z] = at(inset, i);
        const t = top ? uv(x, z) : [0, 0];
        return put(x, y, z, 0, ny, 0, t[0], t[1]);
      });
      for (let i = 0; i < n; i++) this.tri(c, ring[i], ring[(i + 1) % n]);
    }
    return this;
  }

  /** Gebogenes Blech/Beinchen: Pfad in x/y, Breite entlang z. */
  strip(path: readonly P2[], width: number, thick: number) {
    const n = path.length;
    const off = path.map((p, i) => {
      const dir = (a: P2, c: P2): P2 => {
        const l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
        return [(c[0] - a[0]) / l, (c[1] - a[1]) / l];
      };
      const d0 = i > 0 ? dir(path[i - 1], p) : dir(p, path[i + 1]);
      const d1 = i < n - 1 ? dir(p, path[i + 1]) : d0;
      const l = Math.hypot(d0[0] + d1[0], d0[1] + d1[1]) || 1;
      const nx = -(d0[1] + d1[1]) / l, ny = (d0[0] + d1[0]) / l;
      // Gehrung: im Knick bleibt das Blech gleich dick
      const k = Math.min(1.6, 1 / Math.max(0.4, -nx * d0[1] + ny * d0[0]));
      return { nx, ny, k };
    });
    const hw = width / 2, ht = thick / 2;
    const row = (i: number, side: number, z: number, n3: readonly [number, number, number]) => {
      const o = off[i];
      return this.v(path[i][0] + o.nx * ht * side * o.k, path[i][1] + o.ny * ht * side * o.k, z, n3[0], n3[1], n3[2]);
    };
    for (let i = 0; i < n - 1; i++) {
      for (const side of [1, -1]) {
        const o0 = off[i], o1 = off[i + 1];
        const a = row(i, side, -hw, [o0.nx * side, o0.ny * side, 0]);
        const b = row(i, side, hw, [o0.nx * side, o0.ny * side, 0]);
        const c = row(i + 1, side, hw, [o1.nx * side, o1.ny * side, 0]);
        const d = row(i + 1, side, -hw, [o1.nx * side, o1.ny * side, 0]);
        this.quad(a, b, c, d);
        const z = hw * side;
        const e = row(i, 1, z, [0, 0, side]);
        const f = row(i, -1, z, [0, 0, side]);
        const g = row(i + 1, -1, z, [0, 0, side]);
        const h = row(i + 1, 1, z, [0, 0, side]);
        this.quad(e, f, g, h);
      }
    }
    for (const [i, s] of [[0, -1], [n - 1, 1]] as const) {
      const o = off[i];
      const tx = o.ny * s, ty = -o.nx * s;
      const a = row(i, 1, -hw, [tx, ty, 0]);
      const b = row(i, 1, hw, [tx, ty, 0]);
      const c = row(i, -1, hw, [tx, ty, 0]);
      const d = row(i, -1, -hw, [tx, ty, 0]);
      this.quad(a, b, c, d);
    }
    return this;
  }

  /** Fertige three.js-Geometrie übernehmen. */
  append(g: THREE.BufferGeometry) {
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    const base = this.n;
    for (let i = 0; i < p.count; i++) this.v(p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i));
    if (g.index) for (let i = 0; i < g.index.count; i += 3) this.tri(base + g.index.getX(i), base + g.index.getX(i + 1), base + g.index.getX(i + 2));
    else for (let i = 0; i < p.count; i += 3) this.tri(base + i, base + i + 1, base + i + 2);
    return this;
  }

  // ---- Ausgabe -------------------------------------------------------------

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.pos), 3));
    const nn = new Int16Array(this.n * 4);
    for (let i = 0; i < this.n; i++) {
      nn[i * 4] = Math.round(this.nrm[i * 3] * 32767);
      nn[i * 4 + 1] = Math.round(this.nrm[i * 3 + 1] * 32767);
      nn[i * 4 + 2] = Math.round(this.nrm[i * 3 + 2] * 32767);
    }
    g.setAttribute('normal', new THREE.BufferAttribute(nn, 4, true));
    g.setAttribute('aUv', new THREE.BufferAttribute(new Float32Array(this.uvs), 2));
    g.setAttribute('aCol', new THREE.BufferAttribute(new Uint8Array(this.col), 4, true));
    g.setAttribute('aPbr', new THREE.BufferAttribute(new Uint8Array(this.pbr), 4, true));
    g.setAttribute('aMisc', new THREE.BufferAttribute(new Uint8Array(this.misc), 4, false));
    g.setIndex(this.n > 65535 ? new THREE.BufferAttribute(new Uint32Array(this.idx), 1) : new THREE.BufferAttribute(new Uint16Array(this.idx), 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    this.pos = []; this.nrm = []; this.uvs = []; this.col = []; this.pbr = []; this.misc = []; this.idx = [];
    return g;
  }
}

// ---- Umrisse --------------------------------------------------------------

export function roundRect(w: number, d: number, r: number, seg = 4, cx = 0, cz = 0): P2[] {
  const out: P2[] = [];
  const rr = Math.min(r, w / 2, d / 2);
  for (const [sx, sz, a0] of [[1, -1, -90], [1, 1, 0], [-1, 1, 90], [-1, -1, 180]] as const) {
    for (let i = 0; i <= seg; i++) {
      const a = ((a0 + (90 * i) / seg) * Math.PI) / 180;
      out.push([cx + sx * (w / 2 - rr) + Math.cos(a) * rr, cz + sz * (d / 2 - rr) + Math.sin(a) * rr]);
    }
  }
  return out;
}

export function circle(r: number, seg = 24, cx = 0, cz = 0): P2[] {
  return Array.from({ length: seg }, (_, i) => {
    const a = (i / seg) * Math.PI * 2;
    return [cx + Math.cos(a) * r, cz + Math.sin(a) * r] as const;
  });
}

/** Kubische Bézierkurve als Punktliste. */
export function bezier(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, n: number): THREE.Vector3[] {
  return new THREE.CubicBezierCurve3(a, b, c, d).getPoints(n);
}

/** Glatte Kurve durch Punkte. */
export function smoothPath(points: readonly THREE.Vector3[], n: number): THREE.Vector3[] {
  return new THREE.CatmullRomCurve3([...points], false, 'centripetal').getPoints(n);
}
