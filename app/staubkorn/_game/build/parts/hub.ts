import type { Kit } from '../kit';
import { v3 } from '../kit';
import { roundRect, smoothPath } from '../meshBuilder';
import { S, wire } from '../surfaces';
import * as smd from './smd';

export const HUB = { w: 5.6, d: 2.9, top: 0.1 } as const;

/** Stecker mit vier Adern, die zusammen durch einen Durchlass verschwinden. Ausgang nach −z. */
function plug(k: Kit, x: number, z: number, color: number, argb: boolean) {
  const m = k.mesh, w = argb ? 0.78 : 1.02;
  k.place(x, z, 0, () => {
    m.use(argb ? S.plasticBlack : S.plasticWhite).box(w + 0.08, 0.3, 0.44, { bevel: 0.018 });
    m.use(S.plasticBlack).box(w, 0.62, 0.36, { y: 0.2, bevel: 0.03 });
    m.at(0, 0.74, 0.19, () => m.use(S.plasticGrey).box(0.3, 0.05, 0.05, { bevel: 0.01 }));
    const n = argb ? 3 : 4;
    for (let i = 0; i < n; i++) {
      const o = (i - (n - 1) / 2) * 0.23;
      const c = argb ? [0x1a1a1c, 0x24262a, color][i] : [0x151515, 0x1c1c1e, 0x17181a, color][i];
      const p = [v3(o, 0.8, 0), v3(o, 1.1, -0.04), v3(o * 0.9, 1.22, -0.42), v3(o * 0.7, 0.95, -0.95), v3(o * 0.55, 0.42, -1.35), v3(o * 0.5, -0.3, -1.62)];
      m.use(wire(c)).tube(smoothPath(p, k.fine ? 20 : 12), 0.06, k.fine ? 8 : 6, { caps: false });
      k.art.padRound(o, 0, 0.07, { hole: 0.035 });
    }
    k.art.rectLine(0, 0, w + 0.18, 0.56, 0.016);
    k.solid(w + 0.08, 0.46, 0.82);
  });
}

/**
 * Lüfterplatine: verteilt Strom und Licht auf alle Gehäuselüfter. Liegt flach auf dem Blech,
 * die Kante ist niedrig genug zum Drüberfahren. `slots`: je Lüfter eine Status-LED.
 */
export function fanHub(k: Kit, slots: readonly number[], region: number) {
  const m = k.mesh, { w, d } = HUB;
  // Platine auf vier Abstandshaltern, die Fläche selbst zeichnet das Platinenmaterial
  m.use(S.fr4).extrude(roundRect(w, d, 0.16, 5), 0.07, { y: -0.072, bevel: 0.004 });
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
    k.place(x * (w / 2 - 0.24), z * (d / 2 - 0.24), 0, () => {
      k.art.padRound(0, 0, 0.17, { ground: true });
      m.use(S.steel).cyl(0.135, 0.075, { seg: 20, bevel: 0.03 });
      m.at(0, 0.0755, 0, () => m.use(S.icDark).box(0.17, 0.002, 0.03, { bevel: 0.0005 }).box(0.03, 0.002, 0.17, { bevel: 0.0005 }), x + z * 0.4);
    });
  }
  const names = ['FRONT 1', 'FRONT 2', 'FRONT 3', 'OBEN', 'HECK'];
  names.forEach((t, i) => {
    const x = -1.72 + i * 0.99 * (i > 2 ? 1.0 : 1);
    plug(k, x * 0.98, -d / 2 + 0.38, [0xd9a441, 0x4b86c9, 0x5da36a, 0xb0524a, 0x8d8f94][i], i > 2);
    k.place(x * 0.98, -d / 2 + 0.92, 0, () => {
      smd.led(k, slots[i], [0x7be3ff, 0x7be3ff, 0x7be3ff, 0xc79bff, 0xc79bff][i], 2.6);
      k.art.text(t, 0, 0.16, 0.105, { weight: 700 });
    });
  });
  k.place(-0.95, 0.42, 0, () => smd.lqfp(k, 0.8, k.fine ? 13 : 9, ['WX-10', 'KIESEL', '2409'], { h: 0.12, fan: 0.2 }));
  k.place(0.55, 0.35, 0, () => smd.soic(k, 8, ['MOS4', '40V'], { d: 0.42, w: 0.5 }));
  k.place(1.45, 0.35, 0, () => smd.soic(k, 8, ['MOS4', '40V'], { d: 0.42, w: 0.5 }));
  k.place(-2.05, 0.45, 0, () => smd.solidCap(k, 0.31, 0.62, ['220', '16V'], 'rgba(20,60,120,0.95)'));
  k.place(2.25, 0.62, 0, () => smd.choke(k, 0.62, 0.42, '4R7'));
  k.art.text('LUFTVERTEILER', -2.05, 1.22, 0.17, { weight: 800, align: 'left', spacing: 0.02 });
  k.art.text('10-FACH · PWM · ARGB', 0.45, 1.23, 0.1, { align: 'left', spacing: 0.02 });
  k.art.bus([[-0.4, 0.2], [0.05, 0.2], [0.3, -0.05], [1.2, -0.05]], 4, { w: 0.016, gap: 0.022, ends: '' });
  k.art.bus([[-1.35, 0.1], [-1.35, -0.25], [-1.6, -0.5]], 4, { w: 0.016, gap: 0.022, ends: 'b' });
  k.art.bus([[-0.75, 0.0], [-0.75, -0.3], [-0.5, -0.5]], 3, { w: 0.016, gap: 0.03, ends: 'b' });
  k.art.bus([[-0.95, 0.85], [-0.95, 1.0], [1.3, 1.0], [1.7, 0.75]], 3, { w: 0.02, gap: 0.03, ends: 'b' });
  k.art.split([[-2.7, 0.02], [-1.75, 0.02], [-1.62, 0.15], [-1.62, 1.05]], 0.04);
  void region;
}
