import type * as THREE from 'three';
import { TAU } from '../../core/math';
import { type Kit, v3 } from '../kit';
import { drawGlyph, type LabelAtlas } from '../labelAtlas';
import { circle, MeshBuilder, type P2, roundRect, smoothPath, type Surface, type UvRect } from '../meshBuilder';
import { S, wire } from '../surfaces';
import { idc } from './ribbon';

/*
 * Bauteile einer Hauptplatine aus der Mitte der 90er. Wie überall: y = 0 ist die Platine, der Ursprung liegt in der Mitte.
 */

export const IVORY: Surface = { color: 0xd3c8ad, rough: 0.48, metal: 0, bump: 0.4, pattern: 'grain' };
const NYLON: Surface = { color: 0xe9e4d4, rough: 0.42, metal: 0, bump: 0.3, pattern: 'grain' };
const BLACK: Surface = { color: 0x201f20, rough: 0.52, metal: 0, bump: 0.5, pattern: 'grain' };
/** Verzinntes, leicht stumpfes Blech */
export const TINPLATE: Surface = { color: 0xb3b6b6, rough: 0.4, metal: 0.95, bump: 0.35, pattern: 'scratched' };

/** Kontaktleiste: zwei Wangen mit Spalt, darin Federkontakte. Läuft entlang x. */
function rail(m: MeshBuilder, L: number, W: number, H: number, n: number, pitch: number, s: Surface, fine: boolean) {
  const gap = 0.19, t = (W - gap) / 2;
  m.use(s).box(L, H * 0.4, W, { bevel: 0.02 });
  for (const e of [-1, 1]) {
    m.at(0, 0, e * (gap / 2 + t / 2), () => {
      m.use(s).box(L, H * 0.62, t, { y: H * 0.38, bevel: 0.03 });
      // Fase zur Kartenführung
      m.at(0, H * 0.93, -e * t * 0.46, () => m.box(L - 0.06, H * 0.07, t * 0.22, { bevel: 0.02 }));
    });
    m.at(e * (L / 2 - 0.1), 0, 0, () => m.use(s).box(0.2, H * 0.6, gap + 0.06, { y: H * 0.38, bevel: 0.02 }));
  }
  if (!fine) return;
  m.use({ ...S.gold, dust: 0.6 });
  for (let i = 0; i < n; i++) for (const e of [-1, 1]) m.at((i - (n - 1) / 2) * pitch, 0, e * gap * 0.36, () => m.box(pitch * 0.42, H * 0.46, 0.028, { y: H * 0.4, bevel: 0, openBottom: true }), 0, e * 0.05);
}

export const SLOT_H = 1.1;

/** ISA-Steckplatz mit 16 Bit: zwei Teile, der lange liegt zur Rückwand (−x) */
export function isaSlot(k: Kit, name: string) {
  const m = k.mesh, W = 0.84;
  m.at(-2.675, 0, 0, () => rail(m, 8.6, W, SLOT_H, 31, 0.254, BLACK, k.fine));
  m.at(4.475, 0, 0, () => rail(m, 5.0, W, SLOT_H, 18, 0.254, BLACK, k.fine));
  m.at(1.8, 0, 0, () => m.use(BLACK).box(0.36, 0.42, W * 0.7, { bevel: 0.02 }));
  k.art.rectLine(0, 0, 14.12, W + 0.12, 0.02);
  k.art.text(name, -6.4, -0.62, 0.17, { align: 'left', weight: 700 });
  k.solid(13.95, W, SLOT_H);
}

/** PCI-Steckplatz, elfenbeinfarben, mit Steg nach 11 Kontakten */
export function pciSlot(k: Kit, name: string) {
  const m = k.mesh, W = 0.7;
  m.at(-0.72, 0, 0, () => rail(m, 6.96, W, SLOT_H, 26, 0.254, IVORY, k.fine));
  m.at(3.52, 0, 0, () => rail(m, 1.36, W, SLOT_H, 5, 0.254, IVORY, k.fine));
  m.at(2.8, 0, 0, () => m.use(IVORY).box(0.1, SLOT_H, W, { bevel: 0.02 }));
  k.art.rectLine(0, 0, 8.56, W + 0.12, 0.02);
  k.art.text(name, -4.1, -0.56, 0.17, { align: 'left', weight: 700 });
  k.solid(8.42, W, SLOT_H);
}

