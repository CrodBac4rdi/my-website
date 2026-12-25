import type * as THREE from 'three';
import { v3 } from '../../build/kit';
import { drawGlyph, type LabelAtlas } from '../../build/labelAtlas';
import { circle, MeshBuilder, type P2, roundRect, smoothPath, type Surface } from '../../build/meshBuilder';
import { facing, fanBlades, plainFan } from '../../build/parts/chassis';
import * as drives from '../../build/parts/drives';
import { fanGrille, psuBack, rearScrew, slotPlate, VOID } from '../../build/parts/rear';
import * as retro from '../../build/parts/retro';
import { bandAlong, idc, ribbon } from '../../build/parts/ribbon';
import { glow, S, wire } from '../../build/surfaces';
import { smoothstep, TAU } from '../../core/math';
import type { CaseFan, CaseMesh, CaseMover, V3 } from '../caseTypes';
import { FDC_AT } from './board';
import { dsub } from './cards';
import { BEIGE, BEIGE_OLD, BOARD, CAGE, CPU, FAN, FLOPPY, PSU, SHEET, SHEET_EDGE, SIMM, SLOT, SPEAKER, VEIL } from './plan';
import { DRIVE_AT } from './play';

/** Außenmaße des liegenden Gehäuses */
const OUT = { x0: -20.5, x1: 20.35, z0: -22.7, z1: 14.4, y1: 17.5 } as const;
/** Laufwerksschächte: Mitte in z */
const BAYS = [-20.1, -15.95, -11.8] as const;
const FLOPPY_Y = FLOPPY.y;

/** Weg des Flachbands vom Anschluss hinauf ins Laufwerk (Welt), links am Käfig vorbei; das Seil läuft oben über seinen Bogen */
export const RIBBON_UP: readonly V3[] = [
  [FDC_AT.x + 0.3, 1.3, FDC_AT.z], [FDC_AT.x - 0.35, 1.3, FDC_AT.z], [0.3, 1.75, -5.62], [0.05, 3.2, -5.7], [-0.75, 5.4, -6.5], [-1.45, 8.3, -9.2], [-1.55, 11.8, -13.2], [-1.35, 14.0, -15.6], [-0.7, 15.9, -16.35], [0.5, 17.2, -16.4], [2.2, 17.55, -16.4], [3.5, 17.0, -16.4], [4.25, FLOPPY_Y - 0.55, -16.4],
];
/** Unterwegs dreht es sich einmal, damit die breite Seite zum Betrachter zeigt */
const twist = (t: number, p: THREE.Vector3) => {
  const a = (t < 0.5 ? smoothstep(1.6, 5.2, p.y) : 1 + smoothstep(13.0, 16.4, p.y)) * (Math.PI / 2);
  return v3(Math.sin(a), 0, -Math.cos(a));
};

