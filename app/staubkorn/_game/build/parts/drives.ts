import type * as THREE from 'three';
import { TAU } from '../../core/math';
import type { BoardArt } from '../boardArt';
import { type Kit, v3 } from '../kit';
import { circle, MeshBuilder, type P2, roundRect, smoothPath, type Surface } from '../meshBuilder';
import { glow, S, wire } from '../surfaces';
import { TINPLATE } from './retro';

/* Laufwerke der 90er: Festplatte und offenes Diskettenlaufwerk. */

const CAST: Surface = { color: 0x4a4d50, rough: 0.58, metal: 0.55, bump: 0.7, pattern: 'blasted', dust: 1 };

type Ink = { align?: CanvasTextAlign; weight?: number; rot?: number; font?: string; wide?: number };

/** Druckfarbe auf Papier: Text im „Kupfer“ der Zeichnung, dadurch bleibt er auch ganz nah scharf */
export function inkText(art: BoardArt, t: string, x: number, z: number, size: number, o: Ink = {}) {
  art.draw('copper', (g) => {
    g.translate(x, z);
    if (o.rot) g.rotate(-o.rot);
    const k = size / 100;
    g.scale(k, k);
    g.font = `${o.weight ?? 600} 100px ${o.font ?? '"Helvetica Neue", Arial, sans-serif'}`;
    g.textAlign = o.align ?? 'left';
    g.textBaseline = 'middle';
    g.fillText(t, 0, 0, o.wide ? o.wide / k : undefined);
  });
}

export function inkRect(art: BoardArt, x: number, z: number, w: number, d: number, line = 0) {
  art.draw('copper', (g) => {
    if (line) {
      g.lineWidth = line;
      g.strokeRect(x - w / 2, z - d / 2, w, d);
    } else g.fillRect(x - w / 2, z - d / 2, w, d);
  });
}

/** Aussparung im Druck: Text erscheint in der Papierfarbe */
const cutText = (art: BoardArt, t: string, x: number, z: number, size: number) =>
  art.draw('cut', (g) => {
    g.fillStyle = '#00ffff';
    g.translate(x, z);
    g.scale(size / 100, size / 100);
    g.font = '800 100px "Helvetica Neue", Arial, sans-serif';
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillText(t, 0, 0);
  });

/** Typenschild der Festplatte, w × d um (x, z) */
export function hardDiskLabel(art: BoardArt, x: number, z: number, w: number, d: number) {
  const L = x - w / 2 + 0.3, T = z - d / 2;
  art.noPour([[x - w / 2, T], [x + w / 2, T], [x + w / 2, T + d], [x - w / 2, T + d]]);
  inkRect(art, x, z, w - 0.24, d - 0.24, 0.04);
  inkRect(art, x, T + 0.92, w - 0.24, 1.6);
  cutText(art, 'KIESELWERK', L + 1.45, T + 0.74, 0.74);
  cutText(art, 'FESTPLATTEN  ·  3½″  ·  5400 U/min', L + 1.48, T + 1.38, 0.24);
  // Zeichen: Stein mit Welle
  art.draw('cut', (g) => {
    g.strokeStyle = '#00ffff';
    g.lineWidth = 0.1;
    g.beginPath();
    g.ellipse(L + 0.62, T + 0.92, 0.52, 0.4, 0, 0, 7);
    g.moveTo(L + 0.22, T + 1.0);
    g.quadraticCurveTo(L + 0.44, T + 0.72, L + 0.64, T + 0.94);
    g.quadraticCurveTo(L + 0.84, T + 1.14, L + 1.02, T + 0.86);
    g.stroke();
  });
  inkText(art, 'KW-2100 A', L, T + 2.35, 0.7, { weight: 800 });
  inkText(art, '2.1 GB', x + w / 2 - 0.35, T + 2.35, 0.86, { weight: 800, align: 'right' });
  [['ZYLINDER', '4092'], ['KÖPFE', '16'], ['SEKTOREN', '63'], ['LZONE', '4091']].forEach(([a, b], i) => {
    const px = L + i * 1.98;
    inkRect(art, px + 0.9, T + 3.42, 1.86, 1.06, 0.03);
    inkText(art, a, px + 0.1, T + 3.14, 0.23, { weight: 600 });
    inkText(art, b, px + 0.1, T + 3.6, 0.46, { weight: 700 });
  });
  // Belegung der Steckbrücken
  [['MASTER', 0], ['SLAVE', 1], ['WAHL', 2]].forEach(([name, on], i) => {
    const px = L + 0.1 + i * 1.5, pz = T + 4.68;
    for (let c = 0; c < 3; c++) for (let r = 0; r < 2; r++) inkRect(art, px + c * 0.28, pz + r * 0.28, 0.13, 0.13, c === on ? 0 : 0.03);
    inkRect(art, px + Number(on) * 0.28, pz + 0.14, 0.24, 0.5, 0.035);
    inkText(art, String(name), px - 0.1, pz + 0.66, 0.23, { weight: 700 });
  });
  inkText(art, '+5 V  0.55 A', L + 5.0, T + 4.6, 0.3, { weight: 700 });
  inkText(art, '+12 V  0.40 A', L + 5.0, T + 5.0, 0.3, { weight: 700 });
  inkText(art, 'IDE / AT-BUS', L + 5.0, T + 5.4, 0.3, { weight: 700 });
  // Strichcode
  art.draw('copper', (g) => {
    let px = L, s = 11;
    while (px < L + 4.6) {
      s = (s * 1103515245 + 12345) % 2147483648;
      const b = 0.03 + 0.032 * ((s >> 8) % 3);
      g.fillRect(px, T + 5.85, b, 0.72);
      px += b + 0.034 + 0.03 * ((s >> 12) % 3);
    }
  });
  inkText(art, 'SN 7731-0048-1196', L, T + 6.86, 0.28);
  inkText(art, 'HERGESTELLT 11/96', L + 5.0, T + 6.1, 0.27);
  inkText(art, 'FW 1.07  REV C', L + 5.0, T + 6.46, 0.27);
  inkText(art, 'VOR STOSS SCHÜTZEN  ·  GARANTIE ERLISCHT BEI ÖFFNUNG', L, T + d - 0.42, 0.25, { weight: 700, wide: w - 0.6 });
}

