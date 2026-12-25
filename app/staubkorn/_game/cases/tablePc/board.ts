import type { BoardArt } from '../../build/boardArt';
import { type Kit, v3 } from '../../build/kit';
import { drawGlyph } from '../../build/labelAtlas';
import { type P2, roundRect, smoothPath } from '../../build/meshBuilder';
import * as con from '../../build/parts/connectors';
import * as cool from '../../build/parts/cooling';
import { sleeved } from '../../build/parts/chassis';
import * as smd from '../../build/parts/smd';
import { Populator } from '../../build/populate';
import { rgb, S } from '../../build/surfaces';
import { BOARD, BRASS, BRASS_CUT, CPU, LAMP, NICKEL, REGION, SILVER, SILVER_CUT, SLOT, VEIL } from './plan';

/** Hauptplatine in eigenen Koordinaten: x von links (0…24,4), z von hinten (0…20,5) */
export const SLOT_AT = { x: 11.0, z: 17.0, len: 8.9 } as const;
export const SSD_AT = { x: 13.8, z: 19.0, len: 11.2 } as const;
/** Durchlass, aus dem der 24-polige Stecker sein Kabel bekommt (Welt) */
export const POWER_LOOM = { x: 1.75, z: -3.8 } as const;

const CAP = 'rgba(40,52,60,0.95)';

/** Alles, was der Roboter umfährt, überfährt oder absaugt */
export function buildBoard(k: Kit) {
  const m = k.mesh;
  m.at(BOARD.w / 2, 0, BOARD.d / 2, () => m.use(S.fr4).box(BOARD.w, 0.097, BOARD.d, { y: -0.1, bevel: 0.006 }));
  // Spannungswandler rund um den Prozessor
  for (let i = 0; i < 7; i++) k.place(6.46, 4.3 + i * 1.03, Math.PI / 2, () => smd.choke(k, 0.94, 0.7, 'R15'));
  for (let i = 0; i < 6; i++) k.place(7.9 + i * 1.03, 2.96, 0, () => smd.choke(k, 0.94, 0.7, 'R15'));
  for (let i = 0; i < 4; i++) k.place(7.7 + i * 0.86, 12.36, 0, () => smd.solidCap(k, 0.32, 0.86, ['561', '6.3V'], CAP));
  for (let i = 0; i < 4; i++) k.place(15.18, 8.7 + i * 0.8, 0, () => smd.solidCap(k, 0.3, 0.8, ['271', '16V'], CAP));

  // Steckplatz für die Karte, daneben die SSD unter ihrem befahrbaren Kühler
  k.place(SLOT_AT.x, SLOT_AT.z, 0, () => con.pcieSlot(k, SLOT_AT.len, 'PCIEX16'));
  k.place(SSD_AT.x, SSD_AT.z, 0, () => {
    const from = k.colliders.length;
    cool.ssdCooler(k, SSD_AT.len, 'KIESELWERK');
    for (const c of k.colliders.slice(from)) c.region = REGION.ssd;
    k.spot({ id: 'ssd', x: -4, y: 0.6, r: 2, slots: [SLOT.ssd], power: 1, color: 0x6dffb0, region: REGION.ssd });
  });
  k.place(14.75, 19.95, 0, () => {
    smd.led(k, SLOT.ssd, 0x6dffb0, 3);
    k.art.text('M.2', 0.16, 0, 0.13, { align: 'left', weight: 700 });
  });
  chipset(k);
  topRight(k);
  bottomRight(k);

  // Tonteil und Kleinkram links vorn
  k.place(1.5, 14.95, 0, () => con.shieldCan(k, 1.9, 2.2, 0.3, (g, w, h) => {
    g.fillStyle = g.strokeStyle = 'rgba(28,30,33,0.82)';
    drawGlyph(g, w * 0.5, h * 0.3, h * 0.12, 1);
    g.textAlign = 'center';
    g.font = `700 ${h * 0.13}px "Helvetica Neue", Arial, sans-serif`;
    g.fillText('REINKLANG', w / 2, h * 0.64);
    g.font = `500 ${h * 0.075}px "Helvetica Neue", Arial, sans-serif`;
    g.fillText('8-KANAL AUDIO', w / 2, h * 0.8);
  }));
  const gold = { ...S.aluCan, color: 0xd9a63e, bump: 0.12, pattern: 'smooth' as const, rough: 0.32 };
  for (let i = 0; i < 4; i++) k.place(3.05 + (i % 2) * 0.8, 14.05 + i * 0.52, 0, () => smd.solidCap(k, 0.32, 0.86, ['100', '16V'], 'rgba(70,40,10,0.9)', gold));
  k.place(6.05, 14.3, 0.5, () => con.coinCell(k));
  k.place(9.2, 14.55, 0, () => smd.lqfp(k, 1.3, k.fine ? 16 : 11, ['KW6799E', 'SUPER I/O', '2417-A2'], { logo: 2, fan: 0.34 }));
  k.place(11.7, 14.9, Math.PI / 2, () => smd.soic(k, 16, ['MUX 3412', 'KW 24/11'], { pitch: 0.127 }));
  k.place(13.5, 15.35, 0, () => smd.crystal(k, '25.000'));
  k.place(14.1, 13.9, 0, () => smd.qfn(k, 0.6, 0.6, 8, 8, ['PCA', '19'], { logo: 1 }));
  for (const [x, z] of [[0.62, 0.55], [16.0, 0.5], [23.85, 0.6], [0.62, 19.9], [15.0, 16.35], [23.85, 14.15], [23.85, 19.9]] as const) k.place(x, z, x, () => con.screw(k, x));

  route(k.art);
  const p = new Populator(k);
  p.rows([
    [7.55, 4.5, 0, 4, 'c', '0805'], [7.55, 9.9, 0, 4, 'c', '0805'], [9.2, 11.35, Math.PI / 2, 6, 'c', '0603'], [12.6, 11.4, Math.PI / 2, 5, 'c', '0603'],
    [14.2, 4.6, 0, 6, 'c', '0402'], [14.2, 6.6, 0, 6, 'c', '0402'], [20.4, 4.4, 0, 5, 'r', '0402'], [20.4, 9.6, 0, 6, 'c', '0402'], [20.5, 12.2, 0, 4, 'c', '0603'],
    [8.0, 16.1, Math.PI / 2, 6, 'c', '0402'], [10.4, 16.05, Math.PI / 2, 5, 'r', '0402'], [16.4, 15.9, Math.PI / 2, 6, 'c', '0402'], [18.6, 15.8, Math.PI / 2, 5, 'c', '0603'],
    [21.4, 16.0, 0, 5, 'c', '0402'], [22.4, 13.4, Math.PI / 2, 4, 'c', '0603'], [5.0, 16.0, Math.PI / 2, 4, 'r', '0402'],
  ]);
  p.scatter({ x0: 0.8, z0: 0.6, x1: 23.6, z1: 20.0 }, k.fine ? 92 : 48, 54);
}