/** Gehäuse, Netzteil, Laufwerke, Lüfter und Blende: alles, was man sieht, aber nicht befährt */
export function buildShell(labels: LabelAtlas, fine: boolean): { meshes: CaseMesh[]; fans: CaseFan[]; movers: CaseMover[] } {
  const meshes: CaseMesh[] = [];
  const add = (name: string, m: MeshBuilder, cast = true) => meshes.push({ name, geo: m.build(), kind: 'set', cast });
  const group = (veil: number) => {
    const m = new MeshBuilder();
    m.veil = veil;
    return m;
  };

  const m = group(VEIL.case);
  frame(m, fine);
  rear(m, labels, fine);
  add('Gehäuse', m);
  const b = group(VEIL.out);
  bezel(b, labels, fine);
  add('Blende', b);

  const p = group(VEIL.psu);
  psu(p, labels);
  add('Netzteil', p);
  const c = group(VEIL.drives);
  cage(c, labels, fine);
  add('Laufwerkskäfig', c);

  // ---- Speicherriegel ---------------------------------------------------------------
  const r = group(VEIL.ram);
  for (const z of [SIMM.z[0], SIMM.z[1]]) r.at(SIMM.x, BOARD.y + 0.36, z, () => retro.simm(r, labels, fine));
  add('Speicher', r);

  // ---- Frontlüfter und Lautsprecher ----------------------------------------------------
  const f = group(VEIL.front);
  f.with(facing([FAN.x, FAN.y, FAN.z], [-1, 0, 0]), () => plainFan(f, labels, 8, 2.4, fine, ['LEISELUFT 80', 'DC 12V 0.18A']));
  for (const [i, col] of [0xc8362a, 0x1b1b1c].entries()) f.use(wire(col)).tube(smoothPath([v3(17.75, 1.6, 1.9 - i * 0.12), v3(17.2, 0.5, 2.0 - i * 0.14), v3(15.4, 0.08, 2.2 - i * 0.13), v3(9, 0.08, 2.36 - i * 0.13), v3(5.2, 0.08, 2.4 - i * 0.13), v3(4.4, 0.3, 2.42 - i * 0.12), v3(3.75, 1.02, 2.72 - i * 0.12), v3(3.2, 0.9, 3.4 - i * 0.12), v3(2.6, 0.24, 4.2), v3(2.1, 0.16, 4.3)], fine ? 40 : 20), 0.055, fine ? 6 : 4, { caps: false });
  speaker(f, fine);
  add('Frontlüfter', f);

  // ---- Kabel ----------------------------------------------------------------------------
  const k = group(VEIL.case), up = RIBBON_UP.map((q) => v3(...q));
  ribbon(k, bandAlong(up, twist, fine ? 84 : 42), 34, fine);
  k.at(4.3, FLOPPY_Y - 0.72, -16.4, () => idc(k, 17), Math.PI / 2, 0, -Math.PI / 2);
  // Strom für Disketten- und CD-Laufwerk
  [0xd8b32c, 0x1b1b1c, 0x1b1b1c, 0xc8362a].forEach((col, i) => {
    const o = i * 0.24, base = [v3(PSU.x1 - 0.1, 11.2 + o * 0.6, -17.6 + o), v3(-3.6, 12.6 + o * 0.4, -18.2 + o), v3(-1.2, 14.6, -19.8 + o), v3(1.4, 16.2 + o * 0.2, -20.8 + o), v3(3.6, 16.7, -20.9 + o * 0.6), v3(5.0, 16.75, -20.75 + o * 0.7)];
    k.use(wire(col)).tube(smoothPath(base, fine ? 26 : 14), 0.115, fine ? 8 : 6, { caps: false });
    k.use(wire(col)).tube(smoothPath([v3(PSU.x1 - 0.1, 9.4 + o * 0.5, -16.6 + o), v3(-3.2, 9.6 + o, -16.4 + o), v3(-0.8, 9.0 + o * 1.4, -15.6 + o * 0.6), v3(1.4, 8.6 + o * 1.6, -15.2)], fine ? 20 : 12), 0.115, fine ? 8 : 6, { caps: false });
  });
  // Stränge aus dem Netzteil zur Platine und nach vorn: ein Bündel mit Kabelbinder
  k.at(PSU.x1 + 0.02, 7.3, -17.3, () => k.use(S.rubber).cyl(1.9, 0.12, { seg: 24, bevel: 0.05 }), 0, 0, -Math.PI / 2);
  add('Kabel', k);

  // ---- Lüfterräder, Diskette, Schreibkopf --------------------------------------------------
  const F = drives.FLOPPY_SIZE, dz = DRIVE_AT.z + FLOPPY.z, blades = (veil: number) => fanBlades({ radius: FAN.r, blades: 7, lamp: null, fine, veil });
  const fans: CaseFan[] = [
    { id: 'cpu', rotor: retro.cpuRotor(labels, 2.26, fine), at: [CPU.x, BOARD.y + retro.CPU_FAN_Y, CPU.z + 0.24], axis: [0, 1, 0], radius: 2.26, speed: 26 },
    { id: 'front', rotor: blades(VEIL.front), at: [FAN.x, FAN.y, FAN.z], axis: [-1, 0, 0], radius: FAN.r, speed: 22 },
    { id: 'netzteil', rotor: blades(VEIL.out), at: [-20.0, (PSU.y0 + PSU.y1) / 2 - 2.6, (PSU.z0 + PSU.z1) / 2], axis: [-1, 0, 0], radius: FAN.r, speed: 22 },
    { id: 'diskette', rotor: drives.floppyDisc(VEIL.drives), at: [DRIVE_AT.x + F.hub, FLOPPY_Y + F.top - 0.06, dz], axis: [0, 1, 0], radius: 4.35, speed: 9, bare: true },
  ];
  const movers: CaseMover[] = [{ machine: 'floppy', geo: drives.floppyHead(fine, VEIL.drives), at: [DRIVE_AT.x + F.window.x1 - 0.45, FLOPPY_Y + F.top, dz], way: [-1.45, 0, 0] }];
  return { meshes, fans, movers };
}

