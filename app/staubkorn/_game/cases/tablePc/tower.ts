import * as THREE from 'three';
import type { LabelAtlas } from '../../build/labelAtlas';
import { drawGlyph } from '../../build/labelAtlas';
import { circle, MeshBuilder, roundRect, type P2 } from '../../build/meshBuilder';
import { facing } from '../../build/parts/chassis';
import { digits } from '../../build/parts/connectors';
import { rgb, S } from '../../build/surfaces';
import { TAU } from '../../core/math';
import { ends, NUT } from './loop';
import { BRASS, BRASS_CUT, LAMP, SLOT, TOWER, VEIL, WALNUT } from './plan';

/** Überwurfmutter mit Rändel: sitzt auf y = 0, das Rohr kommt oben heraus */
export function fitting(m: MeshBuilder, fine: boolean) {
  const seg = fine ? 40 : 22;
  m.use(BRASS).lathe([[1.02, -0.02], [1.02, 0.16], [0.94, 0.2], [0.94, 0.24]], seg, { crease: 40 });
  m.use(BRASS).lathe([[0.94, 0.24], [0.98, 0.28], [0.98, 0.72], [0.92, 0.8]], seg, { crease: 34 });
  // Rändel
  const n = fine ? 30 : 18;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    m.at(Math.cos(a) * 0.98, 0.3, Math.sin(a) * 0.98, () => m.use(BRASS_CUT).box(0.035, 0.4, 0.1, { bevel: 0.012 }), -a);
  }
  m.use(BRASS_CUT).lathe([[0.92, 0.8], [0.9, NUT - 0.03], [0.86, NUT], [0.72, NUT], [0.69, NUT - 0.05]], seg, { crease: 34 });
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

/** Pumpe mit Ausgleichsbehälter, oben eine Kappe wie bei einem Leuchtturm. Glas und Wasser zeichnet render/water.ts. */
export function buildTower(labels: LabelAtlas, fine: boolean): THREE.BufferGeometry {
  const m = new MeshBuilder(), { half: H, base, r, top } = TOWER, seg = fine ? 72 : 40;
  m.veil = VEIL.tower;
  m.at(TOWER.x, 0, TOWER.z, () => {
    // Sockel: schwarzer Block mit Nussbaumband und Messingfuge
    m.use(S.anodBlack).extrude(roundRect(H * 2, H * 2, 0.75, 7), 1.15, { bevel: 0.08, crease: 24 });
    m.use(BRASS).extrude(roundRect(H * 2 - 0.12, H * 2 - 0.12, 0.7, 7), 0.12, { y: 1.13, bevel: 0.02, crease: 24 });
    m.use(S.anodBlack).extrude(roundRect(H * 2, H * 2, 0.75, 7), base - 1.23, { y: 1.23, bevel: 0.1, chamfer: S.aluCut, crease: 24 });
    for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) m.at(x * (H - 0.72), base - 0.01, z * (H - 0.72), () => {
      m.use(BRASS).cyl(0.34, 0.24, { seg: fine ? 26 : 16, bevel: 0.05 });
      m.use(S.icDark).extrude(Array.from({ length: 6 }, (_, i): P2 => [Math.cos((i / 6) * TAU) * 0.16, Math.sin((i / 6) * TAU) * 0.16]), 0.004, { y: 0.24, bevel: 0.001 });
    });
    // Anzeige zum Betrachter: dunkles Glas in einem Messingrahmen
    m.with(facing([0, 3.05, H], [0, 0, 1]), () => {
      m.use(BRASS).extrude(roundRect(4.7, 2.7, 0.3, 5), 0.07, { bevel: 0.025, holes: [roundRect(4.4, 2.4, 0.2, 5)], crease: 40 });
      const print = labels.add(330, 180, (g, w, h) => {
        g.fillStyle = 'rgba(150,196,196,0.95)';
        g.textAlign = 'right';
        g.textBaseline = 'middle';
        g.font = `800 ${h * 0.34}px "Helvetica Neue", Arial, sans-serif`;
        g.fillText('%', w * 0.93, h * 0.36);
        g.font = `700 ${h * 0.115}px "Helvetica Neue", Arial, sans-serif`;
        g.fillText('SAUBER', w * 0.945, h * 0.72);
      });
      m.use({ color: 0x07090a, rough: 0.12, metal: 0, bump: 0.05, pattern: 'scratched', dust: 1 }).box(4.42, 0.05, 2.42, { bevel: 0.01, top: print });
      m.at(-0.72, 0.052, 0, () => digits(m, SLOT.display, 3.1));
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
    m.at(0, 0.32, H, () => m.use(S.anodBlack).box(4.4, 0.62, 0.012, { bevel: 0.002, front: name }));

    // Halterung des Glaszylinders unten und oben
    m.use(BRASS).lathe([[r + 0.34, base - 0.02], [r + 0.34, base + 0.42], [r + 0.26, base + 0.5], [r + 0.02, base + 0.5], [r + 0.0, base + 0.44]], seg, { crease: 34 });
    for (let i = 0; i < (fine ? 48 : 28); i++) {
      const a = (i / (fine ? 48 : 28)) * TAU;
      m.at(Math.cos(a) * (r + 0.34), base + 0.08, Math.sin(a) * (r + 0.34), () => m.use(BRASS_CUT).box(0.03, 0.26, 0.09, { bevel: 0.01 }), -a);
    }
    // Kappe: Messingring, Nussbaum, Laterne
    m.at(0, top, 0, () => {
      m.use(BRASS).lathe([[r, -0.46], [r + 0.02, -0.5], [r + 0.26, -0.5], [r + 0.34, -0.42], [r + 0.34, 0.14], [r + 0.26, 0.22], [r + 0.1, 0.24]], seg, { crease: 34 });
      m.use(WALNUT).lathe([[r + 0.1, 0.22], [r + 0.14, 0.3], [r + 0.14, 0.62], [r + 0.02, 0.72], [1.5, 0.74]], seg, { crease: 34 });
      m.use(BRASS).lathe([[1.5, 0.72], [1.5, 0.86], [1.42, 0.9], [1.18, 0.9]], seg, { crease: 40 });
      m.use(rgb(LAMP.beacon, 2.2)).lathe([[1.16, 0.88], [1.2, 1.0], [1.14, 1.24], [0.94, 1.36], [0, 1.38]], seg, { crease: 50 });
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU;
        m.at(Math.cos(a) * 1.24, 0.88, Math.sin(a) * 1.24, () => m.use(BRASS).cyl(0.06, 0.5, { seg: 8 }));
      }
      m.use(BRASS).lathe([[1.33, 1.3], [1.33, 1.38], [1.2, 1.46], [0.4, 1.6], [0, 1.62]], seg, { crease: 34 });
    });
    // Rücklaufrohr in der Mitte, umspült
    m.use(BRASS).cyl(0.34, top - base + 0.2, { y: base - 0.02, seg: fine ? 24 : 14, bevel: 0.03 });
    m.at(0, base + 0.02, 0, () => m.use(S.anodBlack).extrude(circle(r - 0.02, seg), 0.05, { bevel: 0.01 }));
  });
  return m.build();
}
