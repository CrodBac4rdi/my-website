import { drawGlyph, type LabelAtlas } from '../labelAtlas';
import { circle, type MeshBuilder, roundRect, type Surface } from '../meshBuilder';
import { S } from '../surfaces';
import { STEEL_EDGE } from './chassis';

/*
 * Rückseiten von Gehäusen: Gitter, Blenden, Buchsen. Man sieht sie nur auf der Werkbank, wenn man den PC dreht.
 * Lokal zeigt x nach rechts, z nach unten und +y nach außen.
 */

/** Blick ins dunkle Innere */
export const VOID: Surface = { color: 0x060607, rough: 0.92, metal: 0, bump: 0.1, pattern: 'smooth', dust: 0.25 };

/** Kreuzschlitzschraube auf der Außenseite */
export function rearScrew(m: MeshBuilder, r = 0.3, s: Surface = S.zinc) {
  m.use(s).cyl(r, r * 0.55, { seg: 14, bevel: r * 0.25 });
  m.use(S.icDark).box(r * 1.1, 0.012, r * 0.24, { y: r * 0.55, bevel: 0.002 }).box(r * 0.24, 0.012, r * 1.1, { y: r * 0.55, bevel: 0.002 });
}

/** Lüftergitter aus Drahtringen, dahinter ist es dunkel. `bolt`: halber Lochabstand, 0 = ohne Schrauben */
export function fanGrille(m: MeshBuilder, r: number, bolt: number, fine: boolean, s: Surface = STEEL_EDGE) {
  const seg = fine ? 52 : 34, rings = Math.max(3, Math.round(r / 0.95));
  m.use(VOID).cyl(r + 0.12, 0.012, { seg, bevel: 0.002 });
  m.use(s);
  for (let i = 1; i <= rings; i++) {
    const R = (r * i) / rings;
    m.lathe([[R + 0.075, 0.09], [R, 0.19], [R - 0.075, 0.09]], seg, { crease: 100 });
  }
  for (let i = 0; i < 4; i++) m.at(0, 0, 0, () => m.at(0, 0.03, (r + 0.35) / 2, () => m.box(0.17, 0.1, r + 0.35, { bevel: 0.04 })), Math.PI / 4 + (i * Math.PI) / 2);
  m.cyl(r / rings * 0.55, 0.2, { seg: 20, bevel: 0.05 });
  if (bolt) for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) m.at(x * bolt, 0, z * bolt, () => rearScrew(m, 0.32));
}

/** Metallkragen einer Buchse mit dunklem Inneren und Zunge */
function jack(m: MeshBuilder, x: number, z: number, w: number, d: number, tongue: number | null, r = 0.08, shell: Surface = S.tin) {
  m.at(x, 0.1, z, () => {
    m.use(shell).extrude(roundRect(w, d, r, 3), 0.16, { bevel: 0.02, holes: [roundRect(w - 0.13, d - 0.13, r * 0.7, 3)] });
    m.use(VOID).box(w - 0.12, 0.03, d - 0.12, { bevel: 0.004 });
    if (tongue !== null) m.at(0, 0, d * 0.12, () => m.use({ ...S.plasticBlack, color: tongue }).box(w - 0.32, 0.12, d * 0.26, { bevel: 0.01 }));
  });
}

/** Bildausgang einer Grafikkarte: DisplayPort mit schräger Ecke oder HDMI */
export function videoPort(m: MeshBuilder, x: number, z: number, hdmi: boolean) {
  jack(m, x, z, 1.62, 0.56, 0x1a1b1d, hdmi ? 0.2 : 0.1);
}

