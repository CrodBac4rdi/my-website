import { type Kit, v3 } from '../../build/kit';
import { drawGlyph } from '../../build/labelAtlas';
import { type P2, smoothPath } from '../../build/meshBuilder';
import { screw } from '../../build/parts/connectors';
import * as retro from '../../build/parts/retro';
import { bandAlong, ribbon } from '../../build/parts/ribbon';
import * as smd from '../../build/parts/smd';
import { Populator } from '../../build/populate';
import { S, wire } from '../../build/surfaces';
import { TAU } from '../../core/math';
import { BOARD, CPU, ISA, PCI, SIMM, SLOT } from './plan';

/** Durchkontaktierungen der 90er: groß und verzinnt */
const VIA = { r: 0.045, hole: 0.02, open: true } as const;
const LINE = { w: 0.03, gap: 0.034, via: VIA } as const;

export const IDE_AT = { x: -2.4, z: 9.2 } as const;
export const FDC_AT = { x: 1.15, z: -5.6 } as const;

/** Bestückung der Hauptplatine. Alles in Kartenkoordinaten, y = 0 ist die Platine. */
export function buildBoard(k: Kit) {
  const { mesh: m, art } = k;
  art.noPour([[BOARD.x0, BOARD.z0], [BOARD.x1, BOARD.z0], [BOARD.x1, BOARD.z1], [BOARD.x0, BOARD.z1]]);
  // Kante der Platine
  m.at((BOARD.x0 + BOARD.x1) / 2, 0, (BOARD.z0 + BOARD.z1) / 2, () => m.use({ ...S.fr4, color: 0x7f8b4a }).box(BOARD.x1 - BOARD.x0, 0.094, BOARD.z1 - BOARD.z0, { y: -0.096, bevel: 0.008 }));

  // ---- Steckplätze ---------------------------------------------------------------
  ISA.z.forEach((z, i) => k.place(ISA.x, z, 0, () => retro.isaSlot(k, `ISA ${3 - i}`)));
  PCI.z.forEach((z, i) => k.place(PCI.x, z, 0, () => retro.pciSlot(k, `PCI ${i + 1}`)));
  SIMM.z.forEach((z, i) => k.place(SIMM.x, z, 0, () => retro.simmSocket(k, `SIMM ${i + 1}`)));
  k.solid(10.8, SIMM.z[3] - SIMM.z[0] + 0.66, 2.5, { x: SIMM.x, z: (SIMM.z[0] + SIMM.z[3]) / 2, cap: false, dusty: 0.7 });

  // ---- Prozessor: Der Sockel selbst ist Kulisse, siehe play.ts ------------------------
  k.block(CPU.x, CPU.z, CPU.w + 0.3, CPU.d + 0.3);
  k.place(2.0, 4.6, 0, () => {
    smd.led(k, SLOT.cpu, 0x7dff8a, 2.6);
    art.text('CPU', 0, 0.24, 0.14);
  });
  // Lüfterkabel zum Stecker
  k.place(-5.28, -1.78, Math.PI / 2, () => {
    m.use(S.plasticWhite).box(0.78, 0.55, 0.42, { bevel: 0.03 });
    m.at(0, 0.3, 0, () => m.use(S.plasticWhite).box(0.72, 0.62, 0.32, { bevel: 0.03 }));
    k.solid(0.8, 0.45, 0.92);
    art.rectLine(0, 0, 0.92, 0.56, 0.02);
    art.text('FAN1', 0, -0.46, 0.15, { weight: 700 });
  });
  for (const [i, c] of [0xc8362a, 0x1b1b1c].entries())
    m.use(wire(c)).tube(smoothPath([v3(-5.28, 0.86, -1.72 - i * 0.2), v3(-5.2, 1.5, -1.66 - i * 0.18), v3(-4.75, 2.1, -1.0 - i * 0.12), v3(-3.95, 2.45, 0.1 - i * 0.08), v3(-3.3, 2.5, 0.75 - i * 0.05)], k.fine ? 18 : 10), 0.06, k.fine ? 7 : 5, { caps: false });

  // ---- Chipsatz, Uhr, BIOS ------------------------------------------------------------
  k.place(-7.6, -2.0, 0, () => smd.lqfp(k, 2.6, 26, ['KW82-430', 'SYSTEM', '9612'], { h: 0.15, logo: 2, fan: 0.5 }));
  k.place(-12.6, -1.9, 0, () => smd.lqfp(k, 2.6, 26, ['KW82-371', 'ISA BRIDGE', '9608'], { h: 0.15, logo: 2, fan: 0.5 }));
  k.place(-14.6, -4.9, 0, () => {
    retro.dip(k, 24, ['ECHTZEIT', 'DS-1287 A'], { wide: true, tint: 0x1c1b1c });
    art.text('U7 RTC', 0, 1.05, 0.15);
  });
  const paper = k.labels.add(560, 180, (g, w, h) => {
    g.fillStyle = 'rgba(226,222,205,1)';
    g.fillRect(0, 0, w, h);
    const shine = g.createLinearGradient(0, 0, w, h);
    ['rgba(150,190,215,1)', 'rgba(210,170,205,1)', 'rgba(200,214,150,1)', 'rgba(150,200,205,1)'].forEach((c, i) => shine.addColorStop(i / 3, c));
    g.fillStyle = shine;
    g.fillRect(w * 0.74, h * 0.1, w * 0.22, h * 0.8);
    g.fillStyle = g.strokeStyle = 'rgba(28,30,40,1)';
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.font = `800 ${h * 0.28}px "Helvetica Neue", Arial, sans-serif`;
    g.fillText('KIESEL BIOS', w * 0.04, h * 0.26, w * 0.66);
    g.font = `600 ${h * 0.16}px "Helvetica Neue", Arial, sans-serif`;
    g.fillText('586 SYSTEM  © 1995', w * 0.04, h * 0.55, w * 0.66);
    g.fillText('SN 0448 7731 26', w * 0.04, h * 0.79, w * 0.66);
    drawGlyph(g, w * 0.85, h * 0.5, h * 0.22, 3);
  });
  k.place(-17.25, -0.98, 0, () => {
    retro.dip(k, 32, [], { wide: true, socket: true, sticker: paper });
    art.text('U12 BIOS', 1.2, 1.02, 0.15);
  });
  k.place(-18.62, -3.4, 0, () => retro.barrelBattery(k));

  // ---- Anschlüsse an der Rückwand ----------------------------------------------------
  k.place(-18.95, -6.95, 0, () => retro.dinSocket(k));
  k.place(-14.9, -7.95, 0, () => retro.atPower(k, v3(3.4, 6.4, -5.6)));

  // ---- Stromversorgung des Prozessors ----------------------------------------------
  k.place(-3.6, -1.75, 0, () => retro.regulator(k));
  for (const [x, z] of [[-10.1, -2.5], [-10.1, -1.55]] as const) k.place(x, z, 0, () => retro.elko(k, 0.4, 1.2, 'rgba(24,42,92,1)', '1000µF 10V'));
  for (const [x, z] of [[-0.3, -1.6], [-0.35, -2.55]] as const) k.place(x, z, 0, () => retro.elko(k, 0.41, 1.45, 'rgba(26,28,31,1)', '2200µF 6.3V'));
  k.place(-11.85, -7.2, 0, () => retro.elko(k, 0.32, 0.9, 'rgba(24,42,92,1)', '100µF 25V'));

  // ---- Pfostenleisten ----------------------------------------------------------------
  k.place(IDE_AT.x, IDE_AT.z, Math.PI / 2, () => retro.boxHeader(k, 20, 'IDE 1', true));
  k.place(FDC_AT.x, FDC_AT.z, Math.PI / 2, () => retro.boxHeader(k, 17, 'FLOPPY', true));
  k.place(-17.9, 5.75, 0, () => retro.boxHeader(k, 5, 'COM 1', true));
  // kurzes Band vom Anschluss COM 1 zum Slotblech
  ribbon(m, bandAlong([v3(-17.9, 1.16, 6.0), v3(-17.9, 1.2, 6.6), v3(-18.1, 2.4, 7.0), v3(-18.7, 4.2, 6.6), v3(-19.3, 5.2, 6.1), v3(-19.75, 5.4, 5.8)], (t) => v3(1 - t, 0, 0.15 + t), k.fine ? 26 : 14), 10, k.fine);
  k.place(-6.15, 1.34, 0, () => retro.jumpers(k, 4, [1, 3], 'JP5'));
  k.place(-6.0, 5.4, Math.PI / 2, () => retro.jumpers(k, 3, [0], 'JP8', 0xc9b23a));
  k.place(-6.0, 3.37, Math.PI / 2, () => smd.crystal(k, '14.318'));
  k.place(-0.98, 12.4, 0, () => {
    retro.jumpers(k, 7, [], 'FRONT');
    frontPlugs(k);
  });
  k.place(-17.4, 2.3, Math.PI / 2, () => smd.soic(k, 20, ['75232', 'KW9611'], { d: 0.72, h: 0.15 }));
  k.place(-18.75, 3.9, Math.PI / 2, () => smd.crystal(k, '24.000'));

  // Betriebsanzeige der Platine
  k.place(2.0, -8.1, 0, () => {
    smd.led(k, SLOT.standby, 0x7dff8a, 2.4);
    art.text('+5V', 0, 0.24, 0.14);
  });

  // ---- Kleinkram ------------------------------------------------------------------------
  // Hohe Teile drücken sich an andere hohe: Dazwischen muss eine Gasse von gut 1 cm frei bleiben, siehe pruef.karte()
  for (const [x, z, rot, c] of [
    [-9.35, -2.5, 1.57, 0xd2632a], [-14.8, -3.92, 0, 0x3f6fb0], [-5.6, -4.25, 0, 0xd8a02a], [-14.75, -1.4, 1.57, 0xd2632a], [-10.85, -1.55, 1.57, 0x3f6fb0],
    [-6.25, 5.95, 0, 0xd2632a], [-3.85, 3.6, 1.57, 0x3f6fb0], [0.9, -2.55, 1.57, 0xd8a02a], [-2.4, 12.6, 0, 0xd8a02a],
    [-19.42, 2.2, 1.57, 0xd2632a], [-19.42, 11.0, 1.57, 0x3f6fb0], [-19.42, 7.9, 1.57, 0xd2632a], [1.2, -2.4, 1.57, 0x3f6fb0], [-11.75, -6.55, 0, 0xd2632a],
  ] as const) k.place(x, z, rot, () => bead(k, c));
  k.place(-4.55, -3.75, Math.PI / 2, () => retro.resistors(k, 2));
  k.place(-12.15, -4.75, Math.PI / 2, () => retro.resistors(k, 3));
  for (const [x, z, t] of [[-11.85, -8.12, 0.9]] as const) k.place(x, z, 0, () => screw(k, t, 0.27));
  route(k);
  const p = new Populator(k);
  p.rows([
    [-9.95, -1.5, 0, 6, 'c', '0805'], [-5.5, -1.9, 0, 5, 'c', '0805'], [-10.75, 0.55, Math.PI / 2, 5, 'r', '0805'], [-15.05, -0.6, 0, 5, 'c', '0805'],
    [-6.35, 6.55, Math.PI / 2, 6, 'r', '0805'], [-3.6, 7.0, Math.PI / 2, 4, 'c', '0805'], [2.0, 2.6, 0, 7, 'c', '0805'], [2.0, 0.7, 0, 5, 'c', '0805'],
    [-4.4, 3.6, 0, 6, 'c', '0805'], [-4.4, 1.6, 0, 6, 'r', '0805'], [-1.7, 5.45, Math.PI / 2, 8, 'c', '0805'], [-9.2, 6.58, Math.PI / 2, 8, 'r', '0805'],
    [-13.2, 6.58, Math.PI / 2, 8, 'r', '0805'], [-3.5, 12.0, 0, 4, 'c', '0805'], [-0.2, -3.4, Math.PI / 2, 4, 'c', '0805'], [-18.9, 8.9, 0, 3, 'r', '0805'],
  ]);
  // Zwischen den Steckplätzen: Abblockkondensatoren
  for (const [z, xs] of [[8.86, [-16.2, -12.1, -8.6, -5.4]], [10.9, [-16.2, -12.1, -8.6, -5.4]], [2.36, [-14.4, -11.4, -8.3]], [4.39, [-14.4, -11.4, -8.3]]] as const)
    for (const x of xs) p.row(x, z, Math.PI / 2, 2, 'c', '0805');
  p.scatter({ x0: BOARD.x0 + 0.4, z0: BOARD.z0 + 0.3, x1: BOARD.x1 - 0.3, z1: BOARD.z1 - 0.3 }, k.fine ? 46 : 24, 26);
  art.text('KW-586 PCI/ISA', -5.0, 6.02, 0.3, { weight: 800 });
  art.text('REV 1.3  MADE IN GERMANY', -9.9, 7.14, 0.15);
}

