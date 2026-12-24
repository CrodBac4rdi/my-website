import * as THREE from 'three';
import type { Anchor } from '../cases/caseTypes';
import { MeshBuilder } from '../build/meshBuilder';
import { clamp01, smoothstep } from '../core/math';
import { ROPE } from '../robot/model';
import { armReach } from '../robot/robot';
import type { Level, Levels } from '../world/levels';
import type { Dot, Nav } from '../world/nav';

const curve = (points: readonly (readonly [number, number, number])[]) => new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), false, 'centripetal');
/** So nah muss man an der Station stehen */
const NEAR = 1.15;

/** Ein Seil in einer Richtung */
export interface Hop {
  anchor: Anchor;
  up: boolean;
}

/** Fahrt am Seil: liefert Welt- und Kartenort. Auf halber Strecke wechselt die Etage. */
export class Ride {
  readonly world = new THREE.Vector3();
  t = 0;
  readonly yaw: number;
  private readonly path: THREE.CatmullRomCurve3;
  private readonly time: number;

  constructor(readonly anchor: Anchor, readonly up: boolean, private readonly levels: Levels, speed: number) {
    this.path = curve(anchor.ride);
    this.time = this.path.getLength() / speed + 0.35;
    const [p, q] = [anchor.ride[0], anchor.ride[anchor.ride.length - 1]];
    this.yaw = Math.atan2(-(q[0] - p[0]), -(q[2] - p[2]));
    this.path.getPointAt(up ? 0 : 1, this.world);
  }

  /** Etage, zu der die Kartenkoordinaten gerade gehören */
  get level(): Level {
    return this.levels.at(this.t < 0.5 === this.up ? this.anchor.a.z : this.anchor.b.z);
  }

  /** true, sobald das Ziel erreicht ist */
  step(dt: number) {
    this.t = Math.min(1, this.t + dt / this.time);
    const k = smoothstep(0, 1, this.t);
    this.path.getPointAt(clamp01(this.up ? k : 1 - k), this.world);
    return this.t >= 1;
  }
}

/** Seilstationen: Der Greifhaken spannt das Seil, danach können es alle benutzen. */
export class Ropes {
  readonly group = new THREE.Group();
  readonly open = new Set<string>();
  private readonly lines = new Map<string, { mesh: THREE.Mesh; count: number; grow: number }>();

  constructor(readonly anchors: readonly Anchor[], private readonly levels: Levels, private readonly nav: Nav, material: THREE.Material) {
    for (const a of anchors) {
      const m = new MeshBuilder(), c = curve(a.rope);
      m.use(ROPE).tube(c.getSpacedPoints(40), 0.028, 7, { caps: false });
      const mesh = new THREE.Mesh(m.build(), material);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.visible = false;
      this.group.add(mesh);
      this.lines.set(a.id, { mesh, count: mesh.geometry.index!.count, grow: 0 });
    }
  }

  /** Station in Reichweite; `up`: von hier geht es hinauf */
  near(x: number, z: number): Hop | null {
    for (const anchor of this.anchors) {
      if (Math.hypot(anchor.a.x - x, anchor.a.z - z) < NEAR) return { anchor, up: true };
      if (Math.hypot(anchor.b.x - x, anchor.b.z - z) < NEAR) return { anchor, up: false };
    }
    return null;
  }

  /** Erstes Seil auf dem Weg von einem Gebiet ins andere. `all`: auch noch nicht gespannte */
  toward(from: number, to: number, all = false): Hop | null {
    const open: { area: number; first: Hop | null }[] = [{ area: from, first: null }], seen = new Set([from]);
    for (const { area, first } of open) {
      if (area === to) return first;
      for (const anchor of this.anchors) {
        if (!all && !this.open.has(anchor.id)) continue;
        const a = this.nav.areaAt(anchor.a.x, anchor.a.z), b = this.nav.areaAt(anchor.b.x, anchor.b.z);
        for (const [f, t, up] of [[a, b, true], [b, a, false]] as const) {
          if (f !== area || seen.has(t)) continue;
          seen.add(t);
          open.push({ area: t, first: first ?? { anchor, up } });
        }
      }
    }
    return null;
  }

  /** Erstes Seil auf dem Weg des Spielers zu einer Stelle. null, wenn er von hier aus hinkommt, und sei es nur mit dem Arm */
  leg(from: Dot, to: Dot) {
    const { nav } = this, here = nav.areaAt(from.x, from.z);
    return nav.borders(to.x, to.z, here, (rise) => armReach(rise) - 0.25) ? null : this.toward(here, nav.areaAt(to.x, to.z), true);
  }

  /** Punkt am Seil auf Höhe `y` (Welt), für den Karabiner */
  hold(anchor: Anchor, y: number, out: THREE.Vector3) {
    const { rope } = anchor;
    let i = 0;
    while (i < rope.length - 2 && rope[i + 1][1] < y) i++;
    const [p, q] = [rope[i], rope[i + 1]], t = clamp01((y - p[1]) / Math.max(1e-3, q[1] - p[1]));
    return out.set(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t);
  }

  mount(id: string, now = false) {
    const l = this.lines.get(id);
    if (!l) return;
    this.open.add(id);
    l.mesh.visible = true;
    if (now) l.grow = 1;
  }

  /** 0..1: wie weit das Seil schon oben ist */
  ready(id: string) {
    return this.lines.get(id)?.grow ?? 0;
  }

  ride(anchor: Anchor, up: boolean, speed: number) {
    return new Ride(anchor, up, this.levels, speed);
  }

  update(dt: number) {
    for (const l of this.lines.values()) {
      if (!l.mesh.visible || (l.grow >= 1 && l.mesh.geometry.drawRange.count === l.count)) continue;
      l.grow = Math.min(1, l.grow + dt / 0.42);
      // Dreiecke entlang des Seils, in ganzen Dreierpacks
      l.mesh.geometry.setDrawRange(0, l.grow >= 1 ? l.count : Math.floor((l.count * l.grow) / 3) * 3);
    }
  }

  dispose() {
    for (const l of this.lines.values()) l.mesh.geometry.dispose();
  }
}
