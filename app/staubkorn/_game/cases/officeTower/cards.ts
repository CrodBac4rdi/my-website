import * as THREE from 'three';
import { BoardArt } from '../../build/boardArt';
import { Kit } from '../../build/kit';
import type { LabelAtlas } from '../../build/labelAtlas';
import { type P2, roundRect } from '../../build/meshBuilder';
import * as retro from '../../build/parts/retro';
import * as smd from '../../build/parts/smd';
import { Populator } from '../../build/populate';
import { S } from '../../build/surfaces';
import type { Quality } from '../../config/quality';
import { makeRng, TAU } from '../../core/math';
import type { CaseMesh } from '../caseTypes';
import { SHEET_EDGE, SOUND, VEIL, VIDEO } from './plan';

const VIA = { r: 0.04, hole: 0.018, open: true } as const;
const THICK = 0.155;

/** Karte steht quer zur Platine. Lokal: x ab der einen Kante, z ab der Oberkante nach unten, y aus der Karte heraus. */
interface Stand {
  /** Bestückungsseite zeigt nach +z (true) oder −z */
  front: boolean;
  z: number;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

function matrix(s: Stand) {
  if (s.front) return new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(s.x0, s.y1, s.z);
  // gedreht: x läuft von der Front zur Rückwand
  return new THREE.Matrix4().makeBasis(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, -1, 0)).setPosition(s.x1, s.y1, s.z - THICK);
}

