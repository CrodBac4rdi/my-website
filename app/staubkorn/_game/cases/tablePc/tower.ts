import * as THREE from 'three';
import type { Kit } from '../../build/kit';
import type { LabelAtlas } from '../../build/labelAtlas';
import { drawGlyph } from '../../build/labelAtlas';
import { circle, MeshBuilder, roundRect, type P2 } from '../../build/meshBuilder';
import { facing } from '../../build/parts/chassis';
import { digits } from '../../build/parts/connectors';
import { rgb, S } from '../../build/surfaces';
import { TAU } from '../../core/math';
import { ends, NUT } from './loop';
import { BRASS, BRASS_CUT, LAMP, SLOT, TOWER, VEIL, WALNUT } from './plan';

/** Gerändelter Ring: `n` Rillen rundherum */
function knurl(m: MeshBuilder, r: number, y0: number, y1: number, n: number, depth: number) {
  const rows = [0, 0.14, 0.86, 1], flat = [0, 1, 1, 0];
  m.use(BRASS_CUT).grid(n * 4, 3, (u, v) => {
    const j = Math.round(v * 3), a = u * TAU, h = r + depth * flat[j] * (0.35 + 0.65 * Math.cos(a * n));
    return [Math.cos(a) * h, y0 + (y1 - y0) * rows[j], Math.sin(a) * h];
  }, { wrapU: true });
}

/** Überwurfmutter mit Rändel: sitzt auf y = 0, das Rohr kommt oben heraus */
export function fitting(m: MeshBuilder, fine: boolean) {
  const seg = fine ? 40 : 22;
  m.use(BRASS).lathe([[1.02, -0.02], [1.02, 0.16], [0.94, 0.2], [0.92, 0.26]], seg, { crease: 40 });
  knurl(m, 0.96, 0.24, 0.76, fine ? 44 : 26, 0.034);
  m.use(BRASS_CUT).lathe([[0.95, 0.74], [0.93, NUT - 0.04], [0.88, NUT], [0.72, NUT], [0.69, NUT - 0.05]], seg, { crease: 34 });
}

/** Alle Verschraubungen des Kreislaufs, je Anschluss mit dem Schleier seines Bauteils */
export function fittings(fine: boolean): THREE.BufferGeometry {
  const m = new MeshBuilder(), veil = [[VEIL.tower, VEIL.cpu], [VEIL.cpu, VEIL.card], [VEIL.card, VEIL.rad], [VEIL.rad, VEIL.tower]];
  for (const e of ends()) {
    m.veil = veil[e.section][e.end];
    m.with(facing(e.at.toArray(), e.axis.toArray()), () => fitting(m, fine));
  }
  return m.build();
}

/** Sockel des Wasserturms: Darauf bleibt Staub liegen, den der Arm erreicht */
export function plinth(k: Kit) {
  const m = k.mesh, { half: H, base, r } = TOWER, seg = k.fine ? 72 : 40;
  m.use(S.anodBlack).extrude(roundRect(H * 2, H * 2, 0.75, 7), 0.3, { bevel: 0.06, crease: 24 });
  m.use(BRASS).extrude(roundRect(H * 2 - 0.1, H * 2 - 0.1, 0.7, 7), 0.1, { y: 0.28, bevel: 0.02, crease: 24 });
  m.use(S.anodBlack).extrude(roundRect(H * 2, H * 2, 0.75, 7), base - 0.36, { y: 0.36, bevel: 0.09, chamfer: S.aluCut, crease: 24 });
  for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) m.at(x * (H - 0.62), base - 0.01, z * (H - 0.62), () => {
    m.use(BRASS).cyl(0.3, 0.2, { seg: k.fine ? 26 : 16, bevel: 0.05 });
    m.use(S.icDark).extrude(Array.from({ length: 6 }, (_, i): P2 => [Math.cos((i / 6) * TAU) * 0.14, Math.sin((i / 6) * TAU) * 0.14]), 0.004, { y: 0.2, bevel: 0.001 });
  });
  // Fassung des Glases mit Rändel
  m.use(BRASS).lathe([[r + 0.28, base - 0.02], [r + 0.28, base + 0.24], [r + 0.22, base + 0.31], [r + 0.02, base + 0.31], [r, base + 0.26]], seg, { crease: 34 });
  knurl(m, r + 0.285, base + 0.05, base + 0.2, k.fine ? 110 : 60, 0.022);
}