/** Sockel für einen 72-poligen Speicherriegel, 10,8 cm lang, mit Blechklammern */
export function simmSocket(k: Kit, name: string) {
  const m = k.mesh, L = 10.7;
  m.use(IVORY).box(L, 0.36, 0.62, { bevel: 0.025 });
  for (const s of [-1, 1]) {
    m.at(0, 0, s * 0.22, () => m.use(IVORY).box(L - 0.8, 0.34, 0.17, { y: 0.34, bevel: 0.03 }));
    m.at(s * (L / 2 - 0.24), 0, 0, () => {
      m.use(IVORY).box(0.48, 1.32, 0.62, { bevel: 0.05 });
      m.at(-s * 0.3, 0, 0.12, () => m.use(TINPLATE).strip([[0, 0.3], [0, 1.18], [-s * 0.05, 1.3], [-s * 0.16, 1.36]], 0.3, 0.03));
    });
  }
  if (k.fine) for (let i = 0; i < 72; i++) m.at((i - 35.5) * 0.127, 0, 0, () => m.use(S.tin).box(0.055, 0.14, 0.1, { y: 0.35, bevel: 0.01 }));
  k.art.rectLine(0, 0, L + 0.12, 0.74, 0.02);
  k.art.text(name, -L / 2, 0.52, 0.15, { align: 'left', weight: 700 });
}

/** Speicherriegel: steht im Sockel, die Chips zeigen nach +z */
export function simm(m: MeshBuilder, labels: LabelAtlas, fine: boolean) {
  const W = 10.6, H = 2.54;
  const face = labels.add(900, 216, (g, w, h) => {
    g.fillStyle = 'rgba(38,104,58,1)';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(66,142,78,1)';
    g.lineWidth = w * 0.0022;
    for (let i = 0; i < 74; i++) {
      const x = w * (0.02 + i * 0.0131);
      g.beginPath();
      g.moveTo(x, h * 0.86);
      g.lineTo(x, h * (0.76 - (i % 5) * 0.03));
      g.lineTo(x + w * 0.012 * ((i % 3) - 1), h * 0.62);
      g.stroke();
    }
    g.fillStyle = 'rgba(222,178,88,1)';
    for (let i = 0; i < 72; i++) g.fillRect(w * (0.043 + i * 0.01272), h * 0.88, w * 0.0085, h * 0.12);
    g.fillStyle = 'rgba(232,232,222,0.92)';
    g.font = `700 ${h * 0.085}px "Arial Narrow", Arial, sans-serif`;
    g.fillText('KW-SIMM 8MB EDO 60NS', w * 0.02, h * 0.1);
  }, 'simm');
  m.use({ ...S.fr4, color: 0x2f7a45, rough: 0.4 }).box(W, H, 0.125, { bevel: 0.012, front: face, back: face });
  const chip = labels.chip(['KW5117', '805-60'], 120, 200, { dot: false });
  for (let i = 0; i < 8; i++) m.at((i - 3.5) * 1.24, H * 0.36, 0.05, () => {
    m.use(S.icBlack).box(0.78, 1.35, 0.33, { bevel: 0.025, front: chip });
    if (fine) for (let j = 0; j < 9; j++) for (const s of [-1, 1]) m.at(s * 0.41, 0.12 + j * 0.13, 0.03, () => m.use(S.tin).box(0.05, 0.05, 0.12, { bevel: 0.01 }));
  });
}

