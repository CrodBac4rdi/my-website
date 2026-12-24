import type { Shared } from '../render/shared';
import type { Rect } from './heightfield';

/**
 * Eine Etage des Cases. Karte = aufgeklappt: Alle Etagen liegen in z hintereinander auf
 * derselben Höhen- und Staubkarte. Welt = Karte + (0, y, z).
 */
export interface Level {
  id: string;
  rect: Rect;
  y: number;
  z: number;
  /** Raum für die Kamera (Welt) */
  room: { x0: number; x1: number; z0: number; z1: number; y1: number };
}

export class Levels {
  /** `list` von unten nach oben, in der Karte mit steigendem z */
  constructor(readonly list: readonly Level[]) {}

  at(z: number): Level {
    for (let i = this.list.length - 1; i > 0; i--) if (z > this.list[i].rect.z0 - 0.5) return this.list[i];
    return this.list[0];
  }

  toWorld<T extends { x: number; y: number; z: number }>(v: T): T {
    const l = this.at(v.z);
    v.y += l.y;
    v.z += l.z;
    return v;
  }

  apply(shared: Shared) {
    const up = this.list.slice(1).reverse();
    shared.uLevel.value.forEach((v, i) => {
      const l = up[i];
      if (l) v.set(l.rect.z0 - 0.5, l.y, l.z, l.y - 0.62);
      else v.set(1e6, 0, 0, 1e6);
    });
  }
}