/** Blechrahmen: Rückwand und Front in voller Höhe, vorn nur ein niedriger Rand, damit man hineinsieht */
function frame(m: MeshBuilder, fine: boolean) {
  const { x0, x1, z0, z1, y1 } = OUT, seg = fine ? 48 : 30;
  // Rückwand, lokal: x → −y, z → +z
  const psuHole: P2[] = [[-15.4, -22.2], [-0.9, -22.2], [-0.9, -14.0], [-15.4, -14.0]];
  const slots = SLOT_Z.map((z): P2[] => roundRect(10.4, 1.2, 0.1, 2, -6.3, z));
  m.with(facing([x0, 0, 0], [1, 0, 0]), () => m.use(SHEET).extrude([[-y1, z0], [0, z0], [0, z1], [-y1, z1]], 0.14, { bevel: 0.02, bottom: true, holes: [psuHole, ...slots, circle(0.92, 24, -1.05, -6.95)] }));
  // Falz oben an der Rückwand, Winkel über den Karten
  m.at(x0 + 0.5, y1 - 0.12, (z0 + z1) / 2, () => m.use(SHEET).box(1.1, 0.12, z1 - z0, { bevel: 0.04 }));
  // Rand zum Betrachter mit Zwickeln in den Ecken
  m.at((x0 + x1) / 2, 0, z1 - 0.06, () => {
    m.use(SHEET).box(x1 - x0, 2.1, 0.12, { bevel: 0.03 });
    m.at(0, 2.02, -0.22, () => m.use(SHEET).box(x1 - x0, 0.1, 0.5, { bevel: 0.04 }));
    for (let i = 0; i < 6; i++) m.at((i - 2.5) * 6.4, 1.05, 0.062, () => m.use(S.icDark).extrude(roundRect(2.6, 0.5, 0.25, 6), 0.01, { bevel: 0.003 }), 0, Math.PI / 2);
  });
  for (const s of [-1, 1]) m.with(facing([0, 0, z1 - 0.12], [0, 0, 1]), () => {
    const x = s < 0 ? x0 : x1, e = -s;
    m.use(SHEET).extrude([[x, -2.0], [x + e * 5.4, -2.0], [x + e * 1.4, -7.2], [x + e * 1.4, -y1], [x, -y1]], 0.12, { bevel: 0.025, bottom: true, holes: [circle(0.42, 20, x + e * 1.55, -3.6)] });
  });
  // frühere Oberseite: ebenfalls nur ein Rand, dahinter stehen Netzteil und Käfig
  m.at((x0 + x1) / 2, 0, z0 + 0.06, () => {
    m.use(SHEET).box(x1 - x0, 2.1, 0.12, { bevel: 0.03 });
    m.at(0, y1 - 1.6, 0, () => m.use(SHEET).box(x1 - x0, 1.6, 0.12, { bevel: 0.03 }));
  });
  // Front: Blech mit Öffnungen für Lüfter, Lautsprecher, Schächte und Luft
  const holes: P2[][] = [circle(FAN.r + 0.2, seg, -FAN.y, FAN.z)];
  for (const z of BAYS) holes.push(roundRect(14.0, 3.7, 0.2, 3, -7.6, z));
  holes.push(roundRect(1.3, 9.2, 0.2, 3, -16.55, FLOPPY.z + DRIVE_AT.z));
  // rechts und links vom Lautsprecher ist das Blech offen: Hier fällt das Licht in Streifen herein
  for (const z of [5.2, 11.4]) holes.push(roundRect(13.4, 4.2, 0.5, 5, -9.6, z));
  holes.push(roundRect(5.4, 6.4, 0.6, 5, -12.9, -1.2));
  m.with(facing([x1, 0, 0], [-1, 0, 0]), () => m.use(SHEET).extrude([[0, z0], [y1, z0], [y1, z1], [0, z1]].map(([y, z]): P2 => [y, z]), 0.14, { bevel: 0.02, bottom: true, holes: holes.map((h) => h.map(([y, z]): P2 => [-y, z])) }));
  m.at(x1 - 0.55, y1 - 0.12, (z0 + z1) / 2, () => m.use(SHEET).box(1.1, 0.12, z1 - z0, { bevel: 0.04 }));
}

/** Slotbleche: Mitten in z, von der früheren Oberseite nach unten */
const SLOT_Z = [1.75, 3.78, 5.81, 7.84, 9.87, 11.9] as const;