/** Chip mit durchgesteckten Beinen. `wide`: breite Bauform, `socket`: steckt in einer Fassung */
export function dip(k: Kit, pins: number, lines: readonly string[], o: { wide?: boolean; socket?: boolean; sticker?: UvRect; tint?: number } = {}) {
  const m = k.mesh, n = pins / 2, W = n * 0.254 - 0.03, D = o.wide ? 1.38 : 0.64, row = o.wide ? 1.524 : 0.762, y = o.socket ? 0.4 : 0.05, H = 0.35;
  if (o.socket) {
    m.use(S.plasticBlack).extrude(roundRect(W + 0.12, row + 0.24, 0.04, 2), 0.32, { bevel: 0.025, holes: [roundRect(W - 0.5, row - 0.4, 0.05, 2)] });
    m.use(S.plasticBlack).box(0.3, 0.3, row, { bevel: 0.02 });
  }
  for (let i = 0; i < n; i++)
    for (const s of [-1, 1]) {
      const x = (i - (n - 1) / 2) * 0.254;
      k.art.padRound(x, (s * row) / 2, 0.082, { hole: 0.04 });
      m.at(x, 0, (s * row) / 2, () => {
        m.use(S.tin).box(0.12, y + 0.14, 0.03, { bevel: 0.008 });
        if (k.fine) m.at(0, y + 0.12, -s * 0.05, () => m.box(0.12, 0.03, 0.12, { bevel: 0.008 }));
      });
    }
  const top = o.sticker ?? k.labels.chip(lines, Math.round(130 * Math.min(4, W / D)), 130);
  m.use({ ...S.icBlack, color: o.tint ?? S.icBlack.color }).box(W, H, D, { y, bevel: 0.022, taper: 0.03, top });
  if (!o.sticker) m.at(-W / 2 + 0.08, y + H - 0.004, 0, () => m.use(S.icDark).cyl(0.07, 0.007, { seg: 14, bevel: 0.002 }));
  k.art.rectLine(0, 0, W + 0.14, row - 0.2, 0.018);
  k.solid(W + 0.04, row + 0.1, y + H);
}

/** Elko mit Schrumpfschlauch: heller Streifen am Minuspol, Sollbruchkerben im Deckel */
export function elko(k: Kit, r: number, h: number, tint: string, text: string) {
  const m = k.mesh, seg = k.fine ? 30 : 18;
  const wrap = k.labels.add(300, 150, (g, w, b) => {
    g.fillStyle = tint;
    g.fillRect(0, 0, w, b);
    g.fillStyle = 'rgba(226,228,226,0.95)';
    g.fillRect(w * 0.44, 0, w * 0.12, b);
    g.fillStyle = tint;
    for (let i = 0; i < 4; i++) g.fillRect(w * 0.475, b * (0.12 + i * 0.24), w * 0.05, b * 0.05);
    g.fillStyle = 'rgba(232,234,232,0.92)';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `700 ${b * 0.24}px "Arial Narrow", Arial, sans-serif`;
    for (const x of [0.2, 0.8]) {
      const [a, c] = text.split(' ');
      g.fillText(a, w * x, b * 0.36, w * 0.3);
      g.fillText(c ?? '', w * x, b * 0.66, w * 0.3);
    }
  }, `elko|${tint}|${text}`);
  for (const s of [-1, 1]) k.art.padRound(s * r * 0.45, 0, 0.075, { hole: 0.034 });
  k.art.ring(0, 0, r + 0.05);
  m.use({ ...S.plasticBlack, rough: 0.3, bump: 0.1, color: 0xffffff }).lathe([[r * 0.95, 0.03], [r, 0.07], [r, h - 0.09], [r * 0.97, h - 0.03], [r * 0.86, h]], seg, { crease: 50, wrap });
  const cut = (x: number, z: number) => {
    const a = Math.min(Math.abs(x), Math.abs(0.5 * x + 0.866 * z), Math.abs(0.5 * x - 0.866 * z));
    return -0.02 * (a < 0.035 ? 1 : 0) * (Math.hypot(x, z) < r * 0.62 ? 1 : 0);
  };
  m.use(S.aluCan).reliefDisc(r * 0.86, h - 0.004, seg, k.fine ? 6 : 1, k.fine ? cut : () => 0);
  k.disc(r, h);
}

/** Ringkerndrossel, liegt flach: gelber Kern mit Kupferdraht */
export function toroid(k: Kit, r: number) {
  const m = k.mesh, rc = r * 0.3, R = r - rc - 0.05, y = rc + 0.08, turns = 15;
  const ring: P2[] = Array.from({ length: 13 }, (_, i) => {
    const a = -Math.PI / 2 + (i / 12) * TAU;
    return [R + Math.cos(a) * rc, y + Math.sin(a) * rc];
  });
  m.use({ color: 0xd8bf62, rough: 0.6, metal: 0, bump: 0.4, pattern: 'blasted' }).lathe(ring, k.fine ? 40 : 22, { crease: 60 });
  const step = k.fine ? 9 : 6, coil = Array.from({ length: turns * step + 1 }, (_, i) => {
    const b = (i / step) * TAU, a = (i / (turns * step)) * TAU * 0.92, d = rc + 0.045;
    return v3(Math.cos(a) * (R + Math.cos(b) * d), y + Math.sin(b) * d, Math.sin(a) * (R + Math.cos(b) * d));
  });
  m.use({ ...S.copper, color: 0xb9552c, rough: 0.28 }).tube(coil, 0.05, k.fine ? 7 : 5);
  for (const x of [-0.2, 0.2]) k.art.padRound(r * 0.8, x, 0.09, { hole: 0.045 });
  k.art.ring(0, 0, r + 0.08);
  k.disc(r, y + rc + 0.09, { cap: false });
}

