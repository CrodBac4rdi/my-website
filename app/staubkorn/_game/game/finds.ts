import * as THREE from 'three';
import type { Treasure } from '../cases/caseTypes';
import { smoothstep, TAU } from '../core/math';
import type { Stage } from './stage';

export interface Find {
  readonly item: Treasure;
  state: 'verborgen' | 'gefunden' | 'weg';
  /** Der Hund hat darauf gezeigt */
  pointed: boolean;
  mesh: THREE.Mesh;
  t: number;
}

/** Verlorene Kleinteile: liegen unsichtbar unter dem Staub und springen heraus, sobald er weg ist. */
export class Finds {
  readonly group = new THREE.Group();
  readonly list: Find[];
  private readonly v = new THREE.Vector3();
  private readonly to = new THREE.Vector3();

  constructor(private readonly stage: Stage, material: THREE.Material) {
    this.list = stage.content.treasures.map((item) => {
      const mesh = new THREE.Mesh(item.geo, material);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.visible = false;
      this.group.add(mesh);
      return { item, mesh, state: 'verborgen', pointed: false, t: 0 };
    });
  }

  get found() {
    return this.list.filter((f) => f.state !== 'verborgen').length;
  }

  /** Aus dem Spielstand */
  skip(ids: readonly string[]) {
    for (const f of this.list) if (ids.includes(f.item.id)) f.state = 'weg';
  }

  /** Restlicher Staub über der Stelle, gemittelt */
  private cover(x: number, z: number) {
    let m = 0;
    for (let i = 0; i < 7; i++) m += this.stage.dust.massAt(x + (i ? Math.cos(i * 1.05) * 0.2 : 0), z + (i ? Math.sin(i * 1.05) * 0.2 : 0));
    return m / 7;
  }

  /** `home`: Roboter (Welt), dorthin fliegen die Fundstücke */
  update(dt: number, time: number, home: THREE.Vector3, found: (f: Find) => void) {
    const { levels, field } = this.stage.content;
    for (const f of this.list) {
      const { x, z, yaw } = f.item;
      if (f.state === 'verborgen') {
        if (this.cover(x, z) > 0.13) continue;
        f.state = 'gefunden';
        f.t = 0;
        f.mesh.visible = true;
        for (let i = 0; i < 9; i++) {
          const a = (i / 9) * TAU;
          this.stage.tufts.fling(x, field.at(x, z) + 0.1, z, Math.cos(a), Math.sin(a), time, 0.35);
        }
        found(f);
      }
      if (f.state !== 'gefunden') continue;
      f.t += dt;
      const { t } = f;
      const from = levels.toWorld(this.v.set(x, field.at(x, z), z));
      // Hüpft heraus, dreht sich zur Schau, fliegt dann in den Roboter
      const rise = smoothstep(0, 0.45, t), go = smoothstep(1.5, 2.05, t);
      this.to.copy(home).y += 0.75;
      f.mesh.position.set(from.x, from.y + 1.25 * rise + 0.08 * Math.sin(t * 5), from.z).lerp(this.to, go);
      f.mesh.rotation.set(0.5 * rise, yaw + t * 3.4, 0.25 * rise);
      f.mesh.scale.setScalar(smoothstep(0, 0.2, t) * (1 + 0.25 * rise) * (1 - 0.85 * go));
      if (t > 2.05) {
        f.state = 'weg';
        f.mesh.visible = false;
      }
    }
  }

  /** Nächstes verborgenes Stück, an das man herankommt */
  nearest(x: number, z: number, ok: (x: number, z: number) => boolean): Find | null {
    let best: Find | null = null, gap = Infinity;
    for (const f of this.list) {
      if (f.state !== 'verborgen' || !ok(f.item.x, f.item.z)) continue;
      const d = Math.hypot(f.item.x - x, f.item.z - z);
      if (d < gap) {
        gap = d;
        best = f;
      }
    }
    return best;
  }

  dispose() {
    for (const f of this.list) f.item.geo.dispose();
  }
}
