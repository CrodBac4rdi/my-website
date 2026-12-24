import type { Rect } from '../world/heightfield';
import type { Kit } from './kit';
import * as smd from './parts/smd';

export type RowKind = 'c' | 'r' | 'q';
export type RowSize = '0402' | '0603' | '0805';
/** x, z, Drehung, Anzahl, Art, Baugröße */
export type Row = readonly [number, number, number, number, RowKind, RowSize];

/** Kleinteile: reihenweise gleiche Bauteile, wie sie ein Bestückungsautomat setzt */
export class Populator {
  private c = 101;
  private r = 201;

  constructor(private readonly k: Kit) {}

  row(x: number, z: number, rot: number, n: number, kind: RowKind, size: RowSize) {
    const { k } = this, { rng, art } = k;
    const w = { '0402': 0.095, '0603': 0.15, '0805': 0.2 }[size];
    const L = { '0402': 0.14, '0603': 0.21, '0805': 0.26 }[size];
    k.place(x, z, rot, () => {
      for (let i = 0; i < n; i++) {
        k.place(0, (i - (n - 1) / 2) * w, 0, () => {
          if (kind === 'q') smd.sot23(k);
          else if (kind === 'c') smd.ceramic(k, size);
          else smd.resistor(k, size);
          if (rng.chance(0.62)) {
            const s = rng.chance(0.5) ? 1 : -1;
            const a = L / 2 + 0.02, b = rng.range(0.07, 0.17);
            art.trace([[s * a * 0.8, 0], [s * (a + b * 0.5), 0], [s * (a + b), rng.pick([-0.05, 0, 0.05])]], 0.02);
            art.via(s * (a + b), rng.pick([-0.05, 0, 0.05]), { r: 0.024 });
          }
        });
      }
      const name = kind === 'r' ? `R${this.r++}` : kind === 'q' ? `Q${this.r++}` : `C${this.c++}`;
      art.text(n > 1 ? `${name}-${n}` : name, 0, -(n * w) / 2 - 0.07, 0.066);
    });
  }

  rows(list: readonly Row[]) {
    for (const r of list) this.row(...r);
  }

  /** Rest verteilt, aber ausgerichtet; dazu Testpunkte */
  scatter(rect: Rect, want: number, points: number) {
    const { k } = this, { rng, art } = k;
    let placed = 0;
    for (let i = 0; i < want * 26 && placed < want; i++) {
      const x = Math.round(rng.range(rect.x0, rect.x1) / 0.05) * 0.05, z = Math.round(rng.range(rect.z0, rect.z1) / 0.05) * 0.05;
      const n = rng.int(1, 4), size = rng.pick(['0402', '0402', '0603'] as const);
      if (!k.isFree(x, z, 0.16 + n * 0.055)) continue;
      this.row(x, z, rng.chance(0.5) ? 0 : Math.PI / 2, n, rng.pick(['c', 'c', 'r'] as const), size);
      placed++;
    }
    for (let i = 0; i < points; i++) {
      const x = rng.range(rect.x0, rect.x1), z = rng.range(rect.z0, rect.z1);
      if (!k.isFree(x, z, 0.1)) continue;
      art.padRound(x, z, 0.045);
      art.text(`TP${i + 1}`, x, z + 0.1, 0.055);
    }
  }
}