/** Getauchter Scheibenkondensator */
function bead(k: Kit, color: number) {
  const m = k.mesh;
  for (const s of [-1, 1]) {
    m.at(s * 0.127, 0, 0, () => m.use(S.tin).cyl(0.024, 0.16, { seg: 6 }));
    k.art.padRound(s * 0.127, 0, 0.07, { hole: 0.03 });
  }
  m.at(0, 0.12, 0, () => m.use({ color, rough: 0.3, metal: 0, bump: 0.12, pattern: 'smooth' }).pillow(0.5, 0.52, 0.2, { rc: 0.09, rt: 0.09, rb: 0.09, seg: k.fine ? 5 : 3, closed: true }));
  k.art.rectLine(0, 0, 0.6, 0.28, 0.016);
  k.solid(0.5, 0.2, 0.62, { cap: false });
}

/** Stecker der Frontleitungen: verdrillte Paare in den üblichen Farben */
function frontPlugs(k: Kit) {
  const m = k.mesh, p = 0.254, names = ['TURBO', 'RESET', 'SPKR'];
  const pairs = [[0xe0a020, 0xe8e6df], [0x2f7fd0, 0xe8e6df], [0xc23a2e, 0x1c1c1c]] as const;
  pairs.forEach(([a, b], i) => {
    const x = (i - 1) * p * 2.3, face = k.labels.add(120, 60, (g, w, h) => {
      g.fillStyle = 'rgba(240,240,236,0.95)';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = `700 ${h * 0.42}px "Arial Narrow", Arial, sans-serif`;
      g.fillText(names[i], w / 2, h / 2, w * 0.92);
    });
    m.at(x, 0.27, 0.127, () => m.use(S.plasticBlack).box(p * 2 - 0.01, 0.95, p - 0.01, { bevel: 0.02, front: face }));
    // verdrillt bis zur Kante, dann am Blech entlang nach vorn
    const n = k.fine ? 40 : 20, base = smoothPath([v3(x, 1.2, 0.13), v3(x + 0.1, 1.6, 0.3), v3(x + 0.6, 1.0, 1.0), v3(x + 1.4, -0.02, 1.35 + i * 0.09), v3(x + 3.2, -0.02, 1.5 + i * 0.1), v3(18, -0.02, 1.52 + i * 0.1)], n);
    [a, b].forEach((c, s) => {
      const path = base.map((q, j) => {
        const t = (j / n) * TAU * 9 + s * Math.PI, r = Math.min(1, j / 4) * 0.055;
        return v3(q.x, q.y + 0.05 + Math.cos(t) * r, q.z + Math.sin(t) * r);
      });
      m.use(wire(c)).tube(path, 0.045, k.fine ? 6 : 4, { caps: false });
    });
  });
  k.solid(1.9, 0.6, 1.25, { cap: false });
}