/** Chipsatz: silberne Platte mit Leuchtkante. Höher als eine Stufe, der Arm reicht aber hinauf */
function chipset(k: Kit) {
  const m = k.mesh, W = 4.6, D = 3.7;
  k.place(18.0, 18.55, 0, () => {
    const o: P2[] = [[-W / 2, -D / 2 + 0.7], [-W / 2 + 0.7, -D / 2], [W / 2, -D / 2], [W / 2, D / 2 - 0.9], [W / 2 - 0.9, D / 2], [-W / 2, D / 2]];
    m.use(rgb(LAMP.logo, 0.9)).extrude(o.map(([x, z]): P2 => [x * 0.985, z * 0.985]), 0.1, { y: 0.34, bevel: 0.01, crease: 14 });
    m.use(S.anodBlack).extrude(o, 0.36, { bevel: 0.03, crease: 14 });
    const face = k.labels.add(560, 450, (g, w, h) => {
      g.strokeStyle = g.fillStyle = 'rgba(34,38,44,0.92)';
      drawGlyph(g, w * 0.5, h * 0.36, h * 0.17, 1);
      g.textAlign = 'center';
      g.font = `800 ${h * 0.17}px "Helvetica Neue", Arial, sans-serif`;
      g.fillText('ATLAS', w / 2, h * 0.78);
      g.globalAlpha = 0.4;
      g.lineWidth = h * 0.012;
      for (let i = 0; i < 9; i++) {
        g.beginPath();
        g.moveTo(w * (0.02 + i * 0.022), h * 0.98);
        g.lineTo(w * (0.14 + i * 0.022), h * 0.72);
        g.stroke();
      }
    });
    m.use(SILVER).extrude(o, 0.46, { y: 0.44, bevel: 0.07, chamfer: SILVER_CUT, crease: 14 });
    m.at(0, 0.9, 0, () => m.use(SILVER).box(3.9, 0.005, 3.1, { y: -0.001, bevel: 0.001, top: face }));
    k.solid(W, D, 0.9, { round: 0.4 });
    k.art.rectLine(0, 0, W + 0.16, D + 0.16, 0.02);
  });
}