/** Beide Steckkarten samt Slotblechen: Grafik zeigt die Bauteile nach vorn, Klang die Lötseite */
export function buildCards(q: Quality, labels: LabelAtlas, anisotropy: number, seed: number): CaseMesh[] {
  const out: CaseMesh[] = [], width = q.name === 'low' ? 640 : 1024;
  const face = (name: string, s: Stand, art: BoardArt, n: number) => {
    const W = s.x1 - s.x0, H = s.y1 - s.y0, place = matrix(s), geo = new THREE.PlaneGeometry(W, H).rotateX(-Math.PI / 2).translate(W / 2, 0, H / 2).applyMatrix4(place);
    out.push({ name, geo, kind: 'pcb', cast: false, board: { art: art.build(anisotropy, seed + n), matrix: place.clone().invert(), set: true } });
  };
  const board = (s: Stand, over: number, glass: number) => {
    const art = new BoardArt({ x0: 0, z0: 0, x1: s.x1 - s.x0, z1: s.y1 - s.y0 }, width, { maskOverCopper: over, maskOverGlass: glass });
    art.noPour([[0, 0], [s.x1 - s.x0, 0], [s.x1 - s.x0, s.y1 - s.y0], [0, s.y1 - s.y0]]);
    return art;
  };

  // ---- Grafikkarte -------------------------------------------------------------------
  const v: Stand = { ...VIDEO, front: true }, vArt = board(v, 0x2f8c55, 0x0e4a2c), k = new Kit(vArt, labels, q, makeRng(seed)), m = k.mesh;
  m.veil = VEIL.cards;
  m.with(matrix(v), () => {
    const W = v.x1 - v.x0, H = v.y1 - v.y0;
    m.at(W / 2, 0, H / 2, () => m.use(S.fr4).box(W, THICK, H, { y: -THICK - 0.002, bevel: 0.008 }));
    // Kontaktkamm im Steckplatz
    m.at(8.3, 0, H + 0.36, () => m.use({ ...S.fr4, color: 0x2f7a45 }).box(8.2, THICK, 0.75, { y: -THICK, bevel: 0.01 }));
    m.use(S.gold);
    for (let i = 0; i < 60; i++) m.at(4.4 + i * 0.127, 0, H + 0.3, () => m.box(0.09, 0.006, 0.6, { bevel: 0.001 }));
    k.place(6.7, 4.55, 0, () => smd.lqfp(k, 2.8, 30, ['KW-TRIO 64', 'GRAFIK', '86C765'], { h: 0.34, logo: 4, fan: 0.4 }));
    for (let i = 0; i < 4; i++) k.place(10.9, 1.55 + i * 1.42, 0, () => soj(k, i < 2 ? ['KM416C256', '-60 EDO'] : null));
    k.place(3.1, 5.9, 0, () => retro.dip(k, 28, ['VGA BIOS', 'V2.04 ©96'], { wide: true, socket: true }));
    k.place(3.6, 3.6, 0, () => smd.crystal(k, '14.318'));
    k.place(6.8, 0.75, 0, () => {
      for (let i = 0; i < 13; i++) for (const s of [-1, 1]) m.at((i - 6) * 0.254, 0, s * 0.127, () => {
        m.use(S.plasticBlack).box(0.24, 0.25, 0.24, { bevel: 0.03 });
        m.use(S.gold).box(0.064, 0.6, 0.064, { y: 0.24, bevel: 0.015 });
      });
      k.block(0, 0, 3.4, 0.6);
      vArt.rectLine(0, 0, 3.4, 0.6, 0.02);
      vArt.text('FEATURE', 0, 0.5, 0.16);
    });
    for (const [x, z] of [[1.3, 6.9], [4.6, 1.4], [9.1, 6.9], [12.6, 6.9]] as const) k.place(x, z, 0, () => retro.elko(k, 0.26, 0.75, 'rgba(24,42,92,1)', '47µF 16V'));
    // Buchse am Slotblech
    m.at(0.55, 0.05, 2.4, () => {
      m.use(S.plasticBlue).box(1.1, 1.05, 1.9, { bevel: 0.05 });
      m.at(-0.62, 0.1, 0, () => m.use(S.tin).box(0.16, 0.85, 3.05, { bevel: 0.05 }));
    });
    k.block(0.6, 2.4, 1.4, 3.2);
    const b = (pts: readonly P2[], n: number, ends: '' | 'a' | 'b' | 'ab' = '') => vArt.bus(pts, n, { w: 0.028, gap: 0.034, ends, via: VIA, stagger: 0.12 });
    b([[6.7, 6.0], [6.7, 6.5], [7.2, 7.0], [7.2, H]], 30);
    b([[8.2, 4.3], [8.7, 4.3], [9.1, 3.9], [9.1, 1.9], [9.5, 1.5]], 14, 'b');
    b([[8.2, 5.2], [8.9, 5.2], [9.4, 5.7]], 12, 'b');
    b([[5.2, 4.2], [4.8, 4.2], [4.3, 4.7], [3.6, 4.7]], 12, 'b');
    b([[6.4, 3.1], [6.4, 1.4]], 12, 'b');
    b([[5.2, 3.5], [4.8, 3.5], [3.9, 2.6], [1.8, 2.6]], 6, 'b');
    vArt.trace([[12.8, 0.4], [12.8, 7.3], [9.8, 7.3]], 0.2, 0.05);
    vArt.text('KW-PCI TRIO  2MB', 1.8, 0.45, 0.28, { align: 'left', weight: 800 });
    const p = new Populator(k);
    p.rows([[4.9, 5.4, 0, 6, 'c', '0805'], [8.7, 6.2, 0, 4, 'c', '0805'], [2.2, 4.3, Math.PI / 2, 5, 'r', '0805'], [5.6, 6.9, Math.PI / 2, 5, 'c', '0805'], [9.2, 2.9, Math.PI / 2, 3, 'c', '0805']]);
    p.scatter({ x0: 1.6, z0: 0.6, x1: W - 0.3, z1: H - 0.3 }, 18, 12);
  });
  bracket(k, VIDEO.z + 0.41, (y) => {
    m.at(0, y - 6.7, 0, () => dsub(k, 3.0, 15, 0x1d4fa3), 0, 0, Math.PI / 2);
  });
  face('Grafikkarte', v, vArt, 1);

  // ---- Soundkarte: Bauteile nach hinten, Lötseite zum Betrachter -----------------------
  const s: Stand = { ...SOUND, front: false }, sArt = board(s, 0x9c8a3c, 0x5c5420), c = new Kit(sArt, labels, q, makeRng(seed + 3));
  c.mesh.veil = VEIL.cards;
  const n = c.mesh, W = s.x1 - s.x0, H = s.y1 - s.y0;
  const joints: P2[] = [];
  n.with(matrix(s), () => {
    n.at(W / 2, 0, H / 2, () => n.use(S.fr4).box(W, THICK - 0.004, H, { y: -THICK + 0.002, bevel: 0.008 }));
    for (const [x, L] of [[3.0, 4.7], [9.1, 8.2]] as const) n.at(x, 0, H + 0.36, () => {
      n.use({ ...S.fr4, color: 0x8a7a3a }).box(L, THICK, 0.75, { y: -THICK, bevel: 0.01 });
      for (let i = 0; i < Math.round(L / 0.254) - 1; i++) for (const y of [0, -THICK - 0.005]) n.at((i + 0.8) * 0.254 - L / 2, y, -0.05, () => n.use(S.gold).box(0.18, 0.006, 0.62, { bevel: 0.001 }));
    });
    c.place(8.2, 4.4, 0, () => smd.lqfp(c, 2.4, 24, ['KLANG 16', 'KW-CT2505'], { h: 0.32, logo: 1, fan: 0.4 }));
    c.place(4.6, 2.2, 0, () => retro.dip(c, 28, ['FM OPL', 'KW262'], { wide: true }));
    c.place(4.5, 5.6, 0, () => retro.dip(c, 20, ['74LS245', '9548']));
    c.place(10.9, 6.6, 0, () => retro.dip(c, 16, ['TDA1517', 'KW']));
    c.place(1.2, 3.4, Math.PI / 2, () => retro.boxHeader(c, 20, 'CD-ROM', false));
    for (const [x, z] of [[11.0, 1.2], [11.9, 1.2], [12.6, 4.3], [12.6, 5.3], [9.6, 1.4], [7.4, 1.3]] as const) c.place(x, z, 0, () => retro.elko(c, 0.32, 0.9, 'rgba(26,28,31,1)', '100µF 16V'));
    for (let i = 0; i < 3; i++) n.at(13.4, 0.55, 2.3 + i * 1.55, () => n.use(S.plasticBlack).box(1.4, 1.0, 1.15, { y: -0.45, bevel: 0.05 }));
    const b = (pts: readonly P2[], k2: number) => sArt.bus(pts, k2, { w: 0.032, gap: 0.04, ends: 'b', via: VIA, stagger: 0.12 });
    b([[8.2, 5.7], [8.2, 6.4], [8.8, 7.0], [8.8, H]], 24);
    b([[6.9, 4.4], [6.2, 4.4], [5.6, 5.0]], 10);
    b([[8.2, 3.1], [8.2, 2.4], [7.8, 2.0], [6.6, 2.0]], 10);
    b([[9.5, 4.2], [10.8, 4.2], [11.4, 3.6], [12.6, 3.6]], 6);
    new Populator(c).scatter({ x0: 2.2, z0: 0.4, x1: W - 1.6, z1: H - 0.3 }, 26, 10);
  });
  bracket(c, SOUND.z - 0.35, (y) => {
    for (let i = 0; i < 3; i++) n.at(0, y - 3.4 - i * 1.55, 0, () => {
      n.use(S.plasticBlack).extrude(roundRect(0.95, 0.95, 0.46, 8), 0.14, { bevel: 0.03 });
      n.use(S.icDark).cyl(0.2, 0.15, { seg: 14, bevel: 0.01 });
    }, 0, 0, Math.PI / 2);
  });
  face('Soundkarte', s, sArt, 2);

  // Lötseite: Reihen von Lötstellen, wo auf der anderen Seite Beine stecken
  const back: Stand = { ...SOUND, front: true }, bArt = board(back, 0x9c8a3c, 0x5c5420), rows: [number, number, number, number, number][] = [
    // Mitte x, z von der Rückwand aus, Zahl, Abstand der Reihen, gedreht
    [W - 4.6, 2.2, 14, 1.524, 0], [W - 4.5, 5.6, 10, 0.762, 0], [W - 10.9, 6.6, 8, 0.762, 0], [W - 1.2, 3.4, 20, 0.254, 1],
    [W - 9.6, 3.0, 9, 0.6, 0], [W - 7.2, 6.4, 12, 0.4, 0], [1.0, 3.8, 9, 0.9, 1], [2.2, 1.2, 6, 0.64, 0],
  ];
  const rng = makeRng(seed + 9);
  for (const [cx, cz, count, gap, turn] of rows)
    for (let i = 0; i < count; i++) for (const e of [-1, 1]) {
      const along = (i - (count - 1) / 2) * 0.254, off = (e * gap) / 2, p: P2 = turn ? [cx + off, cz + along] : [cx + along, cz + off];
      joints.push(p);
      bArt.padRound(p[0], p[1], 0.085);
    }
  const b = (pts: readonly P2[], k2: number, ends: '' | 'ab' = 'ab') => bArt.bus(pts, k2, { w: 0.04, gap: 0.06, ends, via: { r: 0.05, hole: 0.02, open: true }, stagger: 0.14 });
  b([[W - 5.6, 3.2], [W - 5.6, 4.2], [W - 6.4, 5.0], [W - 6.4, H]], 14, '');
  b([[W - 3.4, 3.2], [W - 3.4, 4.6], [W - 2.9, 5.1], [W - 2.9, H]], 16, '');
  b([[2.4, 1.8], [4.6, 1.8], [5.2, 2.4], [8.8, 2.4]], 6);
  b([[1.8, 5.2], [3.6, 5.2], [4.4, 6.0], [4.4, H]], 10, '');
  b([[W - 9.2, 3.6], [W - 9.2, 5.8]], 8);
  bArt.trace([[0.5, 0.45], [W - 0.5, 0.45], [W - 0.5, H - 0.5]], 0.26, 0.05);
  bArt.text('KLANG 16 PRO', 5.4, 1.15, 0.34, { weight: 800 });
  bArt.text('LÖTSEITE', 1.0, H - 0.4, 0.2, { align: 'left' });
  n.with(matrix(back), () => {
    n.use({ ...S.solder, dust: 1 });
    for (const [x, z] of joints) n.at(x, 0, z, () => n.lathe([[0.09, 0], [0.07, 0.03], [0.04, 0.075], [0.025, 0.12], [0, 0.125]], q.name === 'low' ? 5 : 8, { crease: 70 }), rng() * TAU);
  });
  face('Soundkarte Lötseite', back, bArt, 3);

  out.push({ name: 'Grafikkarte Bauteile', geo: m.build(), kind: 'set', cast: true }, { name: 'Soundkarte Bauteile', geo: n.build(), kind: 'set', cast: true });
  return out;
}