/** Spannungsregler am Kühlprofil: stehende Rippen nach −z, das Gehäuse vorn daran geschraubt */
export function regulator(k: Kit, w = 2.6, h = 2.3) {
  const m = k.mesh, n = Math.round(w / 0.36), comb: P2[] = [[-w / 2, 0.1], [-w / 2, -0.05]];
  for (let i = 0; i < n; i++) {
    const a = -w / 2 + (i / n) * w, p = w / n;
    comb.push([a, -0.42], [a + p * 0.42, -0.42], [a + p * 0.42, -0.05], [a + p, -0.05]);
  }
  comb.push([w / 2, 0.1]);
  m.use({ ...S.anodBlack, metal: 0.6 }).extrude(comb, h, { y: 0.05, bevel: 0.02, crease: 10 });
  const mark = k.labels.chip(['KW1084', 'CT-3.3'], 150, 130, { dot: false });
  for (const x of w > 2 ? [-w / 4, w / 4] : [0]) m.at(x, 0, 0.1, () => {
    m.at(0, 0.55, 0.05, () => m.use(TINPLATE).box(0.98, 1.5, 0.07, { bevel: 0.02 }));
    m.at(0, 0.55, 0.22, () => m.use(S.icBlack).box(0.98, 0.88, 0.32, { bevel: 0.03, front: mark }));
    m.at(0, 1.78, 0.09, () => m.use(S.zinc).cyl(0.22, 0.12, { seg: 14, bevel: 0.04 }), 0, Math.PI / 2);
    for (let i = -1; i <= 1; i++) {
      m.at(i * 0.254, 0, 0.22, () => m.use(S.tin).box(0.1, 0.6, 0.05, { bevel: 0.01 }));
      k.art.at(x, 0, 0, () => k.art.padRound(i * 0.254, 0.32, 0.09, { hole: 0.045 }));
    }
  });
  k.solid(w, 0.95, 2.4, { cap: false, z: -0.02 });
}

/** Akku der Echtzeituhr: blaue Tonne, wie so oft ausgelaufen */
export function barrelBattery(k: Kit) {
  const m = k.mesh, r = 0.76, L = 1.7, seg = k.fine ? 36 : 20;
  const wrap = k.labels.add(420, 190, (g, w, h) => {
    g.fillStyle = 'rgba(30,82,170,1)';
    g.fillRect(0, 0, w, h);
    g.fillStyle = g.strokeStyle = 'rgba(238,240,244,0.96)';
    g.save();
    g.translate(w * 0.62, h * 0.5);
    g.rotate(-Math.PI / 2);
    g.textAlign = 'center';
    g.font = `800 ${w * 0.062}px "Helvetica Neue", Arial, sans-serif`;
    g.fillText('AKKUWERK', 0, -w * 0.05, h * 0.86);
    g.font = `600 ${w * 0.05}px "Helvetica Neue", Arial, sans-serif`;
    g.fillText('3.6V 60mAh', 0, w * 0.02, h * 0.8);
    g.fillText('+         −', 0, w * 0.09, h * 0.8);
    g.restore();
  });
  m.at(-L / 2, r + 0.06, 0, () => {
    m.use({ ...S.plasticBlack, color: 0xffffff, rough: 0.28, bump: 0.12 }).lathe([[r * 0.72, 0], [r * 0.95, 0.02], [r, 0.08], [r, L - 0.08], [r * 0.95, L - 0.02], [r * 0.72, L]], seg, { crease: 50, wrap });
    for (const [y, s] of [[-0.01, -1], [L + 0.01, 1]] as const) m.at(0, y, 0, () => m.use(TINPLATE).cyl(r * 0.74, 0.03, { seg, bevel: 0.01 }), 0, s < 0 ? Math.PI : 0);
  }, 0, 0, -Math.PI / 2);
  // Lötfahnen und Kristalle vom ausgelaufenen Elektrolyt
  for (const s of [-1, 1]) {
    m.at(s * (L / 2 + 0.05), 0, 0, () => m.use(TINPLATE).box(0.03, 0.9, 0.3, { bevel: 0.01 }));
    k.art.padRound(s * (L / 2 + 0.05), 0, 0.13, { hole: 0.05 });
  }
  for (let i = 0; i < (k.fine ? 46 : 16); i++) {
    const a = k.rng() * TAU, d = Math.pow(k.rng(), 0.7) * 0.55, x = L / 2 + 0.05 + Math.cos(a) * d * 0.9, z = Math.sin(a) * d, s = 0.03 + 0.07 * k.rng() * (1 - d);
    m.at(x, 0, z, () => m.use({ color: k.rng.pick([0x7fc9b0, 0xa9dcc9, 0xd8e8dd, 0x4f9f8a]), rough: 0.85, metal: 0, bump: 0.8, pattern: 'blasted' }).box(s, s * 1.2, s * 0.9, { bevel: s * 0.25 }), a, a * 0.3);
  }
  k.art.rectLine(0, 0, L + 0.3, r * 2 + 0.1, 0.02);
  k.art.text('BT1  3.6V', -0.8, r + 0.2, 0.15, { align: 'left', weight: 700 });
  k.solid(L, r * 1.7, r * 2, { round: 0.2 });
}