/** Maß und Lage des Typenschilds auf dem Deckel, ab Plattenmitte */
export const DISK_LABEL = { x: 2.55, z: 0, w: 8.5, d: 7.9 } as const;

/**
 * Festplatte W × D, Oberkante H: Gussrahmen, gepresster Deckel mit Klebeband, Schrauben, Atemloch.
 * Ursprung ist die Mitte, die Anschlüsse liegen bei −x. Oben darf nichts höher als H sein: Dort wird gefahren.
 */
export function hardDisk(k: Kit, W: number, D: number, H: number, region: number, lamp: number) {
  const m = k.mesh, lid = roundRect(W - 0.5, D - 0.5, 0.5, 6);
  m.use({ ...S.fr4, color: 0x2c6a3c, rough: 0.4 }).box(W - 0.2, 0.16, D - 0.2, { y: 0.02, bevel: 0.01 });
  m.use(CAST).extrude(roundRect(W, D, 0.3, 5), H - 0.42, { y: 0.18, bevel: 0.06 });
  // Gewindeaugen und Rippen an den Längsseiten
  for (const s of [-1, 1])
    for (let i = 0; i < 6; i++) m.at((i - 2.5) * (W / 6.4), 0.35, s * (D / 2 + 0.005), () => {
      m.use(CAST).box(0.22, H - 0.75, 0.05, { bevel: 0.02 });
      if (i % 2) m.at(0.6, 0.35, s * 0.012, () => m.use(S.icDark).cyl(0.16, 0.012, { seg: 12, bevel: 0.002 }), 0, (s * Math.PI) / 2);
    });
  // Deckel: Blech mit flacher Prägung, rundum silbernes Klebeband
  m.use({ ...TINPLATE, color: 0xc4c6c6, pattern: 'brushed', rough: 0.34 }).extrude(roundRect(W - 0.06, D - 0.06, 0.32, 5), 0.16, { y: H - 0.3, bevel: 0.03 });
  m.use({ ...TINPLATE, color: 0xb6b9b9 }).extrude(lid, 0.16, { y: H - 0.16, bevel: 0.075, crease: 30 });
  for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1], [0, 1], [0, -1]] as const)
    m.at(x * (W / 2 - 0.62), H - 0.045, z * (D / 2 - 0.62), () => {
      m.use(S.steel).cyl(0.27, 0.055, { seg: k.fine ? 24 : 14, bevel: 0.02 });
      m.use(S.icDark).extrude(Array.from({ length: 12 }, (_, i): P2 => [Math.cos((i / 12) * TAU) * (i % 2 ? 0.09 : 0.14), Math.sin((i / 12) * TAU) * (i % 2 ? 0.09 : 0.14)]), 0.003, { y: 0.054, bevel: 0.001, crease: 10 });
    });
  // Drehachse des Schreibarms, Atemloch mit Warnung
  m.at(-W / 2 + 1.75, H - 0.01, D / 2 - 2.1, () => {
    m.use(S.steel).lathe([[0.62, 0], [0.6, 0.035], [0.44, 0.04], [0.42, 0.02], [0, 0.02]], k.fine ? 36 : 20, { crease: 40 });
    m.use(S.icDark).box(0.5, 0.004, 0.07, { y: 0.02, bevel: 0.001 });
  });
  const warn = k.labels.add(300, 300, (g, w) => {
    const c = w / 2, t = 'ATEMLOCH NICHT ABDECKEN · ';
    g.fillStyle = 'rgba(30,31,34,0.92)';
    g.translate(c, c);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `700 ${w * 0.115}px "Helvetica Neue", Arial, sans-serif`;
    for (const [i, ch] of [...t].entries()) {
      g.save();
      g.rotate((i / t.length) * Math.PI * 2);
      g.fillText(ch, 0, -c * 0.78);
      g.restore();
    }
    g.beginPath();
    g.arc(0, 0, c * 0.17, 0, 7);
    g.fill();
  });
  m.at(-W / 2 + 1.6, H, -D / 2 + 2.0, () => m.use({ ...S.sticker, color: 0xc9cac6, metal: 0.4, rough: 0.35 }).extrude(circle(0.88, k.fine ? 40 : 24), 0.006, { y: -0.001, bevel: 0.002, top: { rect: warn, w: 1.76, d: 1.76 } }));
  // Leuchtdiode an der Kante der Elektronik
  m.at(-W / 2 + 0.55, H - 0.004, D / 2 - 0.55, () => {
    m.use(S.icDark).cyl(0.13, 0.008, { seg: 16, bevel: 0.002 });
    m.use(glow(0xff6a3c, lamp, 3)).cyl(0.08, 0.02, { seg: 14, bevel: 0.006 });
  });
  k.solid(W, D, H, { region, round: 0.3 });
}

