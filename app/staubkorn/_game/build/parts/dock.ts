import { TAU } from '../../core/math';
import type { CaseContent } from '../../cases/caseTypes';
import type { Kit } from '../kit';
import { drawGlyph } from '../labelAtlas';
import { roundRect } from '../meshBuilder';
import { glow, S } from '../surfaces';

export const PAINT = { color: 0xf2b010, rough: 0.42, metal: 0, bump: 0.12, pattern: 'powder', coat: 1, dust: 0.35 } as const;
export const GRAPHITE = { color: 0x26282c, rough: 0.5, metal: 0.1, bump: 0.35, pattern: 'grain', dust: 0.35 } as const;

/**
 * Staubdepot: Hier parkt der Roboter und leert seinen Tank ins Glas.
 * Lokal zeigt die Einfahrt nach −z. `slot`: Status-LED.
 */
export function dockStation(k: Kit, slot: number): CaseContent['dock'] {
  const m = k.mesh;
  const clean = (s: typeof S.steel | typeof S.gold) => ({ ...s, dust: 0.3 });
  // Bodenplatte mit Anfahrlippe und Ladekontakten
  m.use(GRAPHITE).extrude(roundRect(1.24, 1.15, 0.2, 6, 0, 0.02), 0.045, { bevel: 0.02 });
  for (const s of [-1, 1]) {
    m.at(s * 0.44, 0, -0.05, () => m.use(S.rubber).box(0.16, 0.012, 0.72, { y: 0.043, bevel: 0.005 }));
    m.at(s * 0.1, 0, 0.2, () => m.use(clean(S.gold)).box(0.07, 0.016, 0.22, { y: 0.043, bevel: 0.006 }));
  }
  // Turm
  const front = k.labels.add(260, 120, (g, w, h) => {
    g.fillStyle = g.strokeStyle = 'rgba(238,236,228,0.95)';
    drawGlyph(g, h * 0.42, h * 0.5, h * 0.24, 4);
    g.font = `800 ${h * 0.27}px "Helvetica Neue", Arial, sans-serif`;
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillText('STAUB-', h * 0.82, h * 0.36);
    g.fillText('DEPOT', h * 0.82, h * 0.66);
  });
  m.at(0, 0, 0.74, () => {
    m.use(GRAPHITE).extrude(roundRect(1.18, 0.52, 0.16, 6), 0.16, { bevel: 0.02 });
    m.use(PAINT).extrude(roundRect(1.22, 0.56, 0.18, 6), 0.46, { y: 0.15, bevel: 0.05 });
    m.at(0, 0, -0.272, () => m.use(GRAPHITE).box(0.86, 0.34, 0.03, { y: 0.2, bevel: 0.012 }));
    m.at(0.31, 0, -0.288, () => m.use(GRAPHITE).box(0.02, 0.02, 0.01, { y: 0.3, bevel: 0.002 }));
    m.at(0.35, 0.44, -0.29, () => m.use(glow(0x9ef0c0, slot, 2)).cyl(0.026, 0.012, { seg: 14, bevel: 0.004 }), 0, -Math.PI / 2);
    // Absaugstutzen mit Gummiring
    m.at(0, 0.37, -0.28, () => {
      m.use(S.rubber).lathe([[0.085, 0], [0.15, 0], [0.16, 0.03], [0.15, 0.07], [0.12, 0.085], [0.1, 0.07], [0.085, 0.02]], 24, { crease: 60 });
      m.use(S.icDark).cyl(0.09, 0.012, { seg: 24 });
    }, 0, -Math.PI / 2);
    m.at(0, 0.25, 0.283, () => m.use(GRAPHITE).box(0.8, 0.28, 0.01, { bevel: 0.004, back: front, front }));
    // Fassung fürs Glas
    m.use(GRAPHITE).cyl(0.42, 0.1, { y: 0.6, seg: k.fine ? 40 : 24, bevel: 0.025 });
    m.use(PAINT).lathe([[0.4, 0.69], [0.425, 0.695], [0.43, 0.72], [0.425, 0.745], [0.4, 0.75]], k.fine ? 40 : 24, { crease: 60 });
    // Deckel
    m.use(GRAPHITE).lathe([[0.3, 1.8], [0.395, 1.8], [0.405, 1.82], [0.405, 1.9], [0.385, 1.93], [0.2, 1.95], [0, 1.95]], k.fine ? 40 : 24, { crease: 50 });
    m.use(PAINT).cyl(0.11, 0.05, { y: 1.945, seg: 24, bevel: 0.015 });
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * TAU;
      m.at(Math.cos(a) * 0.405, 1.835, Math.sin(a) * 0.405, () => m.use(GRAPHITE).box(0.02, 0.055, 0.03, { bevel: 0.006 }), -a);
    }
    // Steigrohr
    m.use(clean(S.steel)).cyl(0.045, 1.08, { y: 0.72, seg: 14, bevel: 0.006 });
  });
  k.solid(1.2, 0.56, 1.95, { z: 0.74, cap: false, dusty: 0 });
  k.solid(1.24, 1.1, 0.045, { cap: false, dusty: 0 });
  const [x, z] = k.toWorld(0, 0);
  const [jx, jz] = k.toWorld(0, 0.74);
  return { x, z, yaw: 0, jar: { x: jx, y: 0.7, z: jz, r: 0.375, h: 1.11 } };
}