/** Anschlussblende einer modernen Hauptplatine, 4,4 × 15,8 cm */
export function ioModern(m: MeshBuilder, labels: LabelAtlas) {
  const W = 4.4, H = 15.8;
  const face = labels.add(220, 780, (g, w, h) => {
    const u = (z: number) => ((z + H / 2) / H) * h;
    g.fillStyle = g.strokeStyle = 'rgba(226,229,233,0.9)';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `700 ${w * 0.075}px "Helvetica Neue", Arial, sans-serif`;
    for (const [t, x, z] of [['WLAN', 0.5, -6.15], ['USB 10G', 0.5, -3.3], ['LAN 2.5G', 0.5, 3.35], ['BIOS', 0.24, 4.2], ['CLR', 0.76, 4.2]] as const) g.fillText(t, x * w, u(z));
    drawGlyph(g, w * 0.5, u(7.45), w * 0.05, 2);
  });
  m.use(S.anodBlack).box(W, 0.12, H, { bevel: 0.04, top: face });
  for (const x of [-0.95, 0.95]) m.at(x, 0.1, -7.05, () => m.use(S.gold).cyl(0.33, 0.62, { seg: 16, bevel: 0.05 }).cyl(0.2, 0.7, { seg: 12, bevel: 0.03 }));
  jack(m, -1.05, -5.25, 1.55, 0.55, 0x1a1b1d, 0.18);
  jack(m, 1.05, -5.25, 1.62, 0.56, 0x1a1b1d, 0.1);
  for (let i = 0; i < 4; i++) for (const s of [-1, 1]) jack(m, s * 1.05, -4.2 + i * 0.72 + (i > 1 ? 1.1 : 0), 1.32, 0.56, [0xb02a2a, 0xb02a2a, 0x1f8f96, 0x2a63b5][i]);
  jack(m, 0, 0.1, 0.92, 0.34, 0x1a1b1d, 0.15);
  for (const s of [-1, 1]) {
    jack(m, s * 1.05, 2.1, 1.62, 1.36, null, 0.05);
    m.at(s * 1.05, 0.12, 2.45, () => m.use(S.gold).box(0.9, 0.05, 0.16, { bevel: 0.01 }));
  }
  for (const s of [-1, 1]) m.at(s * 1.05, 0.1, 4.75, () => m.use(S.plasticGrey).cyl(0.3, 0.14, { seg: 18, bevel: 0.05 }));
  for (const [x, z, c] of [[-1.05, 5.75, 0x4a9a4a], [0, 5.75, 0x3b7fc4], [1.05, 5.75, 0xc56a8a], [-1.05, 6.75, 0x2b2c2e], [0, 6.75, 0xd08a3a]] as const)
    m.at(x, 0.1, z, () => {
      m.use({ ...S.plasticBlack, color: c }).extrude(circle(0.4, 18), 0.12, { bevel: 0.03, holes: [circle(0.2, 14)] });
      m.use(VOID).cyl(0.21, 0.02, { seg: 12, bevel: 0.003 });
    });
  jack(m, 1.05, 6.75, 0.8, 0.8, 0x303236, 0.08, S.plasticBlack);
}

/** Rückseite eines Netzteils w × d: Wabengitter, Kaltgerätebuchse, Wippschalter */
export function psuBack(m: MeshBuilder, labels: LabelAtlas, w: number, d: number, fine: boolean, s: Surface) {
  m.use(s).box(w, 0.14, d, { bevel: 0.05 });
  const right = w / 2 - 3.6, pitch = fine ? 0.62 : 0.8, hx = pitch, hz = pitch * 0.87;
  m.use(VOID);
  for (let j = 0; ; j++) {
    const z = -d / 2 + 0.75 + j * hz;
    if (z > d / 2 - 0.7) break;
    for (let x = -w / 2 + 0.75 + (j % 2) * hx * 0.5; x < right; x += hx) m.at(x, 0.13, z, () => m.cyl(pitch * 0.44, 0.015, { seg: 6, bevel: 0.002 }));
  }
  // Kaltgerätebuchse
  const x = w / 2 - 1.95;
  m.at(x, 0.12, -d / 2 + 2.1, () => {
    m.use(S.plasticBlack).extrude(roundRect(2.75, 2.1, 0.25, 4), 0.16, { bevel: 0.04, holes: [roundRect(2.35, 1.62, 0.35, 4)] });
    m.use(VOID).box(2.36, 0.02, 1.64, { bevel: 0.002 });
    for (const [px, pz] of [[0, -0.25], [-0.7, 0.2], [0.7, 0.2]] as const) m.at(px, 0, pz, () => m.use(S.tin).box(0.16, 0.13, 0.42, { bevel: 0.02 }));
  });
  const sign = labels.add(120, 180, (g, a, b) => {
    g.fillStyle = 'rgba(236,238,240,0.95)';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `700 ${a * 0.5}px Arial, sans-serif`;
    g.fillText('I', a / 2, b * 0.26);
    g.fillText('O', a / 2, b * 0.74);
  }, 'wippe');
  m.at(x, 0.12, -d / 2 + 4.6, () => {
    m.use(S.plasticBlack).box(1.5, 0.14, 2.1, { bevel: 0.05 });
    m.at(0, 0.12, 0, () => m.use(S.icBlack).box(1.05, 0.16, 1.6, { bevel: 0.05, top: sign }), 0, 0.12);
  });
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) m.at(sx * (w / 2 - 0.45), 0.13, sz * (d / 2 - 0.45), () => rearScrew(m, 0.32));
}

/** Slotblech w × d mit Lüftungsschlitzen, `ports`: Bildausgänge einer Grafikkarte */
export function slotPlate(m: MeshBuilder, w: number, d: number, s: Surface, ports: 'schlitze' | 'glatt' | 'bild') {
  m.use(s).box(w, 0.12, d, { bevel: 0.03 });
  if (ports === 'schlitze') for (let i = 0; i < 14; i++) for (const k of [-1, 1]) m.at((i - 6.5) * (w / 15) + k * w * 0.016, 0.115, k * d * 0.19, () => m.use(VOID).box(w * 0.036, 0.012, d * 0.24, { bevel: 0.004 }));
  if (ports === 'bild') for (let i = 0; i < 4; i++) videoPort(m, (i - 1.5) * 2.35, 0, i === 3);
}
