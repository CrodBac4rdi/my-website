import type * as THREE from 'three';
import { TAU } from '../../core/math';
import { v3 } from '../kit';
import { drawGlyph, type LabelAtlas } from '../labelAtlas';
import { circle, MeshBuilder, roundRect, type Surface, uvOf } from '../meshBuilder';
import { S } from '../surfaces';

export type TreasureKind = 'schraube' | 'jumper' | 'scheibe' | 'bolzen' | 'karte' | 'taste' | 'muenze' | 'feder' | 'klammer' | 'schluessel' | 'zettel';

const brass: Surface = { ...S.gold, color: 0xd6a954, rough: 0.32 };

/** Verlorene Kleinteile, liegen flach unter dem Staub. y = 0 ist die Unterlage. */
export function treasure(kind: TreasureKind, labels: LabelAtlas): THREE.BufferGeometry {
  const m = new MeshBuilder();
  const cross = (y: number, r: number) => m.at(0, y, 0, () => m.use(S.icDark).box(r * 1.3, 0.004, r * 0.26, { bevel: 0.001 }).box(r * 0.26, 0.004, r * 1.3, { bevel: 0.001 }));
  switch (kind) {
    case 'schraube':
      // liegt auf der Seite
      m.at(0, 0.2, 0, () => {
        m.use(brass).lathe([[0, -0.02], [0.27, 0], [0.3, 0.04], [0.29, 0.14], [0.2, 0.2], [0.075, 0.21]], 26, { crease: 40 });
        cross(-0.026, 0.2);
        for (let i = 0; i < 9; i++) m.use(brass).lathe([[0.11, 0.21 + i * 0.075], [0.15, 0.247 + i * 0.075], [0.11, 0.285 + i * 0.075]], 18, { crease: 20 });
        m.use(brass).cyl(0.11, 0.12, { y: 0.86, seg: 16, bevel: 0.05 });
      }, 0.4, 0, Math.PI / 2 - 0.16);
      break;
    case 'jumper':
      m.use(S.plasticBlue).extrude(roundRect(0.5, 0.25, 0.04, 3), 0.42, { bevel: 0.03, bottom: true });
      m.at(0, 0.42, 0, () => m.use(S.plasticBlue).box(0.24, 0.12, 0.2, { bevel: 0.03 }));
      break;
    case 'scheibe':
      m.use(S.steel).extrude(circle(0.42, 40), 0.07, { bevel: 0.02, holes: [circle(0.2, 28)], bottom: true });
      break;
    case 'bolzen':
      m.at(-0.4, 0.27, 0, () => {
        m.use(brass).extrude(circle(0.3, 6), 0.62, { bevel: 0.03, bottom: true, crease: 10 });
        for (let i = 0; i < 5; i++) m.use(brass).lathe([[0.1, 0.62 + i * 0.075], [0.15, 0.657 + i * 0.075], [0.1, 0.695 + i * 0.075]], 18, { crease: 20 });
      }, 0, 0, -Math.PI / 2);
      break;
    case 'karte': {
      const top = labels.add(300, 220, (g, w, h) => {
        g.fillStyle = 'rgba(190,40,48,0.96)';
        g.fillRect(0, 0, w, h);
        g.fillStyle = g.strokeStyle = 'rgba(250,248,240,0.98)';
        drawGlyph(g, w * 0.2, h * 0.32, h * 0.13, 3);
        g.textAlign = 'right';
        g.font = `800 ${h * 0.34}px "Helvetica Neue", Arial, sans-serif`;
        g.fillText('512', w * 0.94, h * 0.44);
        g.font = `600 ${h * 0.13}px "Helvetica Neue", Arial, sans-serif`;
        g.fillText('MB · KIESEL', w * 0.94, h * 0.8);
      });
      m.use({ ...S.plasticBlack, color: 0x202226 }).extrude([[-0.75, -0.55], [0.75, -0.55], [0.75, 0.55], [-0.45, 0.55], [-0.75, 0.25]], 0.1, { bevel: 0.02, bottom: true, top: { rect: top, w: 1.5, d: 1.1 } });
      break;
    }
    case 'taste': {
      const top = labels.add(200, 200, (g, w) => {
        g.fillStyle = 'rgba(34,36,40,0.95)';
        g.textAlign = 'left';
        g.font = `700 ${w * 0.3}px "Helvetica Neue", Arial, sans-serif`;
        g.fillText('Esc', w * 0.14, w * 0.42);
      });
      m.at(0, 0, 0, () => m.use({ ...S.plasticWhite, color: 0xf0c63a }).box(1.7, 0.75, 1.7, { bevel: 0.09, taper: 0.24 }));
      m.at(0, 0.752, 0, () => m.use({ ...S.plasticWhite, color: 0xf0c63a }).box(1.05, 0.004, 1.05, { bevel: 0.001, top }));
      break;
    }
    case 'muenze':
      m.use({ ...brass, rough: 0.26 }).lathe([[0, 0], [1.0, 0], [1.06, 0.03], [1.06, 0.15], [1.0, 0.18], [0.94, 0.18], [0.92, 0.15], [0, 0.15]], 56, { crease: 30 });
      for (let i = 0; i < 44; i++) m.at(Math.cos((i / 44) * TAU) * 1.06, 0.03, Math.sin((i / 44) * TAU) * 1.06, () => m.use(brass).box(0.02, 0.12, 0.05, { bevel: 0.008 }), -(i / 44) * TAU);
      m.at(-0.12, 0.15, 0, () => m.use(brass).box(0.16, 0.03, 1.1, { bevel: 0.012 }));
      m.at(0.18, 0.15, -0.38, () => m.use(brass).box(0.5, 0.03, 0.14, { bevel: 0.012 }), 0.6);
      break;
    case 'klammer': {
      // drei Bögen, wie aus einem Stück Draht gebogen
      const arc = (cx: number, cz: number, r: number, from: number, to: number) => Array.from({ length: 11 }, (_, i) => {
        const a = from + ((to - from) * i) / 10;
        return v3(cx + Math.cos(a) * r, 0.062, cz + Math.sin(a) * r);
      });
      m.use({ ...S.steel, rough: 0.24 }).tube([
        v3(-0.2, 0.062, -0.55), v3(-0.2, 0.062, 0.2), ...arc(0.06, 0.85, 0.26, Math.PI, 0), v3(0.32, 0.075, 0), ...arc(-0.02, -1.05, 0.34, 0, -Math.PI),
        v3(-0.36, 0.062, 0), ...arc(0.04, 1.1, 0.4, Math.PI, 0), v3(0.44, 0.07, 0.4), v3(0.44, 0.1, -0.3),
      ], 0.056, 10);
      break;
    }
    case 'schluessel':
      // runder Rohrschlüssel, wie er einmal in jedem Gehäuse steckte
      m.use({ ...S.plasticBlack, color: 0x2a2c30 }).extrude(roundRect(1.5, 1.24, 0.5, 8, -0.72, 0), 0.26, { y: 0.04, bevel: 0.07, bottom: true, holes: [circle(0.2, 20, -1.12, 0)] });
      m.at(0, 0.3, 0, () => {
        m.use(S.zinc).lathe([[0.3, -0.12], [0.3, 0.12], [0.24, 0.16], [0.24, 0.86], [0.225, 0.88], [0.17, 0.88], [0.165, 0.5]], 28, { crease: 40 });
        m.at(0.24, 0.62, 0, () => m.use(S.zinc).box(0.12, 0.2, 0.1, { bevel: 0.02 }));
      }, 0, 0, -Math.PI / 2);
      break;
    case 'zettel': {
      const note = labels.add(260, 230, (g, w, h) => {
        g.fillStyle = 'rgba(246,220,92,1)';
        g.fillRect(0, 0, w, h);
        g.fillStyle = g.strokeStyle = 'rgba(30,44,120,0.94)';
        g.textAlign = 'left';
        g.font = `600 ${h * 0.2}px "Bradley Hand", "Segoe Print", "Marker Felt", "Comic Sans MS", cursive`;
        g.rotate(-0.05);
        g.fillText('Passwort:', w * 0.05, h * 0.4, w * 0.84);
        g.font = `700 ${h * 0.34}px "Bradley Hand", "Segoe Print", "Marker Felt", "Comic Sans MS", cursive`;
        g.fillText('1234', w * 0.2, h * 0.8);
        g.fillRect(w * 0.18, h * 0.87, w * 0.56, h * 0.022);
      });
      // eine Kante rollt sich auf
      const { W, H } = { W: 1.9, H: 1.68 };
      m.use({ color: 0xf6dc5c, rough: 0.8, metal: 0, bump: 0.15, pattern: 'grain' }).grid(8, 10, (u, v) => {
        const t = Math.max(0, v - 0.45) / 0.55;
        return [(u - 0.5) * W, 0.02 + t * t * 0.34 + 0.012 * Math.sin(u * 5), (v - 0.5) * H - t * t * 0.1];
      }, { uv: uvOf(note) });
      break;
    }
    default: {
      const p = Array.from({ length: 90 }, (_, i) => {
        const t = i / 89, a = t * TAU * 7;
        return v3((t - 0.5) * 1.5, 0.2 + Math.sin(a) * 0.17, Math.cos(a) * 0.17);
      });
      m.use(S.steel).tube(p, 0.03, 6);
    }
  }
  return m.build();
}
