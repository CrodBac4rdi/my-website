import * as THREE from 'three';
import type { LabelAtlas } from '../labelAtlas';
import { type MeshBuilder, roundRect, type Surface, uvOf } from '../meshBuilder';
import { glow } from '../surfaces';
import { VOID } from './rear';

const CASE: Surface = { color: 0xcfc09a, rough: 0.52, metal: 0, bump: 0.4, pattern: 'grain', dust: 0.7 };
const DARKER: Surface = { ...CASE, color: 0xb9a981 };

/** Fläche, die nach +z zeigt: x bleibt, lokales z läuft nach unten */
const FRONT = (x: number, y: number, z: number) => new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(x, y, z);

/** Bildfläche in cm und wie stark sie sich wölbt */
const W = 26.4, H = 19.8, R = 62;
const bulge = (x: number, y: number) => 0.9 - (x * x + y * y) / (2 * R);

/** Eine Zeile auf dem Schirm; leuchtet mit ihrem eigenen Steckplatz in `uPower` */
export interface ScreenLine {
  text: string;
  slot: number;
}

/** Röhrenmonitor, 15 Zoll. Ursprung = Tischfläche in der Mitte unter dem Fuß, Bild zeigt nach +z. */
export function crtMonitor(m: MeshBuilder, labels: LabelAtlas, fine: boolean, lines: readonly ScreenLine[], lamp: number) {
  const cy = 19.5, zf = 14;
  // Fuß: Teller und Kugelgelenk
  m.use(DARKER).extrude(roundRect(25, 22, 7, 10), 1.5, { bevel: 0.4 });
  m.at(0, 1.4, 0, () => m.use(CASE).lathe([[9.4, 0], [8.2, 1.2], [6.4, 2.3], [5.8, 3.4]], fine ? 48 : 28, { crease: 40 }));
  m.at(0, cy, 0, () => {
    m.with(FRONT(0, 0, zf), () => {
      // Rahmen, nach innen abgeschrägt
      m.use(CASE).extrude(roundRect(35.6, 31.4, 1.5, 8, 0, 0.7), 3.4, { y: -3.4, bevel: 0.35, crease: 30, bottom: true, holes: [roundRect(W + 0.7, H + 0.7, 1.5, 8, 0, -0.9)] });
      m.at(0, 0, 14.2, () => {
        // Bedienleiste mit Rädchen, Taste und Leuchte
        m.use(DARKER).box(16, 0.05, 1.5, { bevel: 0.02 });
        for (let i = 0; i < 4; i++) m.at(-6 + i * 2.2, 0.05, 0, () => m.use(CASE).box(1.4, 0.16, 0.62, { bevel: 0.06 }));
        m.at(13.6, 0, -0.1, () => m.use(CASE).lathe([[1.0, 0], [1.0, 0.36], [0.86, 0.5], [0, 0.5]], 28, { crease: 40 }));
        m.at(11.4, 0, 0, () => m.use(glow(0x9dff6a, lamp, 2.4)).box(0.7, 0.14, 0.26, { bevel: 0.05 }));
      });
    });
    // Gehäuse verjüngt sich nach hinten
    for (const [z, d, w, h] of [[8.6, 4.2, 34.8, 30.4], [1.8, 9.6, 31.6, 27.6], [-7.6, 9.6, 26.6, 23.2], [-15.4, 6.4, 20.6, 18.6]] as const) m.at(0, -h / 2 + 0.3, z, () => m.use(CASE).box(w, h, d, { bevel: 0.7 }));
    for (let i = 0; i < 11; i++) m.at(0, 0, 4.8 - i * 0.78, () => m.at(0, 14.05, 0, () => m.use(VOID).box(20, 0.02, 0.3, { bevel: 0.004 })));
    // Röhre: dunkles, gewölbtes Glas
    const n = fine ? 22 : 12, at = (x: number, y: number, lift: number): [number, number, number] => [x, y + 0.9, zf - 2.2 + bulge(x, y) + lift];
    m.use({ color: 0x0a0c0b, rough: 0.07, metal: 0, bump: 0, pattern: 'smooth', coat: 1, dust: 0.6 }).grid(n, n, (u, v) => at((u - 0.5) * (W + 0.9), (0.5 - v) * (H + 0.9), 0));
    // Text: jede Zeile ein eigener Streifen dicht über dem Glas
    const step = 1.62, top = H / 2 - 1.7, x0 = -W / 2 + 1.5, w = W - 3;
    lines.forEach((line, i) => {
      if (!line.text) return;
      const rect = labels.add(760, 48, (g, a, b) => {
        g.fillStyle = 'rgba(150,255,170,1)';
        g.font = `700 ${b * 0.74}px "Courier New", ui-monospace, Menlo, monospace`;
        g.textAlign = 'left';
        g.textBaseline = 'middle';
        g.fillText(line.text, 2, b * 0.54, a - 4);
      }), y = top - i * step;
      m.use(glow(0x030403, line.slot, 2.2)).grid(8, 1, (u, v) => at(x0 + u * w, y + (0.5 - v) * 1.3, 0.03), { uv: uvOf(rect) });
    });
    const mark = labels.add(200, 60, (g, a, b) => {
      g.fillStyle = 'rgba(92,80,52,0.9)';
      g.font = `800 ${b * 0.52}px "Helvetica Neue", Arial, sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('KIESEL 15s', a / 2, b * 0.54, a * 0.94);
    });
    m.with(FRONT(0, 0, zf), () => m.at(-11.6, 0.0, 14.2, () => m.use(DARKER).box(6.2, 0.06, 1.5, { bevel: 0.02, top: mark })));
  });
}