/** Tastaturbuchse an der Rückwand, Öffnung nach −x */
export function dinSocket(k: Kit) {
  const m = k.mesh;
  m.use(S.plasticBlack).box(1.35, 1.95, 1.9, { bevel: 0.05 });
  m.at(0.12, 1.0, 0, () => m.use(TINPLATE).box(1.2, 0.98, 1.96, { bevel: 0.03 }));
  k.solid(1.4, 1.96, 1.98);
}

/** Pfostenstecker im Rahmen. `plug`: Stecker mit Kabel sitzt darauf, gibt dann die Höhe des Kabels zurück */
export function boxHeader(k: Kit, cols: number, name: string, plug: boolean, tint = 0x1c1d1f): number {
  const m = k.mesh, L = cols * 0.254 + 0.62, D = 0.88, H = 0.86, s: Surface = { ...S.plasticBlack, color: tint }, t = 0.12;
  m.use(s).box(L, 0.24, D, { bevel: 0.02 });
  for (const e of [-1, 1]) m.at(e * (L / 2 - t / 2), 0, 0, () => m.use(s).box(t, H, D, { bevel: 0.025 }));
  m.at(0, 0, -(D - t) / 2, () => m.use(s).box(L, H, t, { bevel: 0.025 }));
  // Kerbe für die Nase des Steckers
  for (const e of [-1, 1]) m.at(e * (L / 4 + 0.13), 0, (D - t) / 2, () => m.use(s).box(L / 2 - 0.26, H, t, { bevel: 0.025 }));
  for (let j = 0; j < 2; j++)
    for (let i = 0; i < cols; i++) {
      const x = (i - (cols - 1) / 2) * 0.254, z = (j - 0.5) * 0.254;
      k.art.padRound(x, z, 0.08, { hole: 0.04 });
      if (!plug) m.at(x, 0, z, () => m.use(S.gold).box(0.064, 0.62, 0.064, { y: 0.2, bevel: 0.016 }));
    }
  k.art.rectLine(0, 0, L + 0.12, D + 0.12, 0.02);
  k.art.text(name, -L / 2, D / 2 + 0.2, 0.18, { align: 'left', weight: 700 });
  if (!plug) {
    k.solid(L, D, H);
    return H;
  }
  m.at(0, 0.5, 0, () => idc(m, cols));
  k.solid(L, D, 1.45);
  return 0.5 + 0.66;
}

