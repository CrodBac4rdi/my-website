import * as THREE from 'three';
import { LAMP_SLOTS, type Shared } from '../render/shared';

type V3 = readonly [number, number, number];

/** Grober Klotz für die Lichtverteilung (Welt, Minimum und Maximum). `pass` = Anteil, der durchkommt (Gitter, Glas). */
export type RoomBox = readonly [min: V3, max: V3, pass?: number];

/** Leuchtengruppe: Punkte, die gemeinsam an- und ausgehen. `dir`: strahlt nur in diesen Halbraum. */
export interface RoomLamp {
  points: readonly V3[];
  gain: number;
  dir?: V3;
}

export interface Room {
  min: V3;
  max: V3;
  cell: number;
  solids: readonly RoomBox[];
  lamps: readonly RoomLamp[];
  /** Faktor auf den Himmelsanteil */
  sky: number;
}

/**
 * Verteilt Umgebungslicht und farbige Leuchten einmalig im Gehäuse, mit Verdeckung.
 * Ergebnis: zwei kleine 3D-Texturen, aus denen jeder Shader sein weiches Raumlicht liest.
 */
export function bakeRoom(shared: Shared, room: Room | null): { dispose(): void } {
  const [nx, ny, nz] = room ? [0, 1, 2].map((a) => Math.max(2, Math.round((room.max[a] - room.min[a]) / room.cell))) : [1, 1, 1];
  const n = nx * ny * nz;
  const a = new Uint8Array(n * 4), b = new Uint8Array(n * 4);
  if (!room) a[0] = 255;
  else fill(room, nx, ny, nz, a, b);
  const make = (d: Uint8Array<ArrayBuffer>) => {
    const t = new THREE.Data3DTexture(d, nx, ny, nz);
    t.format = THREE.RGBAFormat;
    t.minFilter = t.magFilter = THREE.LinearFilter;
    t.wrapS = t.wrapT = t.wrapR = THREE.ClampToEdgeWrapping;
    t.needsUpdate = true;
    return t;
  };
  const A = make(a), B = make(b);
  shared.uRoomA.value = A;
  shared.uRoomB.value = B;
  if (room) {
    shared.uRoomMin.value.set(...room.min);
    shared.uRoomInv.value.set(1 / (room.max[0] - room.min[0]), 1 / (room.max[1] - room.min[1]), 1 / (room.max[2] - room.min[2]));
  }
  return {
    dispose() {
      A.dispose();
      B.dispose();
    },
  };
}

function fill(room: Room, nx: number, ny: number, nz: number, a: Uint8Array, b: Uint8Array) {
  const { min, cell } = room, n = nx * ny * nz;
  const pass = new Float32Array(n).fill(1);
  const axis = (v: number, k: number) => (v - min[k]) / cell;
  for (const [lo, hi, p = 0] of room.solids) {
    const i0 = Math.max(0, Math.round(axis(lo[0], 0))), i1 = Math.min(nx, Math.max(i0 + 1, Math.round(axis(hi[0], 0))));
    const j0 = Math.max(0, Math.round(axis(lo[1], 1))), j1 = Math.min(ny, Math.max(j0 + 1, Math.round(axis(hi[1], 1))));
    const k0 = Math.max(0, Math.round(axis(lo[2], 2))), k1 = Math.min(nz, Math.max(k0 + 1, Math.round(axis(hi[2], 2))));
    for (let k = k0; k < k1; k++) for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) pass[(k * ny + j) * nx + i] = Math.min(pass[(k * ny + j) * nx + i], p);
  }
  /** Lichtanteil auf dem Weg von (x, y, z) in Richtung d, höchstens `far` Zellen weit */
  const travel = (x: number, y: number, z: number, dx: number, dy: number, dz: number, far: number) => {
    let t = 1;
    for (let s = 1; s < far; s++) {
      const i = Math.floor(x + dx * s), j = Math.floor(y + dy * s), k = Math.floor(z + dz * s);
      if (i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz) return t;
      t *= pass[(k * ny + j) * nx + i];
      if (t < 0.02) return 0;
    }
    return t;
  };
  const RAYS = 56, dirs: V3[] = [];
  for (let i = 0; i < RAYS; i++) {
    const y = 1 - (2 * i + 1) / RAYS, r = Math.sqrt(1 - y * y), t = i * 2.399963;
    dirs.push([Math.cos(t) * r, y, Math.sin(t) * r]);
  }
  const ch = 1 + LAMP_SLOTS, out = new Float32Array(n * ch);
  for (let k = 0; k < nz; k++)
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const c = (k * ny + j) * nx + i;
        if (pass[c] < 0.1) continue;
        const x = i + 0.5, y = j + 0.5, z = k + 0.5;
        let sky = 0;
        for (const [dx, dy, dz] of dirs) sky += travel(x, y, z, dx, dy, dz, 200);
        out[c * ch] = (sky / RAYS) * room.sky;
        room.lamps.forEach((l, li) => {
          let s = 0;
          for (const p of l.points) {
            const dx = axis(p[0], 0) - x, dy = axis(p[1], 1) - y, dz = axis(p[2], 2) - z;
            const d = Math.hypot(dx, dy, dz) + 1e-3;
            // Licht streut im Gehäuse: auch hinter der Lichtquelle bleibt es nicht ganz schwarz
            const f = l.dir ? 0.12 + 0.88 * Math.max(0, -(l.dir[0] * dx + l.dir[1] * dy + l.dir[2] * dz) / d) : 1;
            s += (f * travel(x, y, z, dx / d, dy / d, dz / d, d - 0.8)) / (3 + d * d * cell * cell);
          }
          out[c * ch + 1 + li] = (s / l.points.length) * l.gain;
        });
      }
  // In massive Zellen fließt der Wert der Nachbarn, sonst dunkeln Oberflächen ab
  const solid = Uint8Array.from(pass, (p) => (p < 0.1 ? 1 : 0));
  for (let round = 0; round < 2; round++) {
    const next = solid.slice();
    for (let k = 0; k < nz; k++)
      for (let j = 0; j < ny; j++)
        for (let i = 0; i < nx; i++) {
          const c = (k * ny + j) * nx + i;
          if (!solid[c]) continue;
          let m = 0;
          for (const [di, dj, dk] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
            const x = i + di, y = j + dj, z = k + dk;
            if (x < 0 || y < 0 || z < 0 || x >= nx || y >= ny || z >= nz) continue;
            const o = (z * ny + y) * nx + x;
            if (solid[o]) continue;
            m++;
            for (let q = 0; q < ch; q++) out[c * ch + q] += out[o * ch + q];
          }
          if (!m) continue;
          for (let q = 0; q < ch; q++) out[c * ch + q] /= m;
          next[c] = 0;
        }
    solid.set(next);
  }
  const byte = (v: number) => Math.round(Math.sqrt(Math.min(1, v)) * 255);
  for (let c = 0; c < n; c++)
    for (let q = 0; q < 4; q++) {
      a[c * 4 + q] = byte(out[c * ch + q]);
      b[c * 4 + q] = byte(out[c * ch + 4 + q]);
    }
}
