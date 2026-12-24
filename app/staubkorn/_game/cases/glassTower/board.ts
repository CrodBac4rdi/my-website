import * as THREE from 'three';
import { BoardArt } from '../../build/boardArt';
import { Kit, v3 } from '../../build/kit';
import { drawGlyph, type LabelAtlas } from '../../build/labelAtlas';
import { roundRect, smoothPath, type P2 } from '../../build/meshBuilder';
import * as con from '../../build/parts/connectors';
import * as cool from '../../build/parts/cooling';
import { pumpBlock } from '../../build/parts/liquid';
import * as smd from '../../build/parts/smd';
import { Populator } from '../../build/populate';
import { rgb, S, wire } from '../../build/surfaces';
import type { Quality } from '../../config/quality';
import { makeRng } from '../../core/math';
import type { CaseMesh } from '../caseTypes';
import { LAMP, PUMP, SLOT, VEIL, WALL } from './plan';

/** Platine → Welt: x bleibt, die Höhe über der Platine zeigt zum Betrachter, z läuft nach unten */
const PLACE = new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(WALL.x, WALL.y, WALL.z);

/**
 * Stehendes ATX-Mainboard als Rückwand. Koordinaten ab der oberen linken Ecke:
 * x nach rechts (0…24,4), z nach unten (0…30,5), y aus der Platine heraus.
 */
export function buildWall(q: Quality, labels: LabelAtlas, anisotropy: number, seed: number): CaseMesh[] {
  const width = q.name === 'low' ? 1024 : 2048;
  const art = new BoardArt({ x0: 0, z0: 0, x1: WALL.w, z1: WALL.d }, width, { maskOverCopper: 0x2c3138, maskOverGlass: 0x0b0d10 });
  // Wird aus einigen Zentimetern Abstand gesehen: grobe Modelle genügen
  const k = new Kit(art, labels, { ...q, name: 'low' }, makeRng(seed));
  const m = k.mesh;
  m.with(PLACE, () => {
    m.at(WALL.w / 2, 0, WALL.d / 2, () => m.use(S.fr4).box(WALL.w, 0.155, WALL.d, { y: -0.158, bevel: 0.006 }));
    m.veil = VEIL.vrm;
    powerStage(k);
    m.veil = VEIL.ram;
    for (let i = 0; i < 4; i++) k.place(16.5 + i * 0.95, 14.3, 0, () => {
      cool.ramStick(m, 0, 0, rgb(LAMP.pump, 0.85));
      cool.ramSolid(k);
    });
    m.veil = VEIL.wall;
    slotsAndHeatsinks(k);
    rightEdge(k);
    bottomEdge(k);
    m.veil = VEIL.pump;
    // Sockelrahmen und Pumpe
    k.place(PUMP.x - WALL.x, WALL.y - PUMP.y, 0, () => {
      m.use(S.steel).extrude(roundRect(7.8, 7.8, 0.3, 3), 0.32, { bevel: 0.04, holes: [roundRect(4.6, 4.6, 0.2, 3)] });
      k.solid(9.6, 9.6, 5);
      m.at(0, 0.3, 0, () => pumpBlock(m, labels, LAMP.pump, q.name !== 'low'));
    });
    m.veil = VEIL.wall;
    route(art);
    const p = new Populator(k);
    p.rows([
      [6.9, 14.2, Math.PI / 2, 5, 'c', '0805'], [12.6, 13.2, Math.PI / 2, 6, 'c', '0603'], [15.4, 3.2, 0, 6, 'c', '0402'], [15.4, 7.6, 0, 6, 'c', '0402'],
      [12.3, 23.6, 0, 5, 'c', '0402'], [13.0, 26.4, Math.PI / 2, 5, 'r', '0402'], [4.6, 27.2, Math.PI / 2, 4, 'c', '0603'], [6.5, 28.6, 0, 3, 'c', '0402'],
      [9.2, 25.2, Math.PI / 2, 6, 'c', '0402'], [20.8, 27.5, 0, 4, 'r', '0402'], [22.4, 26.1, Math.PI / 2, 4, 'c', '0402'], [16.9, 27.4, Math.PI / 2, 5, 'c', '0402'],
    ]);
    p.scatter({ x0: 0.8, z0: 0.6, x1: 23.6, z1: 29.4 }, q.name === 'low' ? 44 : 84, 50);
  });
  const face = new THREE.PlaneGeometry(WALL.w, WALL.d).translate(WALL.x + WALL.w / 2, WALL.y - WALL.d / 2, WALL.z);
  return [
    { name: 'Mainboard', geo: face, kind: 'pcb', cast: false, board: { art: art.build(anisotropy, seed + 1), matrix: PLACE.clone().invert(), set: true } },
    { name: 'Mainboard-Bauteile', geo: m.build(), kind: 'set', cast: true },
  ];
}