/** Zwei sechspolige Stromstecker nebeneinander, Schwarz an Schwarz. Die Litzen laufen nach `to` (lokal). */
export function atPower(k: Kit, to: THREE.Vector3) {
  const m = k.mesh, p = 0.396, cols = [0xe07b28, 0xc8362a, 0xd8b32c, 0x2d5fb0, 0x1b1b1c, 0x1b1b1c, 0x1b1b1c, 0x1b1b1c, 0xe6e4dc, 0xc8362a, 0xc8362a, 0xc8362a];
  m.use(NYLON).box(12 * p + 0.1, 0.42, 0.62, { bevel: 0.03 });
  m.at(0, 0, -0.34, () => m.use(NYLON).box(12 * p, 1.2, 0.1, { bevel: 0.03 }));
  for (const s of [-1, 1]) m.at(s * 3 * p, 0, 0, () => {
    m.use(NYLON).box(6 * p - 0.05, 1.05, 0.56, { y: 0.4, bevel: 0.05 });
    for (let i = 0; i < 6; i++) m.at((i - 2.5) * p, 0, 0.29, () => m.box(0.16, 0.5, 0.05, { y: 0.55, bevel: 0.015 }));
  });
  cols.forEach((c, i) => {
    const x = (i - 5.5) * p, f = i / 11 - 0.5;
    k.art.padRound(x, 0, 0.12, { hole: 0.06 });
    const path = smoothPath([v3(x, 1.4, 0), v3(x, 1.95, 0.02), v3(x * 0.9, 2.9, 0.1 + 0.12 * Math.sin(i * 2)), v3(to.x * 0.5 + f * 2.4, to.y * 0.62, to.z * 0.45 + 0.35 * Math.cos(i * 1.7)), v3(to.x + f * 1.3, to.y, to.z)], k.fine ? 24 : 12);
    m.use(wire(c)).tube(path, 0.115, k.fine ? 9 : 6, { caps: false });
  });
  k.art.rectLine(0, 0, 12 * p + 0.3, 0.86, 0.02);
  k.art.text('P8', -3 * p, 0.62, 0.18, { weight: 700 });
  k.art.text('P9', 3 * p, 0.62, 0.18, { weight: 700 });
  k.solid(12 * p + 0.1, 0.8, 1.9, { cap: false });
}

/** Stiftleiste mit aufgesteckten Jumpern. `caps`: Spalten mit Steckbrücke */
export function jumpers(k: Kit, cols: number, caps: readonly number[], name: string, tint = 0x2a5fb4) {
  const m = k.mesh, p = 0.254;
  for (let j = 0; j < 2; j++)
    for (let i = 0; i < cols; i++) {
      const x = (i - (cols - 1) / 2) * p, z = (j - 0.5) * p;
      m.at(x, 0, z, () => {
        m.use(S.plasticBlack).box(p - 0.02, 0.25, p - 0.02, { bevel: 0.03 });
        m.use(S.gold).box(0.064, 0.58, 0.064, { y: 0.24, bevel: 0.016 });
      });
      k.art.padRound(x, z, 0.075, { hole: 0.036 });
    }
  for (const i of caps) m.at((i - (cols - 1) / 2) * p, 0, 0, () => m.use({ ...S.plasticBlue, color: tint }).box(0.23, 0.56, 0.48, { y: 0.26, bevel: 0.035 }));
  k.art.rectLine(0, 0, cols * p + 0.1, 2 * p + 0.1, 0.018);
  k.art.text(name, 0, -0.42, 0.14, { weight: 700 });
  k.solid(cols * p, 2 * p, 0.8);
}

/** Drahtwiderstände nebeneinander, mit Farbringen */
export function resistors(k: Kit, n: number, pitch = 0.3) {
  const m = k.mesh, hues = [0x7a3d16, 0x1b1b1b, 0xc0392b, 0xd9a520, 0x3f7f46, 0x7d3fa0, 0xe07b28];
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * pitch;
    m.at(x, 0.12, 0, () => {
      m.use(S.tin).tube([v3(0, -0.12, -0.5), v3(0, 0, -0.48), v3(0, 0, 0.48), v3(0, -0.12, 0.5)], 0.03, 5, { caps: false });
      m.at(0, 0, -0.32, () => {
        m.use({ color: 0xc9a877, rough: 0.5, metal: 0, bump: 0.2, pattern: 'smooth' }).lathe([[0, 0], [0.1, 0.02], [0.115, 0.08], [0.095, 0.16], [0.095, 0.48], [0.115, 0.56], [0.1, 0.62], [0, 0.64]], k.fine ? 14 : 8, { crease: 60 });
        for (let j = 0; j < 4; j++) m.use({ ...S.plasticBlack, color: j === 3 ? 0xc79a36 : hues[(i * 3 + j * 2) % 7] }).lathe([[0.098, 0.2 + j * 0.07], [0.099, 0.205 + j * 0.07], [0.099, 0.235 + j * 0.07], [0.098, 0.24 + j * 0.07]], k.fine ? 14 : 8);
      }, 0, Math.PI / 2);
    });
    for (const s of [-1, 1]) k.art.padRound(x, s * 0.5, 0.07, { hole: 0.03 });
  }
  k.solid(n * pitch, 0.7, 0.23, { cap: false });
}