/** Anschlussseite der Festplatte, sitzt vor der Kante bei −x: Pfostenstecker, Steckbrücken, Strom */
export function hardDiskBack(m: MeshBuilder, x: number, zIde: number, zPower: number) {
  m.at(x + 0.1, 0.34, zIde, () => {
    m.use(S.plasticBlack).box(0.5, 0.86, 5.7, { bevel: 0.03 });
    m.at(-0.32, 0.03, 0, () => m.use(S.plasticBlack).box(0.62, 0.72, 5.72, { bevel: 0.05 }));
  });
  m.at(x + 0.1, 0.3, zPower, () => m.use(S.plasticWhite).box(0.5, 1.1, 2.3, { bevel: 0.06 }));
}

/** Maße des offenen Laufwerks: Mitte im Ursprung, Schlitz bei +x, y = 0 ist knapp unter der Oberseite der Diskette */
export const FLOPPY_SIZE = { w: 14.6, d: 10.2, top: 0.1, disk: { x0: -2.3, x1: 7.05, d: 9 }, pcb: { x0: -7.05, x1: -2.42, d: 9.4 }, window: { x0: -2.0, x1: 0.35, d: 0.92 }, hub: 2.35, label: { x0: 1.55, x1: 6.8, d: 7 }, head: { x0: -4.3, x1: 0.5, d: 1.9 }, motor: { x: -5.55, z: 2.0 } } as const;