/** Rückseite von außen: Das sieht man nur auf der Werkbank */
function rear(m: MeshBuilder, labels: LabelAtlas, fine: boolean) {
  /** Lokal x nach rechts (Welt +z), z nach unten, +y nach außen */
  const on = (y: number, z: number, fn: () => void) => m.with(facing([OUT.x0, 0, 0], [-1, 0, 0]), () => m.at(y, 0, z, fn, -Math.PI / 2));
  const turned = (y: number, z: number, fn: () => void) => on(y, z, () => m.at(0, 0, 0, fn, Math.PI / 2));
  // Netzteil: liegt auf der Seite wie das ganze Gehäuse
  turned((PSU.y0 + PSU.y1) / 2, (PSU.z0 + PSU.z1) / 2, () => {
    psuBack(m, labels, 14.6, 8.4, fine, SHEET);
    m.at(-2.4, 0.13, 0, () => fanGrille(m, 3.75, 3.6, fine, SHEET_EDGE));
  });
  SLOT_Z.forEach((z, i) => turned(6.5, z, () => {
    if (i === 1 || i === 4) return;
    slotPlate(m, 11.4, 1.84, SHEET_EDGE, 'glatt');
    m.at(5.2, 0.1, 0, () => rearScrew(m, 0.32));
    if (i === 2) {
      m.at(-2.6, 0.1, 0, () => dsub({ mesh: m }, 2.6, 9, 0x1b1c1e));
      m.at(2.0, 0.1, 0, () => dsub({ mesh: m }, 4.6, 25, 0x1b1c1e));
    }
  }));
  // Tastaturbuchse
  on(1.05, -6.95, () => {
    m.use(S.plasticBlack).extrude(circle(0.86, 26), 0.08, { bevel: 0.02 });
    m.use(VOID).cyl(0.62, 0.09, { seg: 24, bevel: 0.004 });
    for (let i = 0; i < 5; i++) m.at(Math.cos(Math.PI * (0.12 + i * 0.19)) * 0.36, 0.08, Math.sin(Math.PI * (0.12 + i * 0.19)) * 0.36, () => m.use(S.tin).cyl(0.06, 0.02, { seg: 8, bevel: 0.004 }));
  });
  const plate = labels.add(300, 170, (g, w, h) => {
    g.fillStyle = 'rgba(232,228,212,0.98)';
    g.fillRect(0, 0, w, h);
    g.fillStyle = g.strokeStyle = '#1b1c1e';
    drawGlyph(g, w * 0.12, h * 0.24, h * 0.12, 3);
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.font = `800 ${h * 0.15}px "Helvetica Neue", Arial, sans-serif`;
    g.fillText('MODELL 586 PRO', w * 0.25, h * 0.24);
    g.font = `500 ${h * 0.095}px "Helvetica Neue", Arial, sans-serif`;
    g.fillText('230 V~  50 Hz  2.5 A', w * 0.06, h * 0.48);
    g.fillText('S/N 9611 0427', w * 0.06, h * 0.62);
    for (let i = 0, x = w * 0.06; x < w * 0.92; i++, x += 2 + ((i * 7) % 5)) g.fillRect(x, h * 0.73, 1 + ((i * 5) % 3), h * 0.19);
  });
  turned(8.6, -4.2, () => m.use(S.sticker).box(5.6, 0.02, 3.2, { bevel: 0.004, top: plate }));
}

