import * as THREE from 'three';
import { TAU } from '../core/math';
import { PATTERN, type Surface } from '../build/meshBuilder';

/** Rohr, das sich jedes Bild neu verlegt (Schlauch, Antenne). */
export class DynTube {
  readonly geometry = new THREE.BufferGeometry();
  private readonly pos: THREE.BufferAttribute;
  private readonly nrm: THREE.BufferAttribute;
  private readonly p: THREE.Vector3[];
  private readonly t = new THREE.Vector3();
  private readonly n = new THREE.Vector3();
  private readonly b = new THREE.Vector3();

  constructor(readonly segs: number, readonly radial: number, s: Surface, uvRadius: number, uvLen: number) {
    const count = (segs + 1) * (radial + 1);
    this.p = Array.from({ length: segs + 1 }, () => new THREE.Vector3());
    this.pos = new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage) as THREE.BufferAttribute;
    this.nrm = new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage) as THREE.BufferAttribute;
    const uv = new Float32Array(count * 2), col = new Uint8Array(count * 4), pbr = new Uint8Array(count * 4), misc = new Uint8Array(count * 4);
    const idx: number[] = [];
    const B = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 255);
    for (let i = 0; i <= segs; i++)
      for (let j = 0; j <= radial; j++) {
        const k = i * (radial + 1) + j;
        uv[k * 2] = (j / radial) * TAU * uvRadius;
        uv[k * 2 + 1] = (i / segs) * uvLen;
        col.set([(s.color >> 16) & 255, (s.color >> 8) & 255, s.color & 255, B(s.coat ?? 0)], k * 4);
        pbr.set([B(s.rough), B(s.metal), B(s.bump ?? 0.3), B(s.dust ?? 1)], k * 4);
        misc.set([PATTERN[s.pattern ?? 'smooth'], 1, s.glow ?? 0, 16], k * 4);
        if (i < segs && j < radial) {
          const a = k, c = k + radial + 1;
          idx.push(a, a + 1, c, a + 1, c + 1, c);
        }
      }
    const g = this.geometry;
    g.setAttribute('position', this.pos);
    g.setAttribute('normal', this.nrm);
    g.setAttribute('aUv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('aCol', new THREE.BufferAttribute(col, 4, true));
    g.setAttribute('aPbr', new THREE.BufferAttribute(pbr, 4, true));
    g.setAttribute('aMisc', new THREE.BufferAttribute(misc, 4, false));
    g.setIndex(idx);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
  }

  /** `path` schreibt den Punkt bei t in das Ziel, `radius(t)` liefert den Radius. */
  update(path: (t: number, out: THREE.Vector3) => void, radius: (t: number) => number) {
    const { segs, radial, p, t, n, b } = this;
    for (let i = 0; i <= segs; i++) path(i / segs, p[i]);
    const P = this.pos.array as Float32Array, N = this.nrm.array as Float32Array;
    n.set(1, 0, 0);
    for (let i = 0; i <= segs; i++) {
      t.subVectors(p[Math.min(segs, i + 1)], p[Math.max(0, i - 1)]).normalize();
      n.addScaledVector(t, -n.dot(t)).normalize();
      b.crossVectors(t, n);
      const r = radius(i / segs);
      // Riffelung kippt die Normale entlang des Rohrs
      const dr = (radius(Math.min(1, (i + 0.5) / segs)) - radius(Math.max(0, (i - 0.5) / segs))) / Math.max(1e-4, p[Math.min(segs, i + 1)].distanceTo(p[Math.max(0, i - 1)]) / 2);
      for (let j = 0; j <= radial; j++) {
        const a = (j / radial) * TAU, c = Math.cos(a), s = Math.sin(a);
        const x = n.x * c + b.x * s, y = n.y * c + b.y * s, z = n.z * c + b.z * s;
        const k = (i * (radial + 1) + j) * 3;
        P[k] = p[i].x + x * r;
        P[k + 1] = p[i].y + y * r;
        P[k + 2] = p[i].z + z * r;
        const nx = x - t.x * dr, ny = y - t.y * dr, nz = z - t.z * dr, l = Math.hypot(nx, ny, nz);
        N[k] = nx / l;
        N[k + 1] = ny / l;
        N[k + 2] = nz / l;
      }
    }
    this.pos.needsUpdate = this.nrm.needsUpdate = true;
  }

  dispose() {
    this.geometry.dispose();
  }
}