/** Speicherchip mit J-Beinen; `null`: leerer Sockel */
function soj(k: Kit, lines: readonly string[] | null) {
  const m = k.mesh, W = 2.6, D = 1.02;
  if (!lines) {
    m.use(S.plasticBlack).extrude(roundRect(W + 0.2, D + 0.2, 0.06, 2), 0.34, { bevel: 0.03, holes: [roundRect(W - 0.5, D - 0.4, 0.05, 2)] });
    m.use(S.plasticGrey).box(W - 0.4, 0.06, D - 0.2, { bevel: 0.01 });
  } else {
    m.use(S.icBlack).box(W, 0.32, D, { y: 0.04, bevel: 0.025, taper: 0.02, top: k.labels.chip(lines, 300, 118) });
    for (let i = 0; i < 20; i++) for (const s of [-1, 1]) m.at((i - 9.5) * 0.127, 0, (s * D) / 2, () => m.use(S.tin).box(0.055, 0.2, 0.05, { bevel: 0.012 }));
  }
  for (let i = 0; i < 20; i++) for (const s of [-1, 1]) k.art.pad((i - 9.5) * 0.127, s * (D / 2 + 0.03), 0.06, 0.2);
  k.art.rectLine(0, 0, W + 0.3, D + 0.45, 0.018);
  k.block(0, 0, W + 0.3, D + 0.5);
}