/** Anschlussblock und Spannungswandler mit Kühlrippen links und oben */
function powerStage(k: Kit) {
  const m = k.mesh;
  const badge = k.labels.add(760, 170, (g, w, h) => {
    g.translate(w / 2, h / 2);
    g.fillStyle = g.strokeStyle = 'rgba(214,219,224,0.95)';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `800 ${h * 0.6}px "Helvetica Neue", Arial, sans-serif`;
    g.fillText('ATLAS', -w * 0.06, 0);
    drawGlyph(g, w * 0.36, 0, h * 0.26, 3);
  });
  // Anschlussblock mit schräger Kante
  k.place(1.65, 9.2, 0, () => {
    const o: P2[] = [[-1.85, -7.9], [1.1, -7.9], [1.75, -7.2], [1.75, 4.6], [0.7, 6.6], [0.7, 7.9], [-1.85, 7.9]];
    m.use(S.anodBlack).extrude(o, 3.7, { bevel: 0.16, chamfer: S.aluCut, crease: 14 });
    m.at(-0.3, 3.7, -1.2, () => m.use(S.anodBlack).box(6.8, 0.006, 1.5, { bevel: 0.002, top: badge }), -Math.PI / 2);
    for (let i = 0; i < 3; i++) m.at(1.2 - i * 0.02, 3.7, 1.4 + i * 0.34, () => m.use(S.aluCut).box(0.7 - i * 0.12, 0.008, 0.05, { bevel: 0.002 }), 0.5);
    k.solid(3.6, 15.8, 3.8);
  });
  // Kühler links: Block mit Querrippen
  k.place(4.75, 7.4, 0, () => {
    m.use(S.anodGrey).box(2.0, 1.2, 12.4, { bevel: 0.08 });
    for (let i = 0; i < 17; i++) m.at(0, 1.1, (i - 8) * 0.74, () => m.use(S.anodGrey).box(2.0, 1.9, 0.34, { bevel: 0.05 }));
    k.solid(2.0, 12.4, 3);
  });
  k.place(10.4, 1.85, 0, () => {
    m.use(S.anodGrey).box(8.6, 1.2, 2.0, { bevel: 0.08 });
    for (let i = 0; i < 12; i++) m.at((i - 5.5) * 0.74, 1.1, 0, () => m.use(S.anodGrey).box(0.34, 1.9, 2.0, { bevel: 0.05 }));
    k.solid(8.6, 2.0, 3);
  });
  // Heizrohr verbindet beide
  m.use(S.copper).tube(smoothPath([v3(4.75, 0.9, 1.4), v3(4.8, 0.9, 0.9), v3(5.3, 0.9, 0.62), v3(6.3, 0.9, 1.2)], 14), 0.24, 9);
  for (let i = 0; i < 8; i++) k.place(6.45, 3.95 + i * 1.03, Math.PI / 2, () => smd.choke(k, 0.94, 0.7, 'R15'));
  for (let i = 0; i < 6; i++) k.place(7.6 + i * 1.03, 3.55, 0, () => smd.choke(k, 0.94, 0.7, 'R15'));
  for (let i = 0; i < 5; i++) k.place(8.1 + i * 0.86, 12.45, 0, () => smd.solidCap(k, 0.32, 0.86, ['561', '6.3V'], 'rgba(74,46,150,0.95)'));
  for (let i = 0; i < 4; i++) k.place(15.05, 9.2 + i * 0.78, 0, () => smd.solidCap(k, 0.3, 0.8, ['271', '16V'], 'rgba(74,46,150,0.95)'));
}