/** Netzteilstecker, Leuchten, Anzeige, Taster */
function topRight(k: Kit) {
  k.place(21.4, 1.5, 0, () => con.debugDisplay(k, SLOT.display));
  k.place(22.85, 1.5, 0, () => con.button(k, 'START', SLOT.start, 0xff8a3c, 'power'));
  const names = ['CPU', 'DRAM', 'VGA', 'BOOT'], cols = [0xff4a3a, 0xffc24a, 0xf4f6f8, 0x62e07a];
  for (let i = 0; i < 4; i++) k.place(22.6, 4.5 - i * 0.34, 0, () => {
    smd.led(k, SLOT.post + i, cols[i], 3);
    k.art.text(names[i], -0.17, 0, 0.12, { align: 'right' });
  });
  k.place(20.5, 14.6, 0, () => {
    smd.led(k, SLOT.standby, 0x69d2ff, 3);
    k.art.text('+5VSB', 0, 0.15, 0.1);
  });
  k.place(20.45, 1.4, 0, () => smd.soic(k, 8, ['25Q256', 'BIOS'], { d: 0.4, w: 0.5 }));
  k.place(21.6, 7.4, 0, () => smd.qfn(k, 0.7, 0.7, 9, 9, ['PMIC', '5120'], { logo: 2 }));
  for (const z of [6.7, 8.9, 10.4]) k.place(20.95, z, 0, () => smd.mosfet(k, 'NC60'));
  k.place(22.0, 10.7, 0, () => smd.choke(k, 0.7, 0.5, '1R0'));
  k.place(22.55, 12.3, 0, () => con.fanHeader(k, 'PUMPE', false));
}

function bottomRight(k: Kit) {
  for (const z of [16.3, 18.2]) k.place(23.8, z, Math.PI / 2, () => con.sataPort(k, 'SATA'));
  k.place(21.6, 19.95, 0, () => con.pinHeader(k, 9, 2, { skip: [10], name: 'F_PANEL' }));
  k.place(21.75, 17.6, 0, () => smd.lqfp(k, 0.8, k.fine ? 13 : 9, ['KW-UB4', '2411'], { h: 0.12, fan: 0.2 }));
}

