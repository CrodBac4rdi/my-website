import type { Kit } from '../kit';
import { v3 } from '../kit';
import { smoothPath } from '../meshBuilder';
import { S } from '../surfaces';

/** 24-poliger Netzteilstecker mit umflochtenen Kabeln, lange Seite entlang z */
export function atx24(k: Kit) {
  const m = k.mesh;
  const L = 5.16, W = 0.98;
  m.use(S.plasticBlack).box(W, 1.0, L, { bevel: 0.03 });
  for (let j = 0; j < 12; j++) for (let i = 0; i < 2; i++) k.art.padRound((i - 0.5) * 0.42, (j - 5.5) * 0.42, 0.085, { hole: 0.05 });
  // Stecker
  m.use(S.plasticBlack).box(W - 0.06, 1.35, L - 0.06, { y: 0.95, bevel: 0.05 });
  for (let j = 0; j < 13; j++) {
    for (const s of [-1, 1]) m.at(s * (W / 2 - 0.03), 1.0, (j - 6) * 0.42, () => m.use(S.plasticBlack).box(0.03, 1.2, 0.09, { bevel: 0.01 }));
  }
  // Rastnase
  m.at(-W / 2 - 0.08, 0, 0, () => {
    m.use(S.plasticBlack).box(0.14, 1.3, 0.7, { y: 0.75, bevel: 0.04 });
    m.at(-0.04, 1.9, 0, () => m.use(S.plasticBlack).box(0.12, 0.5, 0.7, { bevel: 0.04 }), 0, 0, 0.25);
  });
  for (let j = 0; j < 12; j++)
    for (let i = 0; i < 2; i++) {
      const x = (i - 0.5) * 0.42, z = (j - 5.5) * 0.42;
      const o = (j - 5.5) * 0.02;
      const p = smoothPath([v3(x, 2.25, z), v3(x, 3.2, z), v3(x + 0.35 + i * 0.1, 4.6, z + o), v3(x + 2.2 + i * 0.2, 5.7 - i * 0.45, z + o * 3), v3(x + 5.5, 5.2 - i * 0.45, z + 0.4 + o * 5), v3(x + 9, 3.4, z + 1)], k.fine ? 26 : 14);
      m.use((j + i) % 5 === 2 ? S.sleeveGrey : S.sleeveBlack).tube(p, 0.17, k.fine ? 10 : 7, { caps: false, detailUv: true });
    }
  // Kabelkamm
  m.at(0.32, 4.15, 0, () => m.use(S.plasticGrey).box(1.1, 0.24, L - 0.1, { bevel: 0.06 }), 0, 0, -0.28);
  k.art.rectLine(0, 0, W + 0.14, L + 0.14, 0.018);
  k.art.text('ATX_PWR', -0.72, 1.6, 0.15, { weight: 700, rot: Math.PI / 2 });
  k.solid(W + 0.1, L, 2.3, { cap: false });
}