function slotsAndHeatsinks(k: Kit) {
  const m = k.mesh;
  k.place(10.6, 15.15, 0, () => con.pcieSlot(k, 8.9, 'PCIEX16_1'));
  k.place(10.6, 23.35, 0, () => con.pcieSlot(k, 8.9, 'PCIEX16_2'));
  k.place(10.6, 27.45, 0, () => con.pcieSlot(k, 8.9, 'PCIEX4'));
  // SSD-Kühler zwischen den Steckplätzen
  k.place(13.4, 20.7, 0, () => cool.ssdCooler(k, 11.2, 'KIESELWERK'));
  k.place(12.6, 25.45, 0, () => cool.ssdCooler(k, 9.6, 'KIESELWERK'));
  // Chipsatz: große Platte mit schrägem Schnitt und Leuchtkante
  k.place(18.4, 22.2, 0, () => {
    const o: P2[] = [[-3.4, -3.3], [2.2, -3.3], [3.5, -2.0], [3.5, 3.3], [-1.6, 3.3], [-3.4, 1.5]];
    m.use(S.anodBlack).extrude(o, 0.95, { y: 0.1, bevel: 0.09, chamfer: S.aluCut, crease: 14 });
    const face = k.labels.add(560, 420, (g, w, h) => {
      g.strokeStyle = g.fillStyle = 'rgba(206,212,218,0.9)';
      drawGlyph(g, w * 0.5, h * 0.4, h * 0.2, 3);
      g.textAlign = 'center';
      g.font = `800 ${h * 0.16}px "Helvetica Neue", Arial, sans-serif`;
      g.fillText('ATLAS', w / 2, h * 0.84);
      g.globalAlpha = 0.35;
      g.lineWidth = h * 0.012;
      for (let i = 0; i < 9; i++) {
        g.beginPath();
        g.moveTo(w * (0.02 + i * 0.022), h * 0.98);
        g.lineTo(w * (0.18 + i * 0.022), h * 0.66);
        g.stroke();
      }
    });
    m.at(0.1, 1.05, 0, () => m.use(S.anodBlack).box(5.4, 0.006, 4.05, { bevel: 0.002, top: face }));
    m.use(rgb(LAMP.logo, 0.7)).tube([v3(-3.1, 0.62, 1.95), v3(-1.45, 0.62, 3.42)], 0.09, 6);
    k.solid(7, 6.7, 1.1);
  });
  k.place(12.6, 18.05, 0.5, () => con.coinCell(k));
  k.place(14.1, 28.0, 0, () => smd.lqfp(k, 1.3, 16, ['KW6799E', 'SUPER I/O', '2347-A2'], { logo: 2, fan: 0.34 }));
  k.place(5.6, 24.9, Math.PI / 2, () => smd.soic(k, 16, ['MUX 3412', 'KW 23/50'], { pitch: 0.127 }));
}

/** Netzteilstecker, Diagnoseleuchten, SATA */
function rightEdge(k: Kit) {
  const m = k.mesh;
  k.place(23.55, 8.4, 0, () => {
    m.use(S.plasticBlack).box(0.98, 1.0, 5.16, { bevel: 0.03 });
    m.use({ ...S.plasticBlack, color: 0x101114 }).box(0.92, 1.35, 5.1, { y: 0.95, bevel: 0.05 });
    for (let j = 0; j < 13; j++) m.at(-0.46, 1.0, (j - 6) * 0.42, () => m.use(S.plasticBlack).box(0.03, 1.2, 0.09, { bevel: 0.01 }));
    for (let j = 0; j < 12; j++) for (let i = 0; i < 2; i++) k.art.padRound((i - 0.5) * 0.42, (j - 5.5) * 0.42, 0.085, { hole: 0.05 });
    k.art.rectLine(0, 0, 1.12, 5.3, 0.018);
    k.art.text('ATX_PWR', -0.76, 1.6, 0.17, { weight: 700, rot: Math.PI / 2 });
    k.solid(1.1, 5.2, 2.3);
  });
  const names = ['CPU', 'DRAM', 'VGA', 'BOOT'], cols = [0xff4a3a, 0xffc24a, 0xf4f6f8, 0x62e07a];
  for (let i = 0; i < 4; i++) k.place(23.4, 4.4 - i * 0.34, 0, () => {
    smd.led(k, SLOT.post + i, cols[i], 3);
    k.art.text(names[i], -0.17, 0, 0.12, { align: 'right' });
  });
  k.place(21.7, 1.35, 0, () => con.debugDisplay(k, SLOT.display));
  k.place(22.95, 1.35, 0, () => con.button(k, 'START', SLOT.start, 0xff5438, 'power'));
  k.place(22.2, 15.2, 0, () => {
    smd.led(k, SLOT.standby, 0x69d2ff, 3);
    k.art.text('+5VSB', 0, 0.15, 0.1);
  });
  for (const z of [18.8, 20.75]) k.place(23.8, z, Math.PI / 2, () => con.sataPort(k, 'SATA'));
  for (const z of [16.2, 24.6]) k.place(23.75, z, Math.PI / 2, () => con.fanHeader(k, 'CHA_FAN', false));
  for (const [x, z] of [[23.7, 11.9], [23.7, 13.0], [21.2, 15.6]] as const) k.place(x, z, 0, () => smd.solidCap(k, 0.32, 0.78, ['561', '6.3V'], 'rgba(74,46,150,0.95)'));
}