/** Höhe der Rotorebene des Prozessorlüfters über der Platine */
export const CPU_FAN_Y = 2.98;

/** Prozessor im Hebelsockel mit Rippenkühler und 50-mm-Lüfter (ohne Rotor) */
export function socketCpu(k: Kit, region: number) {
  const m = k.mesh, W = 5.05, D = 5.5, seg = k.fine ? 56 : 32;
  // Sockel mit Drahthebel
  m.use(IVORY).extrude(roundRect(W, D, 0.12, 3), 0.44, { bevel: 0.04 });
  m.at(0, 0.44, 0.24, () => m.use({ ...IVORY, color: 0xd9ceb2 }).extrude(roundRect(W - 0.1, D - 0.62, 0.1, 3), 0.2, { bevel: 0.03 }));
  m.use(S.steel).tube(smoothPath([v3(W / 2 - 0.2, 0.36, -D / 2 + 0.1), v3(W / 2 + 0.12, 0.4, -D / 2 + 0.2), v3(W / 2 + 0.14, 0.42, D / 2 - 0.5), v3(W / 2 + 0.3, 0.5, D / 2 - 0.1)], 16), 0.055, 7);
  const text = k.labels.add(360, 60, (g, w, h) => {
    g.fillStyle = 'rgba(96,84,58,0.85)';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `700 ${h * 0.62}px "Helvetica Neue", Arial, sans-serif`;
    g.fillText('SOCKEL 7   321 PIN ZIF', w / 2, h / 2);
  });
  m.at(0, 0.442, -D / 2 + 0.22, () => m.use(IVORY).box(3.4, 0.003, 0.34, { bevel: 0.001, top: text }));
  // Keramik mit goldener Kante
  m.at(0, 0.64, 0.24, () => {
    m.use({ color: 0x5a4a5e, rough: 0.55, metal: 0, bump: 0.3, pattern: 'blasted' }).extrude(roundRect(4.95, 4.95, 0.1, 3), 0.28, { bevel: 0.03 });
    // Kühler: Grundplatte, Rippen, Klammer
    m.use({ ...S.anodGrey, color: 0x3f5f9a }).box(4.95, 0.35, 4.95, { y: 0.28, bevel: 0.04 });
    const n = 13;
    for (let i = 0; i < n; i++) m.at((i - (n - 1) / 2) * 0.395, 0, 0, () => m.box(0.13, 1.05, 4.95, { y: 0.6, bevel: 0.03 }));
    m.at(0, 0, 0, () => m.use(S.steel).strip([[-2.9, 0.1], [-2.72, 0.62], [-2.62, 1.0], [2.62, 1.0], [2.72, 0.62], [2.9, 0.1]], 0.6, 0.06), Math.PI / 2);
  });
  // Lüfterrahmen
  m.at(0, 2.3, 0.24, () => {
    const hole = circle(2.36, seg), corners = roundRect(5, 5, 0.42, 4), bolts = [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const;
    for (const y of [0, 0.78]) m.use(S.fanBlack).extrude(corners, 0.24, { y, bevel: 0.05, holes: [hole], crease: 30 });
    m.use(S.fanBlack).grid(seg, 1, (u, v) => [Math.cos(u * TAU) * 2.33, 0.04 + v * 0.96, Math.sin(u * TAU) * 2.33], { wrapU: true, flip: true });
    m.use(S.fanBlack).lathe([[2.42, 0.2], [2.42, 0.8]], seg);
    for (const [a, b] of bolts) m.at(a * 2.06, 0, b * 2.06, () => {
      m.use(S.fanBlack).cyl(0.36, 1.0, { seg: 14, bevel: 0.03 });
      m.use(S.zinc).cyl(0.24, 0.1, { y: 0.98, seg: 14, bevel: 0.04 });
      m.use(S.icDark).box(0.3, 0.008, 0.06, { y: 1.08, bevel: 0.002 }).box(0.06, 0.008, 0.3, { y: 1.08, bevel: 0.002 });
    });
    for (let i = 0; i < 3; i++) m.at(0, 0.1, 0, () => m.at(1.6, 0, 0, () => m.use(S.fanBlack).box(1.5, 0.12, 0.22, { bevel: 0.04 })), (i / 3) * TAU + 0.5);
    m.use(S.fanBlack).cyl(1.0, 0.24, { y: 0.02, seg: 28 });
  });
  k.art.rectLine(0, 0, W + 0.14, D + 0.14, 0.022);
  k.solid(W, D, 2.4, { cap: false, region, dusty: 0.8 });
}

/** Rotor des 50-mm-Lüfters. Ursprung = Nabe, Achse +y. */
export function cpuRotor(labels: LabelAtlas, radius: number, fine: boolean): THREE.BufferGeometry {
  const m = new MeshBuilder(), hub = radius * 0.46, blades = 7, span = (TAU / blades) * 0.95, nu = fine ? 7 : 4, nv = fine ? 6 : 3;
  const skin: Surface = { ...S.fanBlack, color: 0x26272a };
  for (let b = 0; b < blades; b++) {
    const f = (side: number) => (u: number, v: number): readonly [number, number, number] => {
      const r = hub * 0.97 + (radius * 0.97 - hub * 0.97) * u, a = (b / blades) * TAU + 0.26 * u + (v - 0.5) * span * (0.94 - 0.18 * u);
      return [Math.cos(a) * r, (0.5 - v) * 0.56 * (1 - 0.25 * u) + side * 0.022, Math.sin(a) * r];
    };
    m.use(skin).grid(nu, nv, f(1));
    m.use(skin).grid(nu, nv, f(-1), { flip: true });
  }
  m.use(skin).lathe([[hub, -0.34], [hub, 0.27], [hub * 0.95, 0.32], [hub * 0.88, 0.33]], fine ? 36 : 22, { crease: 50 });
  const top = labels.add(210, 210, (g, w) => {
    const c = w / 2;
    g.fillStyle = 'rgba(206,60,48,1)';
    g.beginPath();
    g.arc(c, c, c * 0.98, 0, 7);
    g.fill();
    g.fillStyle = g.strokeStyle = 'rgba(248,246,238,0.98)';
    drawGlyph(g, c, c * 0.58, w * 0.1, 1);
    g.textAlign = 'center';
    g.font = `800 ${w * 0.14}px "Helvetica Neue", Arial, sans-serif`;
    g.fillText('BRISE', c, c * 1.2);
    g.font = `600 ${w * 0.085}px "Helvetica Neue", Arial, sans-serif`;
    g.fillText('12V 0.14A', c, c * 1.46);
  });
  m.use({ ...S.sticker, rough: 0.35 }).reliefDisc(hub * 0.885, 0.331, fine ? 36 : 22, 1, () => 0, top);
  return m.build();
}

/** Vierpoliger Laufwerksstecker am Ende eines Strangs. Liegt oder steckt; die Öffnung zeigt nach −x. */
export function molex(m: MeshBuilder, path: readonly THREE.Vector3[], fine: boolean, steps = 22) {
  m.use(NYLON).box(1.5, 0.66, 2.1, { bevel: 0.05 });
  m.at(0.3, 0.05, 0, () => m.box(0.9, 0.62, 2.22, { bevel: 0.06 }));
  for (let i = 0; i < 4; i++) m.at(-0.76, 0.33, (i - 1.5) * 0.5, () => m.use(S.icDark).cyl(0.15, 0.03, { seg: 12, bevel: 0.004 }), 0, 0, Math.PI / 2);
  [0xd8b32c, 0x1b1b1c, 0x1b1b1c, 0xc8362a].forEach((c, i) => {
    const o = (i - 1.5) * 0.5, pts = path.map((p, j) => v3(p.x, p.y + 0.06 * Math.sin(i * 2.1 + j), p.z + o * Math.max(0.42, 1 - j * 0.22)));
    m.use(wire(c)).tube(smoothPath(pts, steps), 0.115, fine ? 9 : 6, { caps: false });
  });
}