/** Netzteil: Blechkasten mit Schlitzen und Typenschild */
function psu(m: MeshBuilder, labels: LabelAtlas) {
  const { x0, x1, y0, y1, z0, z1 } = PSU, W = x1 - x0, H = y1 - y0, D = z1 - z0, box: Surface = { ...SHEET, color: 0xacb0ae };
  m.at((x0 + x1) / 2, y0, (z0 + z1) / 2, () => m.use(box).box(W, H, D, { bevel: 0.07 }));
  // Schlitze zur Platine hin und an der Stirnseite
  m.with(facing([0, 0, z1], [0, 0, 1]), () => {
    for (let j = 0; j < 2; j++) for (let i = 0; i < 12; i++) m.at(x0 + 2.0 + i * 0.95, 0.002, -(y0 + 4.0 + j * 5.6), () => m.use(VOID).extrude(roundRect(0.34, 4.2, 0.17, 4), 0.012, { bevel: 0.003 }));
    for (const [x, y] of [[0.5, 0.5], [W - 0.5, 0.5], [0.5, H - 0.5], [W - 0.5, H - 0.5]] as const) m.at(x0 + x, 0, -(y0 + y), () => rearScrew(m, 0.24));
  });
  const sign = labels.add(720, 430, (g, w, h) => {
    g.fillStyle = 'rgba(236,232,214,1)';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = g.fillStyle = 'rgba(24,26,30,1)';
    g.lineWidth = h * 0.008;
    g.strokeRect(w * 0.02, h * 0.03, w * 0.96, h * 0.94);
    drawGlyph(g, w * 0.09, h * 0.16, h * 0.08, 4);
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.font = `800 ${h * 0.13}px "Helvetica Neue", Arial, sans-serif`;
    g.fillText('STROMQUELL', w * 0.17, h * 0.165, w * 0.52);
    g.textAlign = 'right';
    g.fillText('200 W', w * 0.95, h * 0.165, w * 0.2);
    g.font = `700 ${h * 0.058}px "Helvetica Neue", Arial, sans-serif`;
    const cols = ['+5 V', '+12 V', '−5 V', '−12 V', 'P.G.'], amps = ['20 A', '8 A', '0.5 A', '0.5 A', '+5 V'], inks = ['rgba(196,50,38,1)', 'rgba(206,164,32,1)', 'rgba(238,238,232,1)', 'rgba(44,90,170,1)', 'rgba(222,122,40,1)'];
    cols.forEach((t, i) => {
      const x = w * (0.05 + i * 0.182);
      g.strokeRect(x, h * 0.32, w * 0.172, h * 0.27);
      g.fillStyle = inks[i];
      g.fillRect(x + w * 0.006, h * 0.33, w * 0.16, h * 0.05);
      g.fillStyle = 'rgba(24,26,30,1)';
      g.textAlign = 'center';
      g.fillText(t, x + w * 0.086, h * 0.44);
      g.fillText(amps[i], x + w * 0.086, h * 0.53);
    });
    g.textAlign = 'left';
    g.fillText('EINGANG 230 V~ 50 Hz 2.5 A   AUSGANG MAX. 200 W', w * 0.05, h * 0.68, w * 0.9);
    g.fillStyle = 'rgba(206,164,32,1)';
    g.fillRect(w * 0.05, h * 0.76, w * 0.9, h * 0.16);
    g.fillStyle = 'rgba(24,26,30,1)';
    g.font = `800 ${h * 0.07}px "Helvetica Neue", Arial, sans-serif`;
    g.fillText('ACHTUNG  NICHT ÖFFNEN – GEFÄHRLICHE SPANNUNG', w * 0.07, h * 0.845, w * 0.86);
  });
  m.at((x0 + x1) / 2 + 0.6, y1, (z0 + z1) / 2, () => {
    m.use(S.sticker).box(9.6, 0.012, 5.7, { bevel: 0.003, top: sign });
    for (const [x, z] of [[-6.6, -3.7], [6.0, -3.7], [-6.6, 3.7], [6.0, 3.7]] as const) m.at(x - 0.3, 0, z, () => rearScrew(m, 0.26));
  });
  // Kabelbündel zur Platine: tritt hier aus
  m.at(-11.4, 6.3, z1 + 0.02, () => m.use(S.rubber).cyl(1.5, 0.14, { seg: 24, bevel: 0.05 }), 0, Math.PI / 2);
}