/** Slotblech innen vor der Rückwand, oben umgelegt und verschraubt */
function bracket(k: Kit, z: number, ports: (top: number) => void) {
  const m = k.mesh, top = 11.9;
  m.at(-20.12, 0, z, () => {
    m.use(SHEET_EDGE).box(0.09, top - 0.7, 1.84, { y: 0.7, bevel: 0.02 });
    m.at(0.55, top - 0.05, 0, () => m.use(SHEET_EDGE).box(1.2, 0.09, 1.84, { bevel: 0.02 }));
    m.at(0.75, top + 0.03, 0.45, () => {
      m.use(S.zinc).cyl(0.34, 0.17, { seg: 18, bevel: 0.06 });
      m.use(S.icDark).box(0.42, 0.01, 0.08, { y: 0.168, bevel: 0.002 }).box(0.08, 0.01, 0.42, { y: 0.168, bevel: 0.002 });
    });
    m.at(-0.42, 0, 0, () => ports(top));
  });
}

/** Trapezförmige Buchse mit zwei Sechskantbolzen; Öffnung nach +y */
export function dsub(k: Pick<Kit, 'mesh'>, w: number, pins: number, tint: number) {
  const m = k.mesh, t = 0.12;
  m.use(S.tin).extrude(roundRect(w * 1.0 + 0.9, 1.15, 0.12, 3), 0.06, { bevel: 0.015 });
  m.use(S.tin).extrude([[-w / 2 + 0.55, 0.42], [w / 2 - 0.55, 0.42], [w / 2 - 0.42, -0.42], [-w / 2 + 0.42, -0.42]].map(([a, b]): P2 => [a, b]), 0.3, { y: 0.05, bevel: 0.03 });
  m.use({ ...S.plasticBlack, color: tint }).box(w - 1.2, 0.02, 0.6, { y: 0.35, bevel: 0.004 });
  const n = Math.ceil(pins / 3);
  for (let r = 0; r < 3; r++) for (let i = 0; i < n; i++) m.at((i - (n - 1) / 2) * 0.23 + (r % 2) * 0.1, 0.366, (r - 1) * 0.19, () => m.use(S.icDark).cyl(0.05, 0.012, { seg: 8, bevel: 0.002 }));
  for (const s of [-1, 1]) m.at(s * (w / 2 + 0.12), 0.05, 0, () => m.use(S.zinc).cyl(0.24, 0.42, { seg: 6, bevel: 0.03 }));
  return t;
}