/** Aufkleber der Diskette: Vordruck und Handschrift. Lesbar für jemanden, der von hinten (−x) kommt. */
export function diskLabel(art: BoardArt, cx: number, cz: number) {
  const { label: b } = FLOPPY_SIZE, x0 = cx + b.x0, x1 = cx + b.x1;
  art.noPour([[x0, cz - b.d / 2], [x1, cz - b.d / 2], [x1, cz + b.d / 2], [x0, cz + b.d / 2]]);
  // Schreibrichtung +z, oben ist +x
  art.at(cx + (b.x0 + b.x1) / 2, cz, -Math.PI / 2, () => {
    const W = b.d, H = b.x1 - b.x0, pen = '"Bradley Hand", "Segoe Print", "Marker Felt", "Comic Sans MS", cursive';
    inkRect(art, 0, -H / 2 + 0.5, W, 1);
    cutText(art, 'KIESEL', -W / 2 + 0.3, -H / 2 + 0.52, 0.62);
    cutText(art, '2HD  1.44 MB', W / 2 - 2.7, -H / 2 + 0.54, 0.34);
    for (let i = 0; i < 4; i++) inkRect(art, 0, -H / 2 + 2.05 + i * 0.92, W - 0.6, 0.022);
    inkText(art, 'SICHERUNG', -W / 2 + 0.55, -H / 2 + 1.66, 0.82, { font: pen, rot: 0.025, weight: 700 });
    inkText(art, '14.3.96', -W / 2 + 0.6, -H / 2 + 2.62, 0.78, { font: pen, rot: 0.02, weight: 700 });
    inkText(art, 'nicht löschen!!', -W / 2 + 0.55, -H / 2 + 3.62, 0.78, { font: pen, rot: 0.03, weight: 700 });
    inkRect(art, -W / 2 + 2.6, -H / 2 + 4.1, 3.9, 0.05);
  });
}