/** Käfig für drei große Schächte mit CD-ROM in der Mitte; obenauf sitzt das Diskettenlaufwerk */
function cage(m: MeshBuilder, labels: LabelAtlas, fine: boolean) {
  const { x0, x1, y0, y1, z0, z1 } = CAGE, L = x1 - x0;
  // Wange zum Frontbereich, lokal: x → x, z → −y
  const holes: P2[][] = [];
  for (const y of [2.2, 12.7]) for (let i = 0; i < 6; i++) holes.push(roundRect(1.7, 0.45, 0.22, 5, x0 + 2.4 + i * 2.9, -y));
  holes.push(roundRect(6.4, 6.4, 0.6, 5, x0 + 5, -7.5), roundRect(6.4, 6.4, 0.6, 5, x0 + 13.2, -7.5));
  for (const [z, open] of [[z1, true], [z0 + 0.1, false]] as const) m.with(facing([0, 0, z - 0.1], [0, 0, 1]), () => m.use(SHEET).extrude([[x0, -y0], [x1, -y0], [x1, -y1], [x0, -y1]], 0.1, { bevel: 0.02, bottom: true, holes: open ? holes : holes.slice(12) }));
  // Oberseite: zwei Holme, dazwischen offen
  for (const z of [z1 - 0.8, z0 + 0.8, -15.8]) m.at((x0 + x1) / 2, y1 - 0.1, z, () => m.use(SHEET).box(L, 0.1, z === -15.8 ? 1.1 : 1.6, { bevel: 0.03 }));
  for (const x of [x0 + 0.6, x1 - 0.6]) m.at(x, y1 - 0.1, (z0 + z1) / 2, () => m.use(SHEET).box(1.2, 0.1, z1 - z0, { bevel: 0.03 }));
  // Trennstege zwischen den Schächten
  for (const z of [-18.0, -13.85]) for (const y of [0.3, y1 - 0.8]) m.at((x0 + x1) / 2, y, z, () => m.use(SHEET).box(L, 0.5, 0.1, { bevel: 0.02 }));
  // CD-ROM
  const cd = labels.add(520, 330, (g, w, h) => {
    g.fillStyle = 'rgba(232,230,220,1)';
    g.fillRect(0, 0, w, h);
    g.fillStyle = g.strokeStyle = 'rgba(26,28,32,1)';
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.font = `800 ${h * 0.17}px "Helvetica Neue", Arial, sans-serif`;
    g.fillText('CD-ROM 8×', w * 0.06, h * 0.18);
    g.font = `600 ${h * 0.075}px "Helvetica Neue", Arial, sans-serif`;
    ['KIESELWERK  MODELL CR-583', 'KLASSE 1 LASERPRODUKT', 'NICHT IN DEN STRAHL BLICKEN', '+5 V 1.0 A   +12 V 1.2 A'].forEach((t, i) => g.fillText(t, w * 0.06, h * (0.4 + i * 0.13), w * 0.88));
  });
  m.at(10.6, 0.45, BAYS[1], () => {
    m.use({ ...SHEET, color: 0xb4b7b4 }).box(18.4, 14.5, 3.9, { bevel: 0.05 });
    m.at(3.2, 4.2, 1.951, () => m.use(S.sticker).box(5.2, 3.3, 0.012, { bevel: 0.003, front: cd }));
    m.at(-6.5, 1.2, 1.95, () => m.use(SHEET_EDGE).box(3.6, 12, 0.06, { bevel: 0.02 }));
    // Anschlüsse hinten
    m.at(-9.22, 7.2, 0, () => m.use(S.plasticBlack).box(0.3, 5.7, 0.8, { bevel: 0.03 }));
    m.at(-9.22, 1.2, 0, () => m.use(S.plasticWhite).box(0.3, 2.2, 1.0, { bevel: 0.05 }));
  });
  // dünnes Tonkabel zur Soundkarte
  for (const [i, c] of [0xe8e6df, 0xc23a2e, 0x1b1b1c].entries()) {
    const o = i * 0.12;
    m.use(wire(c)).tube(smoothPath([v3(1.3, 13.2 + o, -15.6), v3(-0.9, 12.9 + o, -14.6), v3(-3.5, 9.2, -11.9 + o), v3(-4.6, 6.4, -6.6 + o), v3(-5.3, 6.9, -0.4 + o), v3(-6.6, 9.3 + o, 2.6), v3(-7.2, 9.75, 5.2 + o), v3(-8.0, 9.6 + o, 7.6), v3(-8.7, 8.9 - o, 9.3)], fine ? 34 : 18), 0.055, fine ? 6 : 4, { caps: false });
  }
  // Träger, auf denen das Diskettenlaufwerk sitzt
  for (const z of [-20.6, -12.4]) m.at(11.7, y1 - 0.02, z, () => m.use(SHEET).box(14.2, FLOPPY_Y - 1.9 - y1 + 0.02, 0.8, { bevel: 0.03 }));
}

/** Kleiner Lautsprecher hinter der Front, Membran zeigt ins Gehäuse */
function speaker(m: MeshBuilder, fine: boolean) {
  const seg = fine ? 44 : 26;
  m.with(facing(SPEAKER, [-1, 0, 0]), () => {
    m.use(retro.TINPLATE).lathe([[2.85, 0], [2.85, 0.1], [2.6, 0.14], [2.45, 0.1]], seg, { crease: 30 });
    m.use({ color: 0x24221f, rough: 0.95, metal: 0, bump: 0.8, pattern: 'rubber' }).lathe([[2.46, 0.1], [2.3, 0.2], [2.12, 0.1], [0.75, -0.55], [0.7, -0.5]], seg, { crease: 40 });
    m.use({ color: 0x38342d, rough: 0.9, metal: 0, bump: 0.7, pattern: 'blasted' }).lathe([[0.75, -0.52], [0.6, -0.32], [0.3, -0.18], [0, -0.14]], seg, { crease: 60 });
    m.use(VOID).cyl(2.4, 0.02, { y: -0.6, seg });
    for (let i = 0; i < 4; i++) m.at(0, 0.05, 0, () => m.at(2.72, 0, 0, () => rearScrew(m, 0.2)), (i / 4) * TAU + 0.78);
  });
  for (const [i, c] of [0xc23a2e, 0x1c1c1c].entries()) m.use(wire(c)).tube(smoothPath([v3(19.5, 7.2, 9.8 + i * 0.2), v3(18.9, 5.2, 11.6 + i * 0.15), v3(18.8, 3.0, 12.9 + i * 0.1), v3(18.9, 0.6, 13.85 + i * 0.08), v3(18.2, 0.08, 13.85 + i * 0.1)], fine ? 22 : 12), 0.05, fine ? 6 : 4, { caps: false });
}

