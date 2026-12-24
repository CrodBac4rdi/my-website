import * as THREE from 'three';
import type { Quality } from '../config/quality';
import type { Rng } from '../core/math';
import type { Collider } from '../world/heightfield';
import type { BoardArt } from './boardArt';
import type { LabelAtlas } from './labelAtlas';
import { MeshBuilder } from './meshBuilder';

/** Etwas, das nach der Reinigung wieder anläuft. */
export interface PowerSpot {
  id: string;
  x: number;
  z: number;
  y: number;
  /** Prüfradius: hier muss es sauber sein */
  r: number;
  /** Index in uPower */
  slots: readonly number[];
  /** Zielleistung */
  power: number;
  color: number;
  /** gehört zur Staubregion eines Bauteils (statt Prüfradius) */
  region?: number;
}

/**
 * Baukasten: `place` verschiebt Modell, Platinenbild und Kollisionsform gemeinsam.
 * Bauteile werden in lokalen Koordinaten beschrieben, y = 0 ist die Platine.
 */
export class Kit {
  readonly mesh = new MeshBuilder();
  readonly colliders: Collider[] = [];
  readonly spots: PowerSpot[] = [];
  private frame: { x: number; z: number; rot: number } = { x: 0, z: 0, rot: 0 };
  private lift = 0;
  private readonly busy: { x: number; z: number; r: number }[] = [];

  constructor(readonly art: BoardArt, readonly labels: LabelAtlas, readonly q: Quality, readonly rng: Rng) {}

  get fine() {
    return this.q.name !== 'low';
  }

  toWorld(x: number, z: number): [number, number] {
    const { x: fx, z: fz, rot } = this.frame;
    const c = Math.cos(rot), s = Math.sin(rot);
    return [fx + x * c + z * s, fz - x * s + z * c];
  }

  place(x: number, z: number, rot: number, fn: () => void) {
    const keep = this.frame;
    const [wx, wz] = this.toWorld(x, z);
    this.frame = { x: wx, z: wz, rot: keep.rot + rot };
    this.mesh.at(x, 0, z, () => this.art.at(x, z, rot, fn), rot);
    this.frame = keep;
  }

  /**
   * Auf einer Etage bauen: Die Karte bleibt aufgeklappt, nur das Modell wandert an seinen
   * Platz in der Welt. `lift` = Höhe der Unterlage über dem Boden der Etage.
   */
  on(level: { y: number; z: number }, lift: number, fn: () => void) {
    const keep = this.lift;
    this.lift = lift;
    this.mesh.at(0, level.y + lift, level.z, fn);
    this.lift = keep;
  }

  private add(c: Collider) {
    c.y0 += this.lift;
    c.y1 += this.lift;
    this.colliders.push(c);
  }

  /** Kollisionsquader in lokalen Koordinaten */
  solid(w: number, d: number, h: number, o: Partial<Collider> = {}) {
    const [x, z] = this.toWorld(o.x ?? 0, o.z ?? 0);
    this.add({
      kind: 'box', w, d, y0: 0, y1: h, cap: h >= 0.18, round: 0.02, region: 0, dusty: 1, ...o, x, z, rot: this.frame.rot + (o.rot ?? 0),
    });
    this.block(o.x ?? 0, o.z ?? 0, w, d);
  }

  disc(r: number, h: number, o: Partial<Collider> = {}) {
    const [x, z] = this.toWorld(o.x ?? 0, o.z ?? 0);
    this.add({ kind: 'cyl', w: r * 2, d: r * 2, y0: 0, y1: h, cap: h >= 0.18, round: 0, region: 0, dusty: 1, ...o, x, z, rot: 0 });
    this.block(o.x ?? 0, o.z ?? 0, r * 1.8, r * 1.8);
  }

  /** Fläche für die automatische Bestückung sperren */
  block(x: number, z: number, w: number, d: number) {
    const step = Math.max(0.16, Math.min(w, d) / 2);
    const nx = Math.max(1, Math.ceil(w / step)), nz = Math.max(1, Math.ceil(d / step));
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < nz; j++) {
        const [a, b] = this.toWorld(x + ((i + 0.5) / nx - 0.5) * w, z + ((j + 0.5) / nz - 0.5) * d);
        this.busy.push({ x: a, z: b, r: Math.hypot(w / nx, d / nz) / 2 });
      }
  }

  isFree(x: number, z: number, r: number) {
    const [a, b] = this.toWorld(x, z);
    return this.busy.every((o) => Math.hypot(o.x - a, o.z - b) > o.r + r);
  }

  spot(o: Omit<PowerSpot, 'x' | 'z'> & { x?: number; z?: number }) {
    const [x, z] = this.toWorld(o.x ?? 0, o.z ?? 0);
    this.spots.push({ ...o, x, z, y: o.y + this.lift });
  }
}

export const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