/** Was über dem Sockel steht: Rücklauf in der Mitte, Zulauf im Glas und der Pumpenkopf mit Laterne. Glas und Wasser zeichnet render/water.ts. */
export function buildTower(labels: LabelAtlas, fine: boolean): THREE.BufferGeometry {
  const m = new MeshBuilder(), { base, r, head, block: B, top, inlet } = TOWER, seg = fine ? 72 : 40, H = top - head;
  m.veil = VEIL.tower;
  m.at(TOWER.x, 0, TOWER.z, () => {
    // Boden des Behälters und Steigrohr zur Pumpe
    m.at(0, base + 0.02, 0, () => m.use(S.anodBlack).extrude(circle(r - 0.02, seg), 0.05, { bevel: 0.01 }));
    m.use(BRASS).cyl(0.34, head - base + 0.2, { y: base - 0.02, seg: fine ? 24 : 14, bevel: 0.03 });
    // Zulauf: Flansch, der sich an das runde Glas schmiegt
    m.with(facing([r - 0.3, inlet, 0], [1, 0, 0]), () => m.use(BRASS).lathe([[1.16, 0], [1.16, 0.2], [1.08, 0.3], [0.9, 0.31]], seg, { crease: 34 }));

    // Pumpenkopf: Fassung, schwarzer Block mit Messingfuge
    m.use(BRASS).lathe([[r, head - 0.26], [r + 0.02, head - 0.3], [r + 0.22, head - 0.3], [r + 0.3, head - 0.22], [r + 0.3, head + 0.02]], seg, { crease: 34 });
    m.use(S.anodBlack).extrude(roundRect(B * 2, B * 2, 0.85, 8), 0.62, { y: head, bevel: 0.09, crease: 24, bottom: true });
    m.use(BRASS).extrude(roundRect(B * 2 - 0.1, B * 2 - 0.1, 0.8, 8), 0.1, { y: head + 0.6, bevel: 0.02, crease: 24 });
    m.use(S.anodBlack).extrude(roundRect(B * 2, B * 2, 0.85, 8), H - 0.68, { y: head + 0.68, bevel: 0.1, chamfer: S.aluCut, crease: 24 });
    for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) m.at(x * (B - 0.6), top - 0.01, z * (B - 0.6), () => {
      m.use(BRASS).cyl(0.28, 0.2, { seg: fine ? 26 : 16, bevel: 0.05 });
      m.use(S.icDark).extrude(Array.from({ length: 6 }, (_, i): P2 => [Math.cos((i / 6) * TAU) * 0.13, Math.sin((i / 6) * TAU) * 0.13]), 0.004, { y: 0.2, bevel: 0.001 });
    });
    // Anzeige zum Betrachter: dunkles Glas in einem Messingrahmen
    m.with(facing([0, head + 1.6, B], [0, 0, 1]), () => {
      m.use(BRASS).extrude(roundRect(4.3, 1.74, 0.24, 5), 0.07, { bevel: 0.025, holes: [roundRect(4.06, 1.5, 0.16, 5)], crease: 40 });
      const print = labels.add(330, 122, (g, w, h) => {
        g.fillStyle = 'rgba(150,196,196,0.95)';
        g.textAlign = 'right';
        g.textBaseline = 'middle';
        g.font = `800 ${h * 0.42}px "Helvetica Neue", Arial, sans-serif`;
        g.fillText('%', w * 0.9, h * 0.38);
        g.font = `700 ${h * 0.15}px "Helvetica Neue", Arial, sans-serif`;
        g.fillText('SAUBER', w * 0.94, h * 0.74);
      });
      m.use({ color: 0x07090a, rough: 0.12, metal: 0, bump: 0.05, pattern: 'scratched', dust: 1 }).box(4.1, 0.05, 1.54, { bevel: 0.01, top: print });
      m.at(-0.72, 0.052, 0, () => digits(m, SLOT.display, 2));
    });
    // Schriftzug unter der Anzeige
    const name = labels.add(420, 60, (g, w, h) => {
      g.fillStyle = g.strokeStyle = 'rgba(224,186,110,0.97)';
      drawGlyph(g, h * 0.62, h * 0.5, h * 0.3, 1);
      g.textAlign = 'left';
      g.textBaseline = 'middle';
      g.font = `800 ${h * 0.62}px "Helvetica Neue", Arial, sans-serif`;
      g.letterSpacing = `${h * 0.14}px`;
      g.fillText('GEZEITEN T4', h * 1.35, h * 0.54);
      g.letterSpacing = '0px';
    });
    m.at(0, head + 0.12, B, () => m.use(S.anodBlack).box(2.9, 0.41, 0.012, { bevel: 0.002, front: name }));

    // Nussbaumscheibe mit Laterne
    m.at(0, top, 0, () => {
      m.use(WALNUT).lathe([[2.5, -0.02], [2.56, 0.06], [2.56, 0.4], [2.44, 0.5], [1.5, 0.52]], seg, { crease: 34 });
      m.use(BRASS).lathe([[1.5, 0.5], [1.5, 0.64], [1.42, 0.68], [1.18, 0.68]], seg, { crease: 40 });
      m.use(rgb(LAMP.beacon, 2.2)).lathe([[1.16, 0.66], [1.2, 0.8], [1.14, 1.16], [0.94, 1.3], [0, 1.32]], seg, { crease: 50 });
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU;
        m.at(Math.cos(a) * 1.26, 0.66, Math.sin(a) * 1.26, () => m.use(BRASS).cyl(0.06, 0.64, { seg: 8 }));
      }
      m.use(BRASS).lathe([[1.35, 1.24], [1.35, 1.32], [1.2, 1.4], [0.4, 1.54], [0, 1.56]], seg, { crease: 34 });
    });
  });
  return m.build();
}