/** Tonteil und die Anschlüsse an der Unterkante: das sieht man vom Boden aus direkt vor sich */
function bottomEdge(k: Kit) {
  const m = k.mesh;
  k.place(1.35, 24.2, 0, () => con.shieldCan(k, 1.9, 2.5, 0.3, (g, w, h) => {
    g.fillStyle = g.strokeStyle = 'rgba(28,30,33,0.82)';
    drawGlyph(g, w * 0.5, h * 0.3, h * 0.12, 1);
    g.textAlign = 'center';
    g.font = `700 ${h * 0.12}px "Helvetica Neue", Arial, sans-serif`;
    g.fillText('REINKLANG', w / 2, h * 0.62);
    g.font = `500 ${h * 0.07}px "Helvetica Neue", Arial, sans-serif`;
    g.fillText('8-KANAL AUDIO', w / 2, h * 0.76);
  }));
  const capGold = { ...S.aluCan, color: 0xd9a63e, bump: 0.12, pattern: 'smooth' as const, rough: 0.32 };
  for (let i = 0; i < 5; i++) k.place(0.75 + (i % 2) * 0.85, 26.4 + i * 0.52, 0, () => smd.solidCap(k, 0.32, 0.86, ['100', '16V'], 'rgba(70,40,10,0.9)', capGold));
  for (let i = 0; i < 5; i++) k.place(3.05, 22.2 + i * 1.55, Math.PI / 2, () => smd.led(k, SLOT.audio, 0xffb454, 3));
  const z = 29.85;
  k.place(1.9, z, 0, () => con.pinHeader(k, 5, 2, { skip: [7], name: 'AAFP' }));
  k.place(3.9, z, 0, () => con.pinHeader(k, 4, 1, { skip: [2], name: 'ARGB' }));
  k.place(5.7, z, 0, () => con.fanHeader(k, 'CHA_FAN2', false));
  k.place(7.6, z, 0, () => con.fanHeader(k, 'CHA_FAN3', true));
  k.place(9.7, z, 0, () => con.pinHeader(k, 5, 2, { skip: [4], name: 'USB_78' }));
  k.place(11.5, z, 0, () => con.pinHeader(k, 5, 2, { skip: [4], name: 'USB_9A' }));
  k.place(13.4, z, 0, () => con.button(k, 'RESET', SLOT.reset, 0xcfe8ff, 'reset'));
  // Flachstecker mit rundem Kabel: USB nach vorn
  k.place(16.0, z - 0.2, 0, () => {
    m.use(S.plasticBlue).box(2.3, 0.9, 0.7, { bevel: 0.04 });
    m.use(S.plasticBlack).box(2.15, 1.5, 0.62, { y: 0.8, bevel: 0.06 });
    m.use(wire(0x16181b)).tube(smoothPath([v3(0, 2.2, 0), v3(0, 2.75, 0.15), v3(0.3, 2.6, 1.3), v3(0.9, 1.6, 2.5), v3(1.2, 0.9, 3.6)], 18), 0.32, 10, { caps: false });
    k.art.rectLine(0, 0, 2.5, 0.9, 0.018);
    k.art.text('U32G1', 0, -0.62, 0.13);
    k.solid(2.4, 0.8, 1.2);
  });
  k.place(20.6, z, 0, () => {
    con.pinHeader(k, 9, 2, { skip: [10], name: 'F_PANEL' });
    k.place(-0.889, 0.127, 0, () => con.dupont(k, [0xc23a2e, 0xe8e6df], 'POWER LED', v3(-0.2, 0, 0)));
    k.place(-0.381, 0.127, 0, () => con.dupont(k, [0x2f7fd0, 0xe8e6df], 'POWER SW', v3(0.1, 0, 0)));
    k.place(0.254, -0.127, 0, () => con.dupont(k, [0xe0a020, 0x1c1c1c], 'HDD LED', v3(0.2, 0, 0)));
    k.place(0.762, 0.127, 0, () => con.dupont(k, [0x3f9a58, 0xe8e6df], 'RESET SW', v3(0.35, 0, 0)));
  });
  for (const [x, zz] of [[0.65, 0.65], [16.0, 0.65], [23.75, 0.6], [0.65, 21.3], [15.7, 16.6], [23.75, 23.0], [0.65, 29.8], [15.0, 26.8], [23.75, 29.8]] as const) k.place(x, zz, x, () => con.screw(k, x));
}

