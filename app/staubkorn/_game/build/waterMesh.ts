import * as THREE from 'three';
import { TAU } from '../core/math';

/** So viel Weg (cm) braucht das Wasser, um eine Kühlkammer zu füllen */
export const CHAMBER_RUN = 2.5;

/** Eine Stelle auf dem Weg des Wassers */
export interface Station {
  s: number;
  x: number;
  y: number;
  z: number;
}

/**
 * Alles, worin man Wasser sieht, in einem Netz: Rohre, Kühlkammer, Ausgleichsbehälter. Den Rest rechnet render/water.ts
 * aus der Form nach: Dort wird der Blick an der Außenwand gebrochen und durch den Querschnitt verfolgt.
 *
 * aRun  = Weg im Abschnitt (cm), Abschnitt, Art (0 Rohr, 1 Kammer, 2 Behälter), Schleier (nur Zylinder)
 * aAxis = Rohr: Richtung × Außenradius · Zylinder: Mitte x, Boden y, Mitte z
 * aSide = Rohr: feste Querrichtung (oben) × Innenradius · Zylinder: Innenradius, Decke y, Radius des Stabs in der Mitte
 */
export class WaterMesh {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly run: number[] = [];
  private readonly axis: number[] = [];
  private readonly side: number[] = [];
  private readonly idx: number[] = [];

  private vertex(p: THREE.Vector3, n: THREE.Vector3, run: readonly [number, number, number, number], a: THREE.Vector3, b: THREE.Vector3) {
    this.pos.push(p.x, p.y, p.z);
    this.nor.push(n.x, n.y, n.z);
    this.run.push(...run);
    this.axis.push(a.x, a.y, a.z);
    this.side.push(b.x, b.y, b.z);
    return this.pos.length / 3 - 1;
  }

  /** Rohr entlang `path`, beginnt im Abschnitt bei `from`. Gibt den Verlauf zurück. */
  pipe(path: readonly THREE.Vector3[], o: { section: number; from: number; outer: number; inner: number; seg: number }): Station[] {
    const n = path.length, out: Station[] = [], first = this.pos.length / 3;
    const dir = path.map((_, i) => path[Math.min(n - 1, i + 1)].clone().sub(path[Math.max(0, i - 1)]).normalize());
    // Querrichtung mitführen. So gewählt, dass sie auf waagerechten Stücken nach oben zeigt
    const up = new THREE.Vector3(0, 1, 0), turn = new THREE.Quaternion();
    let a = up.clone();
    if (Math.abs(dir[0].y) > 0.7) {
      const next = dir.find((d) => Math.abs(d.y) < 0.1) ?? new THREE.Vector3(1, 0, 0);
      a = next.clone().multiplyScalar(-Math.sign(dir[0].y));
    }
    let s = o.from;
    for (let i = 0; i < n; i++) {
      if (i) {
        s += path[i].distanceTo(path[i - 1]);
        a = a.clone().applyQuaternion(turn.setFromUnitVectors(dir[i - 1], dir[i]));
      }
      a.addScaledVector(dir[i], -a.dot(dir[i])).normalize();
      out.push({ s, x: path[i].x, y: path[i].y, z: path[i].z });
      const b = dir[i].clone().cross(a), da = dir[i].clone().multiplyScalar(o.outer), sa = a.clone().multiplyScalar(o.inner);
      for (let k = 0; k <= o.seg; k++) {
        const t = (k / o.seg) * TAU, m = a.clone().multiplyScalar(Math.cos(t)).addScaledVector(b, Math.sin(t));
        this.vertex(path[i].clone().addScaledVector(m, o.outer), m, [s, o.section, 0, 0], da, sa);
      }
    }
    const row = o.seg + 1;
    for (let i = 0; i < n - 1; i++)
      for (let k = 0; k < o.seg; k++) {
        const p = first + i * row + k;
        this.idx.push(p, p + 1, p + row, p + 1, p + row + 1, p + row);
      }
    return out;
  }

  /** Stehender Zylinder: Kühlkammer (`pool` aus) oder Ausgleichsbehälter. `lid`: Oberseite sichtbar, mit Fase */
  cup(o: { x: number; z: number; y0: number; y1: number; outer: number; inner: number; ceil: number; rod: number; section: number; pool: boolean; lid: boolean; veil: number; seg: number }) {
    const a = new THREE.Vector3(o.x, o.y0, o.z), b = new THREE.Vector3(o.inner, o.ceil, o.rod), run = [0, o.section, o.pool ? 2 : 1, o.veil] as const;
    const f = 0.12, rows: [number, number, number, number][] = o.lid
      ? [[o.outer, o.y0, 1, 0], [o.outer, o.y1 - f, 1, 0], [o.outer, o.y1 - f, 0.707, 0.707], [o.outer - f, o.y1, 0.707, 0.707]]
      : [[o.outer, o.y0, 1, 0], [o.outer, o.y1, 1, 0]];
    const first = this.pos.length / 3, row = o.seg + 1;
    for (const [r, y, nr, ny] of rows)
      for (let k = 0; k <= o.seg; k++) {
        const t = (k / o.seg) * TAU, c = Math.cos(t), s = Math.sin(t);
        this.vertex(new THREE.Vector3(o.x + c * r, y, o.z + s * r), new THREE.Vector3(c * nr, ny, s * nr), run, a, b);
      }
    for (let i = 0; i < rows.length - 1; i += 2)
      for (let k = 0; k < o.seg; k++) {
        const p = first + i * row + k;
        this.idx.push(p, p + row, p + 1, p + 1, p + row, p + row + 1);
      }
    if (!o.lid) return;
    const up = new THREE.Vector3(0, 1, 0), mid = this.vertex(new THREE.Vector3(o.x, o.y1, o.z), up, run, a, b);
    for (let k = 0; k <= o.seg; k++) {
      const t = (k / o.seg) * TAU, i = this.vertex(new THREE.Vector3(o.x + Math.cos(t) * (o.outer - f), o.y1, o.z + Math.sin(t) * (o.outer - f)), up, run, a, b);
      if (k) this.idx.push(mid, i, i - 1);
    }
  }

  build() {
    const g = new THREE.BufferGeometry(), put = (name: string, a: number[], n = 3) => g.setAttribute(name, new THREE.Float32BufferAttribute(a, n));
    put('position', this.pos);
    put('normal', this.nor);
    put('aRun', this.run, 4);
    put('aAxis', this.axis);
    put('aSide', this.side);
    g.setIndex(this.idx);
    return g;
  }
}