/** Beige Blende. Außenseite zeigt nach +x: links unten im Stehen ist hier vorn oben. */
function bezel(m: MeshBuilder, labels: LabelAtlas, fine: boolean) {
  const x0 = OUT.x1 + 0.02, T = 2.5, plate = 0.3, y0 = -0.75, y1 = 17.85, z0 = -23.1, z1 = 15.1, cy = (y0 + y1) / 2;
  const holes: P2[][] = [], floppyZ = FLOPPY.z + DRIVE_AT.z;
  for (const z of BAYS) holes.push(roundRect(14.9, 4.0, 0.12, 2, -7.7, z));
  holes.push(roundRect(1.1, 9.5, 0.12, 3, -(FLOPPY_Y + 0.02), floppyZ));
  // Lüftungsschlitze: lassen die Sonne in Streifen ins Gehäuse
  const vents: [number, number, number][] = [];
  for (let i = 0; i < 7; i++) vents.push([-4.9 + i * 1.24, 0.9, 9.0]);
  for (let i = 0; i < 8; i++) vents.push([3.9 + i * 1.24, 2.6, 15.8]);
  for (const [z, a, b] of vents) holes.push(roundRect(b - a, 0.76, 0.36, 5, -(a + b) / 2, z));
  const outline = roundRect(y1 - y0, z1 - z0, 0.9, 7, -cy, (z0 + z1) / 2);
  m.with(facing([x0, 0, 0], [1, 0, 0]), () => {
    // Schale wie beim Vorbild: dünne Front auf einem Rahmen, sonst käme durch die Schlitze kein Licht
    m.use(BEIGE).extrude(outline, T - plate, { bevel: 0.002, holes: [roundRect(y1 - y0 - 0.7, z1 - z0 - 0.7, 0.6, 5, -cy, (z0 + z1) / 2)], bottom: true, crease: 30 });
    m.use(BEIGE).extrude(outline, plate, { y: T - plate, bevel: 0.24, holes, bottom: true, crease: 30 });
    // Schattenfuge und Zierleiste
    m.use(BEIGE_OLD).extrude(roundRect(y1 - y0 - 1.2, 0.5, 0.2, 4, -cy, -8.55), 0.08, { y: T - 0.02, bevel: 0.03 });
  });
  /** Außenfläche: lokal x → −y, z → +z, y nach außen. Schrift steht für den aufrechten Tower. */
  const on = (y: number, z: number, h: number, fn: () => void) => m.with(facing([x0 + h, 0, 0], [1, 0, 0]), () => m.at(-y, 0, z, fn));
  // Leere Schächte: Kunststoffblenden, leicht verschieden vergilbt
  for (const [z, s] of [[BAYS[0], BEIGE], [BAYS[2], BEIGE_OLD]] as const) on(7.7, z, 1.6, () => {
    m.use(s).box(14.8, 0.8, 3.92, { bevel: 0.1 });
    m.at(0, 0.8, 1.3, () => m.use(s).box(13.6, 0.05, 0.12, { bevel: 0.02 }));
    m.at(0, 0.8, -1.3, () => m.use(s).box(13.6, 0.05, 0.12, { bevel: 0.02 }));
  });
  // CD-ROM
  const cd = labels.add(300, 90, (g, w, h) => {
    g.fillStyle = 'rgba(96,86,64,0.95)';
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.font = `800 ${h * 0.4}px "Helvetica Neue", Arial, sans-serif`;
    g.fillText('CD-ROM  8×', w * 0.04, h * 0.5);
  });
  on(7.7, BAYS[1], 1.5, () => {
    m.use(BEIGE).box(14.8, 1.1, 3.95, { bevel: 0.09 });
    m.at(0, 1.1, -0.62, () => m.use(BEIGE).box(13.4, 0.12, 1.9, { bevel: 0.05 }));
    m.at(0, 1.1, 0.42, () => m.use(VOID).box(13.5, 0.01, 0.07, { bevel: 0.002 }));
    m.at(-4.6, 1.22, -0.6, () => m.use(BEIGE).box(3.4, 0.004, 1.02, { bevel: 0.001, top: cd }));
    m.at(5.9, 1.08, 1.2, () => m.use(BEIGE_OLD).box(1.5, 0.22, 0.6, { bevel: 0.06 }));
    m.at(3.9, 1.09, 1.2, () => m.use(glow(0xffb03a, SLOT.power, 1.6)).box(0.42, 0.06, 0.2, { bevel: 0.02 }));
    m.at(-6.0, 1.09, 1.2, () => {
      m.use(BEIGE_OLD).lathe([[0.42, 0], [0.42, 0.06], [0.2, 0.06], [0.18, 0]], 22, { crease: 40 });
      m.use(VOID).cyl(0.19, 0.02, { seg: 16, bevel: 0.003 });
    });
    m.at(-4.4, 1.06, 1.2, () => m.use(BEIGE_OLD).cyl(0.45, 0.3, { seg: 24, bevel: 0.08 }));
  });
  // Diskettenschlitz hochkant neben den Schächten
  on(FLOPPY_Y + 0.02, floppyZ, 1.7, () => {
    m.use(BEIGE_OLD).box(1.04, 0.5, 9.44, { bevel: 0.05 });
    m.at(-0.12, 0.5, 0, () => m.use(VOID).box(0.36, 0.01, 9.0, { bevel: 0.002 }));
    m.at(0.3, 0.48, 3.7, () => m.use(BEIGE).box(0.34, 0.34, 1.3, { bevel: 0.05 }));
    m.at(0.3, 0.49, -3.9, () => m.use(glow(0x9dff6a, SLOT.floppy, 2)).box(0.16, 0.05, 0.4, { bevel: 0.02 }));
  });
  // Netzschalter, Reset, Turbo; daneben das leere Fenster der Anzeige
  on(14.4, -4.6, T, () => {
    m.use(BEIGE_OLD).box(3.0, 0.06, 3.0, { bevel: 0.03 });
    m.use(BEIGE).box(2.5, 0.7, 2.5, { bevel: 0.18 });
    m.at(0, 0.7, 0, () => m.use({ ...BEIGE, color: 0x8b7d5c }).lathe([[0.62, 0], [0.62, 0.012], [0.5, 0.012], [0.5, 0]], 28));
  });
  for (const z of [-1.6, 0.2]) on(14.4, z, T, () => m.use({ ...BEIGE, color: 0xb9a77a }).box(1.5, 0.34, 0.9, { bevel: 0.1 }));
  on(10.9, -4.6, T, () => {
    m.use(VOID).box(2.9, 0.012, 1.9, { bevel: 0.003 });
    m.use(BEIGE_OLD).extrude(roundRect(3.3, 2.3, 0.2, 4), 0.1, { bevel: 0.04, holes: [roundRect(2.8, 1.8, 0.1, 3)] });
  });
  // Typenschild
  const badge = labels.add(420, 130, (g, w, h) => {
    g.fillStyle = 'rgba(40,44,60,1)';
    g.fillRect(0, 0, w, h);
    g.fillStyle = g.strokeStyle = 'rgba(232,230,222,1)';
    drawGlyph(g, w * 0.12, h * 0.5, h * 0.28, 3);
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.font = `800 ${h * 0.46}px "Helvetica Neue", Arial, sans-serif`;
    g.fillText('KIESEL', w * 0.24, h * 0.36, w * 0.7);
    g.font = `600 ${h * 0.26}px "Helvetica Neue", Arial, sans-serif`;
    g.fillText('586 PRO  ·  133 MHz', w * 0.245, h * 0.74, w * 0.7);
  });
  on(12.6, 2.6, T, () => m.use({ ...S.aluCan, rough: 0.35 }).box(5.4, 0.08, 1.7, { bevel: 0.03, top: badge }));
  // Füße an der früheren Unterseite, Gummipuffer unter dem Seitenblech
  for (const x of [OUT.x0 + 1.9, OUT.x1 - 1.9]) m.with(facing([x, 3, OUT.z1], [0, 0, 1]), () => m.use(S.rubber).cyl(1.25, 0.9, { seg: fine ? 32 : 20, bevel: 0.2 }));
  for (const x of [-17.6, 17.6]) for (const z of [-19.6, 11.4]) m.at(x, -0.9, z, () => m.use(S.rubber).cyl(0.9, 0.76, { seg: 24, bevel: 0.12 }));
}