/** Leiterbahnen: Prozessor → Speicher, Prozessor → Steckplätze, Chipsatz → Rand */
function route(a: BoardArt) {
  const pairs = { w: 0.016, gap: 0.014, pair: 0.05 };
  for (let i = 0; i < 4; i++) {
    const z = 4.6 + i * 2.1;
    a.bus([[13.6, z + 0.5], [14.4, z + 0.5], [14.9, z], [20.4, z]], 14, { w: 0.02, gap: 0.03, ends: '' });
  }
  for (let i = 0; i < 12; i++) a.meander([14.0, 3.2 + i * 0.85], [15.9, 3.2 + i * 0.85], 0.08, 0.07, 0.018);
  a.bus([[9.0, 11.4], [9.0, 12.8], [7.8, 14.0], [7.8, 15.0]], 16, { ...pairs, ends: 'b' });
  a.bus([[10.6, 11.4], [10.6, 13.4], [13.0, 15.8], [13.0, 17.2], [14.2, 18.4], [16.2, 18.4], [17.0, 19.2]], 10, { ...pairs, ends: '' });
  a.bus([[15.4, 20.8], [14.4, 21.8], [12.0, 21.8], [11.2, 22.6], [6.4, 22.6]], 10, { ...pairs, ends: 'b' });
  a.bus([[15.4, 23.6], [14.4, 24.4], [13.4, 24.4], [12.4, 25.4], [12.4, 26.2], [11.6, 27.0]], 8, { ...pairs, ends: 'b' });
  a.bus([[21.6, 20.4], [22.6, 20.4], [22.9, 20.1], [23.5, 20.1]], 6, { ...pairs, ends: '' });
  a.bus([[18.4, 25.4], [18.4, 27.4], [19.4, 28.4], [19.4, 29.4]], 9, { w: 0.02, gap: 0.03, ends: 'b' });
  a.bus([[16.6, 25.4], [16.6, 26.6], [15.8, 27.4], [15.8, 28.8]], 6, { ...pairs, ends: 'b' });
  a.bus([[13.4, 28.4], [12.4, 28.4], [11.8, 29.0], [10.2, 29.0]], 8, { w: 0.02, gap: 0.03, ends: 'b' });
  a.bus([[2.4, 24.6], [4.0, 24.6], [4.8, 25.4], [4.8, 28.4], [4.0, 29.2]], 7, { w: 0.02, gap: 0.04, ends: 'ab' });
  a.split([[3.6, 17.4], [3.6, 30.5]], 0.09);
  a.split([[6.0, 0.4], [6.0, 14.0], [14.2, 14.0], [14.2, 0.4]], 0.05);
  a.split([[21.0, 3.2], [21.0, 14.4], [24.4, 14.4]], 0.05);
  a.text('KIESELWERK', 17.9, 16.15, 0.42, { weight: 800, align: 'left', spacing: 0.06 });
  a.text('KW-Z890 ATLAS', 17.9, 16.75, 0.24, { weight: 700, align: 'left', spacing: 0.03 });
  a.text('REV 1.02', 17.9, 17.1, 0.15, { align: 'left' });
  a.text('DDR5_A1', 16.5, 15.05, 0.15);
  a.text('DDR5_B2', 19.35, 15.05, 0.15);
  // diagonale Zierstreifen
  a.draw('silk', (g) => {
    g.lineWidth = 0.05;
    for (let i = 0; i < 9; i++) {
      g.beginPath();
      g.moveTo(4.4 + i * 0.32, 21.6);
      g.lineTo(6.6 + i * 0.32, 19.4);
      g.stroke();
    }
  });
}