/** Offenes 3,5-Zoll-Laufwerk: Blechwanne, Diskette, Schienen, Schrittmotor mit Spindel. Der Schreibkopf ist ein eigenes Teil. */
export function floppyDrive(k: Kit, lamp: number) {
  const m = k.mesh, F = FLOPPY_SIZE, W = F.w, D = F.d, T = F.top;
  const steel: Surface = { ...TINPLATE, color: 0xb2b4af };
  // Wanne und Schienen
  m.at(0, -1.9, 0, () => m.use(steel).box(W, 0.12, D, { bevel: 0.03 }));
  for (const s of [-1, 1]) {
    m.at(0, -1.9, s * (D / 2 - 0.05), () => m.use(steel).box(W, 2.46, 0.11, { bevel: 0.03 }));
    m.at(0, 0.5, s * (D / 2 - 0.2), () => m.use(steel).box(W, 0.07, 0.42, { bevel: 0.03 }));
    for (const x of [-5.6, -1.2, 3.4, 6.3]) m.at(x, 0.57, s * (D / 2 - 0.2), () => {
      m.use(S.zinc).cyl(0.15, 0.05, { seg: 14, bevel: 0.02 });
      m.use(S.icDark).box(0.2, 0.004, 0.035, { y: 0.049, bevel: 0.001 }).box(0.035, 0.004, 0.2, { y: 0.049, bevel: 0.001 });
    });
    // Zugfeder des Auswurfs
    const y = 0.3, z = s * (D / 2 - 0.36), n = k.fine ? 150 : 70;
    m.use(S.steel).tube(Array.from({ length: n }, (_, i) => {
      const t = i / (n - 1), a = t * TAU * 17;
      return v3(-3.6 + t * 3.0, y + Math.sin(a) * 0.09, z + Math.cos(a) * 0.09);
    }), 0.018, 5, { caps: false });
    for (const x of [-3.75, -0.45]) m.at(x, 0.06, z, () => m.use(steel).box(0.14, 0.4, 0.07, { bevel: 0.02 }));
    k.solid(W, 0.52, 0.6, { z: s * (D / 2 - 0.26), cap: false });
  }
  // Rückwand mit Anschluss, vorn die Führung des Schlitzes
  m.at(-W / 2 + 0.06, -1.9, 0, () => m.use(steel).box(0.11, 2.2, D - 0.2, { bevel: 0.03 }));
  m.at(W / 2 - 0.1, -1.9, 0, () => m.use(steel).box(0.16, 2.5, D - 0.2, { bevel: 0.03 }));
  k.solid(0.3, D, 0.6, { x: W / 2 - 0.12, cap: false });
  k.solid(0.24, D, 0.35, { x: -W / 2 + 0.1, cap: false });
  // Platine hinten: Kante, darunter ist es dunkel
  const { pcb: P, disk: K, window: O } = F;
  m.at((P.x0 + P.x1) / 2, T - 0.155, 0, () => m.use({ ...S.fr4, color: 0x7f8b4a }).box(P.x1 - P.x0, 0.15, P.d, { bevel: 0.01 }));

  // ---- Diskette ------------------------------------------------------------------
  const blue: Surface = { color: 0x27457f, rough: 0.46, metal: 0, bump: 0.45, pattern: 'grain', dust: 1 };
  const cx = (K.x0 + K.x1) / 2, L = K.x1 - K.x0, h = K.d / 2, c = 0.5;
  const shell: P2[] = [[K.x0, -h + 0.12], [K.x0 + 0.12, -h], [K.x1 - c, -h], [K.x1, -h + c], [K.x1, h - 0.12], [K.x1 - 0.12, h], [K.x0 + 0.12, h], [K.x0, h - 0.12]];
  const hole = roundRect(O.x1 - O.x0, O.d, 0.08, 3, (O.x0 + O.x1) / 2, 0);
  m.use(blue).extrude(shell, 0.3, { y: T - 0.31, bevel: 0.035, holes: [hole, roundRect(0.36, 0.36, 0.04, 2, K.x1 - 0.55, h - 0.62), roundRect(0.36, 0.36, 0.04, 2, K.x1 - 0.55, -h + 0.95)] });
  // Rand des Etikettenfelds, Pfeil und Schrift im Kunststoff
  const mark = k.labels.add(150, 90, (g, w, b) => {
    g.fillStyle = 'rgba(190,204,232,0.75)';
    g.font = `800 ${b * 0.8}px "Helvetica Neue", Arial, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('HD', w / 2, b * 0.54);
  }, 'hd');
  m.at(K.x0 + 0.62, T - 0.008, 3.7, () => m.use(blue).box(0.9, 0.012, 0.56, { bevel: 0.002, top: mark }), -Math.PI / 2);
  // Blechschieber steht offen, sein Fenster liegt über dem der Hülle
  const slide = roundRect(2.52, 4.0, 0.08, 3, K.x0 + 1.24, 1.0);
  m.use({ ...S.aluCan, rough: 0.32 }).extrude(slide, 0.03, { y: T - 0.012, bevel: 0.01, holes: [roundRect(O.x1 - O.x0 + 0.06, O.d + 0.08, 0.08, 3, (O.x0 + O.x1) / 2 - 0.02, 0)] });
  // Boden der Öffnung
  m.at(cx, T - 0.62, 0, () => m.use(S.icDark).box(L - 0.4, 0.05, K.d - 0.4, { bevel: 0.01 }));

  // ---- Schrittmotor und Spindel -----------------------------------------------------
  k.place(F.motor.x, F.motor.z, 0, () => {
    m.at(-0.85, 0.72, 0, () => {
      m.use(steel).lathe([[0.2, 0], [0.9, 0.02], [0.96, 0.07], [0.96, 1.5], [0.9, 1.56], [0.2, 1.58]], k.fine ? 36 : 22, { crease: 50 });
      m.use(S.plasticBlack).lathe([[0.965, 0.55], [0.99, 0.57], [0.99, 1.0], [0.965, 1.02]], k.fine ? 36 : 22);
      m.use(S.icDark).cyl(0.3, 0.04, { y: 1.57, seg: 18, bevel: 0.01 });
    }, 0, 0, -Math.PI / 2);
    m.at(0.78, 0, 0, () => m.use(steel).box(0.08, 1.75, 2.1, { bevel: 0.03 }));
    k.solid(1.9, 2.1, 1.6, { cap: false });
  });
  const y = 0.62, x0 = F.motor.x + 0.8, x1 = -2.1;
  m.at(x0, y, F.motor.z - 1.0, () => {
    m.use(S.steel).cyl(0.13, x1 - x0, { seg: 14, bevel: 0.02 });
    for (let i = 0; i < (k.fine ? 22 : 10); i++) m.at(0, 0.12 + i * ((x1 - x0 - 0.2) / (k.fine ? 22 : 10)), 0, () => m.lathe([[0.13, 0], [0.155, 0.02], [0.13, 0.045]], 12), 0, 0, 0.1);
  }, 0, 0, -Math.PI / 2);
  // Führungsstange auf der anderen Seite
  m.at(-6.9, y, -1.15, () => m.use(S.steel).cyl(0.1, 4.8, { seg: 12, bevel: 0.02 }), 0, 0, -Math.PI / 2);
  k.solid(3.2, 0.3, 0.8, { x: -3.2 - 1.6 + 0.1, z: -1.15, cap: false });
  const H = F.head;
  k.solid(H.x1 - H.x0, H.d, 0.9, { x: (H.x0 + H.x1) / 2, cap: false, dusty: 0.4 });
  // Leuchte neben dem Schlitz
  m.at(W / 2 - 0.34, 0.12, D / 2 - 0.9, () => m.use(glow(0x9dff6a, lamp, 3)).box(0.3, 0.2, 0.5, { bevel: 0.05 }));
}

/** Schreib-Lese-Kopf auf dem Schlitten. Ursprung über dem Fenster der Diskette, fährt entlang x. */
export function floppyHead(fine: boolean, veil: number): THREE.BufferGeometry {
  const m = new MeshBuilder();
  m.veil = veil;
  // Schlitten hinten
  m.at(-2.5, 0.16, 0, () => {
    m.use(S.plasticBlack).box(1.5, 0.52, 1.75, { bevel: 0.05 });
    m.at(0.1, 0.52, 0, () => m.use(TINPLATE).box(1.1, 0.05, 1.2, { bevel: 0.015 }));
    m.at(0, 0.2, 0.92, () => m.use(S.gold).box(0.5, 0.32, 0.22, { bevel: 0.03 }));
    for (const s of [-1, 1]) m.at(0.3, 0.57, s * 0.42, () => m.use(S.zinc).cyl(0.13, 0.05, { seg: 12, bevel: 0.02 }));
  });
  // Arm mit Blattfeder und Kopf
  m.at(-0.75, 0.42, 0, () => {
    m.use(S.plasticBlack).box(2.6, 0.16, 0.92, { bevel: 0.04 });
    for (const s of [-1, 1]) m.at(0, 0.14, s * 0.36, () => m.box(2.5, 0.12, 0.09, { bevel: 0.03 }));
    m.at(-0.5, 0.17, 0, () => m.use(S.steel).box(1.5, 0.02, 0.4, { bevel: 0.006 }));
  });
  m.at(0.05, 0.03, 0, () => {
    m.use(S.steel).box(0.62, 0.4, 0.62, { bevel: 0.05 });
    m.use(S.ceramicWhite).box(0.34, 0.03, 0.42, { y: -0.03, bevel: 0.01 });
  });
  // Feder über dem Arm
  const n = fine ? 110 : 50;
  m.use(S.steel).tube(Array.from({ length: n }, (_, i) => {
    const t = i / (n - 1), a = t * TAU * 8;
    return v3(-1.9 + t * 1.2, 0.86 + Math.sin(a) * 0.09, Math.cos(a) * 0.09);
  }), 0.02, 5, { caps: false });
  // Folienleiter zur Platine
  m.use({ color: 0xc07a2c, rough: 0.3, metal: 0, bump: 0.1, pattern: 'smooth' }).at(-3.2, 0.5, -0.55, () => m.strip([[0, 0], [-0.4, 0.12], [-0.85, 0.02], [-1.05, -0.3], [-1.1, -0.4]], 0.55, 0.012));
  for (const s of [-1, 1]) m.use(wire(s < 0 ? 0x2f7fd0 : 0xc23a2e)).tube(smoothPath([v3(-0.1, 0.62, s * 0.1), v3(-0.9, 0.78, s * 0.16), v3(-1.9, 0.76, s * 0.2), v3(-2.6, 0.72, s * 0.24)], fine ? 14 : 8), 0.026, 5, { caps: false });
  return m.build();
}

/** Magnetscheibe der Diskette: sieht man nur im Fenster. Ursprung = Nabe, Achse +y. */
export function floppyDisc(veil: number): THREE.BufferGeometry {
  const m = new MeshBuilder();
  m.veil = veil;
  m.use({ color: 0x3b2a22, rough: 0.2, metal: 0.25, bump: 0.12, pattern: 'brushed', dust: 0.5 }).reliefDisc(4.35, 0, 48, 1, () => 0);
  // feine Schlieren, damit man die Drehung sieht
  for (let i = 0; i < 5; i++) m.at(0, 0.002, 0, () => m.at(3.1, 0, 0, () => m.use({ color: 0x6a5140, rough: 0.16, metal: 0.4, bump: 0, pattern: 'smooth', dust: 0.5 }).box(2.1, 0.002, 0.05 + 0.05 * (i % 3), { bevel: 0.0005 })), (i / 5) * TAU + i * 0.3);
  return m.build();
}