/** Leiterbahnen: lange parallele Busse mit schrägen Ecken, wie es das Layoutprogramm von 1995 machte */
function route(k: Kit) {
  const { art } = k, rows = (z0: number, z1: number, x0: number, n: number, pitch: number, w: number, skip = 0) => {
    for (let i = 0; i < n; i++) if (!skip || i % skip) art.trace([[x0 + i * pitch, z0], [x0 + i * pitch, z1]], w);
  };
  // Der Bus läuft quer unter allen Steckplätzen durch, Kontakt für Kontakt
  rows(ISA.z[0] + 0.5, ISA.z[2] - 0.5, ISA.x - 6.485, 31, 0.254, 0.034, 9);
  rows(ISA.z[0] + 0.5, ISA.z[2] - 0.5, ISA.x - 6.358, 31, 0.254, 0.034, 5);
  rows(ISA.z[0] + 0.5, ISA.z[2] - 0.5, ISA.x + 2.316, 18, 0.254, 0.034, 7);
  rows(ISA.z[0] + 0.5, ISA.z[2] - 0.5, ISA.x + 2.443, 18, 0.254, 0.034, 4);
  rows(PCI.z[0] + 0.45, PCI.z[2] - 0.45, PCI.x - 3.895, 46, 0.127, 0.03, 8);
  rows(PCI.z[0] + 0.45, PCI.z[2] - 0.45, PCI.x + 3.012, 10, 0.127, 0.03, 6);
  for (let i = 0; i < 31; i++) for (const z of ISA.z) for (const s of [-1, 1]) art.padRound(ISA.x - 6.485 + i * 0.254 + (s > 0 ? 0.127 : 0), z + s * 0.5, 0.055, { hole: 0.024 });
  for (let i = 0; i < 18; i++) for (const z of ISA.z) for (const s of [-1, 1]) art.padRound(ISA.x + 2.316 + i * 0.254 + (s > 0 ? 0.127 : 0), z + s * 0.5, 0.055, { hole: 0.024 });
  // Chipsatz zu Speicher, Prozessor und Steckplätzen
  const b = (pts: readonly P2[], n: number, ends: '' | 'a' | 'b' | 'ab' = 'b') => art.bus(pts, n, { ...LINE, ends, stagger: 0.12 });
  b([[-7.6, -3.75], [-7.6, -4.2], [-7.0, -4.45], [-2.0, -4.45]], 5, '');
  b([[-8.3, -3.6], [-8.3, -4.55]], 14, 'b');
  b([[-6.9, -3.6], [-6.9, -4.55]], 14, 'b');
  b([[-6.1, -2.6], [-5.7, -2.6], [-5.0, -2.35], [-4.0, -0.95], [-3.4, -0.75]], 9, 'b');
  b([[-6.1, -1.4], [-5.8, -1.4], [-4.2, 0.4], [-3.7, 0.4]], 12, 'b');
  b([[-7.6, -0.6], [-7.6, 0.2], [-7.9, 0.5], [-7.9, 0.95]], 18, '');
  b([[-9.1, -2.5], [-11.1, -2.5]], 16, '');
  b([[-9.1, -1.2], [-9.6, -1.2], [-10.3, -0.5], [-11.0, -0.9]], 7, 'a');
  b([[-12.6, -0.5], [-12.6, 0.2], [-12.2, 0.55], [-12.2, 0.95]], 20, '');
  b([[-14.0, -1.4], [-15.2, -1.4], [-15.7, -0.9], [-15.7, 2.6], [-15.4, 5.6], [-15.0, 6.5], [-15.0, 7.3]], 12, '');
  b([[-14.0, -2.5], [-15.6, -2.5], [-16.3, -1.8], [-16.3, -1.35]], 8, 'b');
  b([[-13.3, -3.3], [-13.3, -3.9]], 9, 'b');
  // vom Prozessor nach unten zum Laufwerksanschluss, vom Floppy-Anschluss nach links
  b([[-4.3, 1.0], [-4.9, 1.6], [-4.9, 4.6], [-3.9, 5.6], [-3.0, 5.6], [-2.6, 6.1], [-2.6, 6.5]], 11, 'a');
  b([[-6.9, 6.9], [-4.5, 6.9], [-3.8, 7.6], [-3.8, 11.2], [-3.2, 11.9]], 10, 'ab');
  b([[0.55, -4.4], [0.1, -4.4], [-0.2, -4.1], [-0.2, -3.3], [-0.9, -2.7], [-2.0, -2.7], [-2.4, -3.1], [-6.0, -3.1]], 8, 'b');
  b([[-15.9, 1.0], [-16.6, 1.7], [-18.3, 1.7], [-18.7, 2.1], [-18.7, 6.6], [-18.6, 11.4], [-18.0, 12.5], [-4.0, 12.5]], 6, 'ab');
  b([[-17.9, 5.2], [-17.9, 3.9], [-17.6, 3.3]], 7, 'b');
  // breite Stromzüge rund um die Regler
  for (const [pts, w] of [
    [[[-12.4, -6.95], [-11.7, -6.3], [-11.7, -4.9], [-10.9, -4.1], [-10.0, -4.1]], 0.32], [[[-15.6, -7.2], [-15.6, -6.3], [-16.1, -5.8], [-17.0, -5.8]], 0.26],
    [[[-4.6, -1.3], [-4.6, -0.7], [-0.4, -0.7], [-0.4, -1.4]], 0.24], [[[2.1, -7.4], [2.1, 6.0], [1.6, 6.5]], 0.22], [[[-19.3, -5.2], [-19.3, 12.2]], 0.16],
  ] as [P2[], number][]) art.trace(pts, w, 0.05);
  // Kontakte zum Prozessorsockel
  for (let i = 0; i < 19; i++) for (const [x, z] of [[CPU.x - 2.72, CPU.z - 2.2 + i * 0.254], [CPU.x + 2.72, CPU.z - 2.2 + i * 0.254]] as const) art.via(x, z, VIA);
}