/** Hohe Teile: Der Staub liegt über der Reichweite der Düse. Jede Gruppe hat ihren eigenen Schleier. */
export function buildBoardScene(k: Kit) {
  const m = k.mesh, fine = k.fine;
  // ---- Anschlussblock und Spannungswandler ----------------------------------------
  m.veil = VEIL.vrm;
  const badge = k.labels.add(760, 170, (g, w, h) => {
    g.translate(w / 2, h / 2);
    g.fillStyle = g.strokeStyle = 'rgba(30,34,40,0.95)';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `800 ${h * 0.6}px "Helvetica Neue", Arial, sans-serif`;
    g.fillText('ATLAS', -w * 0.06, 0);
    drawGlyph(g, w * 0.36, 0, h * 0.26, 1);
  });
  k.place(1.75, 6.9, 0, () => {
    const o: P2[] = [[-1.7, -6.5], [1.1, -6.5], [1.8, -5.8], [1.8, 3.4], [0.7, 5.4], [0.7, 6.4], [-1.7, 6.4]];
    m.use(SILVER).extrude(o, 3.5, { bevel: 0.16, chamfer: SILVER_CUT, crease: 14 });
    m.at(0.1, 3.5, -1.2, () => m.use(SILVER).box(6.8, 0.006, 1.5, { bevel: 0.002, top: badge }), -Math.PI / 2);
    for (let i = 0; i < 4; i++) m.at(1.02 - i * 0.02, 3.5, 2.0 + i * 0.32, () => m.use(S.anodBlack).box(0.86 - i * 0.14, 0.008, 0.05, { bevel: 0.002 }), 0.5);
    k.solid(3.6, 13, 3.6, { x: 0.02, cap: false, dusty: 0 });
  });
  // Kühler: massiver Block mit Rippen
  const ribs = (x: number, z: number, w: number, d: number, n: number, along: 'x' | 'z') => k.place(x, z, 0, () => {
    m.use(SILVER).box(w, 1.1, d, { bevel: 0.08 });
    for (let i = 0; i < n; i++) {
      const t = ((i + 0.5) / n - 0.5) * (along === 'x' ? w : d), s = ((along === 'x' ? w : d) / n) * 0.46;
      m.at(along === 'x' ? t : 0, 1.0, along === 'x' ? 0 : t, () => m.use(SILVER).box(along === 'x' ? s : w, 1.7, along === 'x' ? d : s, { bevel: 0.05 }));
    }
    k.solid(w, d, 2.8, { cap: false, dusty: 0 });
  });
  ribs(4.85, 7.5, 1.9, 11.4, 16, 'z');
  ribs(11.0, 1.2, 8.8, 1.9, 13, 'x');
  m.use(S.copper).tube(smoothPath([v3(4.85, 0.8, 2.2), v3(4.9, 0.8, 1.6), v3(5.3, 0.8, 1.15), v3(6.8, 0.8, 1.2)], 14), 0.24, 9);

  // ---- Arbeitsspeicher ---------------------------------------------------------------
  m.veil = VEIL.ram;
  for (let i = 0; i < 4; i++) k.place(16.6 + i * 0.95, 14.25, 0, () => {
    cool.ramStick(m, 0, 0, rgb(LAMP.ram, 0.8));
    cool.ramSolid(k);
  });

  // ---- Netzteilstecker ------------------------------------------------------------------
  m.veil = VEIL.case;
  k.place(23.5, 8.6, 0, () => {
    m.use(S.plasticBlack).box(0.98, 1.0, 5.16, { bevel: 0.03 });
    m.use({ ...S.plasticBlack, color: 0x101114 }).box(0.92, 1.35, 5.1, { y: 0.95, bevel: 0.05 });
    for (let j = 0; j < 12; j++) for (let i = 0; i < 2; i++) k.art.padRound((i - 0.5) * 0.42, (j - 5.5) * 0.42, 0.085, { hole: 0.05 });
    k.art.rectLine(0, 0, 1.12, 5.3, 0.018);
    k.art.text('ATX_PWR', -0.76, 1.6, 0.17, { weight: 700, rot: Math.PI / 2 });
    k.solid(1.1, 5.2, 2.4, { cap: false, dusty: 0 });
    // Umflochtene Adern im Bogen hinunter in den Durchlass
    const X = POWER_LOOM.x - BOARD.x - 23.5;
    sleeved(m, [v3(0, 2.1, 0), v3(0, 3.0, 0), v3(0.35, 3.9, 0), v3(1.35, 4.3, 0), v3(X - 0.5, 3.6, 0), v3(X + 0.02, 2.2, 0), v3(X, 0.6, 0), v3(X, -0.6, 0)], fine, { side: [0, 0, 1], cols: 12, rows: 2, colors: [0xe9e4d6, 0xe9e4d6, 0x1c6f78, 0xe9e4d6], r: 0.17, combs: [0.3, 0.66], steps: fine ? 34 : 18 });
  });
  cpuBlock(k);
}

/** Wasserkühlblock: schwarzer Rahmen, vier Messingschrauben, Nickelring. Die Acrylkammer selbst zeichnet render/water.ts. */
function cpuBlock(k: Kit) {
  const m = k.mesh, seg = k.fine ? 64 : 36, H = CPU.half;
  m.veil = VEIL.cpu;
  k.place(CPU.x - BOARD.x, CPU.z - BOARD.z, 0, () => {
    m.use(NICKEL).box(4.6, 0.3, 4.6, { bevel: 0.05 });
    m.use(S.anodBlack).extrude(roundRect(H * 2, H * 2, 0.55, 6), 0.42, { y: 0.26, bevel: 0.07, crease: 24, chamfer: S.aluCut });
    m.use(NICKEL).lathe([[2.42, 0.66], [2.42, 0.9], [2.36, 0.96], [2.1, 0.97], [0, 0.97]], seg, { crease: 40 });
    for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) m.at(x * (H - 0.52), 0.68, z * (H - 0.52), () => {
      m.use(BRASS).cyl(0.4, 0.5, { seg: 22, bevel: 0.06 });
      for (let i = 0; i < 14; i++) m.at(Math.cos((i / 14) * Math.PI * 2) * 0.4, 0.05, Math.sin((i / 14) * Math.PI * 2) * 0.4, () => m.use(BRASS_CUT).box(0.03, 0.38, 0.06, { bevel: 0.01 }), -(i / 14) * Math.PI * 2);
      m.at(0, 0.5, 0, () => m.use(S.icDark).box(0.5, 0.006, 0.08, { bevel: 0.002 }), x + z * 0.6);
    });
    k.solid(H * 2, H * 2, 2.55, { cap: false, dusty: 0, round: 0.5 });
  });
}

/** Leiterbahnen */
function route(a: BoardArt) {
  const pairs = { w: 0.016, gap: 0.014, pair: 0.05 };
  a.at(BOARD.x, BOARD.z, 0, () => {
    // Prozessor → Speicher, mit Laufzeitausgleich
    for (let i = 0; i < 4; i++) {
      const z = 4.2 + i * 2.3;
      a.bus([[13.0, z + 0.4], [14.0, z + 0.4], [14.6, z - 0.1], [16.3, z - 0.1]], 13, { w: 0.02, gap: 0.028, ends: '' });
    }
    for (let i = 0; i < 9; i++) a.meander([13.9, 5.5 + i * 0.16], [14.9, 5.5 + i * 0.16], 0.055, 0.05, 0.015);
    // Prozessor → Steckplatz und SSD
    a.bus([[9.6, 10.9], [9.6, 13.0], [8.0, 14.6], [8.0, 16.4]], 16, { ...pairs, ends: 'b' });
    a.bus([[11.7, 10.9], [11.7, 12.2], [12.9, 13.4], [12.9, 16.2], [13.4, 16.7], [13.4, 17.6]], 8, { ...pairs, ends: 'b' });
    // Prozessor → Chipsatz
    a.bus([[12.6, 10.9], [12.6, 11.9], [15.7, 15.0], [15.7, 15.6], [16.4, 16.3], [17.6, 16.3], [17.9, 16.6]], 10, { ...pairs, ends: '' });
    // Chipsatz → Rand
    a.bus([[20.4, 17.4], [21.0, 17.4], [21.6, 16.8], [22.9, 16.8]], 6, { ...pairs, ends: 'b' });
    a.bus([[20.4, 18.9], [22.2, 18.9], [22.6, 18.5], [23.0, 18.5]], 6, { ...pairs, ends: 'b' });
    a.bus([[19.0, 16.6], [19.0, 15.7], [20.2, 14.5], [20.2, 13.2], [21.5, 11.9], [21.5, 11.4]], 7, { w: 0.02, gap: 0.03, ends: 'b' });
    a.bus([[21.2, 6.2], [21.2, 4.8], [21.4, 4.6], [21.4, 2.2]], 9, { w: 0.018, gap: 0.028, ends: 'a' });
    a.bus([[20.45, 1.8], [20.45, 3.4], [20.8, 3.75], [20.8, 5.8]], 5, { w: 0.018, gap: 0.03, ends: 'b' });
    a.bus([[2.5, 15.4], [3.6, 16.2], [4.4, 16.2], [5.2, 15.7]], 6, { w: 0.02, gap: 0.04, ends: 'ab' });
    a.bus([[9.9, 14.6], [10.9, 14.6], [11.2, 14.4]], 8, { w: 0.02, gap: 0.03, ends: '' });
    // breite Kupferflächen der Versorgung
    a.split([[5.95, 3.4], [5.95, 13.3], [7.15, 13.3], [7.15, 3.9], [15.9, 3.9]], 0.05);
    a.split([[19.95, 0.3], [19.95, 14.9], [24.4, 14.9]], 0.05);
    a.split([[3.9, 13.6], [3.9, 20.5]], 0.09);
    a.text('KIESELWERK', 15.9, 15.42, 0.4, { weight: 800, align: 'left', spacing: 0.06 });
    a.text('KW-B860 ATLAS-T', 0.35, 16.8, 0.2, { weight: 700, rot: Math.PI / 2, align: 'right', spacing: 0.02 });
    a.text('DDR5_A1', 16.6, 14.98, 0.14);
    a.text('DDR5_B2', 19.45, 14.98, 0.14);
    a.text('SOCKEL K5', 8.3, 11.0, 0.15, { align: 'left' });
    // Zierwellen, passend zum Wasser
    a.draw('silk', (g) => {
      g.lineWidth = 0.05;
      for (let i = 0; i < 5; i++) {
        g.beginPath();
        for (let j = 0; j <= 40; j++) {
          const x = 20.75 + (j / 40) * 1.7, z = 12.9 + i * 0.2 + 0.09 * Math.sin((j / 40) * Math.PI * 4);
          if (j) g.lineTo(x, z);
          else g.moveTo(x, z);
        }
        g.stroke();
      }
    });
  });
}
