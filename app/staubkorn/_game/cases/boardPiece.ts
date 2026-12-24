import * as THREE from 'three';
import type { Quality } from '../config/quality';
import { makeRng } from '../core/math';
import { BoardArt } from '../build/boardArt';
import { Kit } from '../build/kit';
import { drawGlyph, LabelAtlas } from '../build/labelAtlas';
import { MeshBuilder } from '../build/meshBuilder';
import * as cool from '../build/parts/cooling';
import * as con from '../build/parts/connectors';
import { dockStation } from '../build/parts/dock';
import { atx24 } from '../build/parts/power';
import * as smd from '../build/parts/smd';
import { S } from '../build/surfaces';
import { v3 } from '../build/kit';
import { Heightfield, type Rect } from '../world/heightfield';
import type { CaseContent } from './caseTypes';

/** Belegung von uPower */
const SLOT = { ring: 1, start: 2, reset: 3, audio: 4, post: 5, ram: 9, standby: 11, m2: 12, chip: 13, dock: 14, display: 16 } as const;

const RAM_X = [0.95, 1.93, 2.91, 3.89] as const, RAM_Z = -4.75;

/**
 * Etappe 1: die rechte untere Ecke eines ATX-Mainboards. Steckplätze kommen von
 * links ins Bild, in der Mitte der Chipsatz-Kühler, hinten Arbeitsspeicher,
 * rechts SATA und Netzteilstecker, vorne die Anschlüsse fürs Gehäuse.
 */
export function buildBoardPiece(q: Quality, maxAnisotropy: number, extraLabels: (labels: LabelAtlas) => void): CaseContent {
  const rect: Rect = { x0: -8.6, z0: -6.9, x1: 7.6, z1: 5.6 };
  const seed = 20240;
  const rng = makeRng(seed);
  const art = new BoardArt(rect, q.boardTexture, { maskOverCopper: 0x175a48, maskOverGlass: 0x072a23 });
  const labels = new LabelAtlas(q.labelTexture);
  const k = new Kit(art, labels, q, rng);

  const { fan, dock } = layoutParts(k);
  routeBoard(art);
  // Große Beschriftungen bleiben frei von Kleinteilen und Prüfpunkten
  for (const [x, z, w, d] of [[-6.6, -1.68, 2.4, 0.56], [-1.1, 4.1, 2.0, 0.34], [0.98, -3.8, 0.7, 0.22], [6.45, 3.62, 1.56, 0.48], [2.9, 2.98, 1.9, 0.2]] as const) k.block(x, z, w, d);
  populate(k);

  const field = new Heightfield(rect, 0.03);
  for (const c of k.colliders) field.stamp(c);

  // Platine: Oberseite mit Bild, Kanten aus Glasfaser
  const board = new THREE.PlaneGeometry(1, 1, 1, 1).rotateX(-Math.PI / 2);
  const bx0 = -17, bz0 = -20;
  board.scale(rect.x1 - bx0, 1, rect.z1 - bz0);
  board.translate((rect.x1 + bx0) / 2, 0, (rect.z1 + bz0) / 2);

  const m = k.mesh;
  m.at((rect.x1 + bx0) / 2, 0, (rect.z1 + bz0) / 2, () => m.use(S.fr4).box(rect.x1 - bx0, 0.155, rect.z1 - bz0, { y: -0.158, bevel: 0.006 }));

  const back = new MeshBuilder();
  buildBackdrop(back);

  // Der Rotor braucht sein Etikett, bevor der Atlas hochgeladen wird
  const rotor = cool.fanRotor(labels, fan.radius, 11, k.fine);
  extraLabels(labels);
  return {
    name: 'Mainboard-Ausschnitt',
    rect, field, colliders: k.colliders,
    art: art.build(maxAnisotropy, seed + 1),
    board,
    labels: labels.texture(maxAnisotropy),
    parts: m.build(),
    backdrop: back.build(),
    gobo: buildGobo(),
    fans: [{ spec: fan, rotor }],
    spots: k.spots,
    displaySlot: SLOT.display,
    finaleSlots: [SLOT.ram, SLOT.m2],
    always: [[SLOT.standby, 0.9], [SLOT.dock, 1]],
    rig: {
      keyDir: new THREE.Vector3(-0.7, 0.56, -0.5).normalize(),
      keyColor: new THREE.Color(1.0, 0.85, 0.66),
      keyIntensity: 9.6,
      keySoftness: 0.075,
      windowColor: new THREE.Color(0.86, 0.94, 1.0),
      windowPower: 13,
      lampColor: new THREE.Color(1.0, 0.62, 0.32),
      lampPower: 7,
      ambientTop: new THREE.Color(0.066, 0.094, 0.135),
      ambientSide: new THREE.Color(0.034, 0.047, 0.067),
      ambientFloor: new THREE.Color(0.022, 0.021, 0.02),
      envIntensity: 1,
    },
    grade: {
      exposure: 1.12,
      shadows: new THREE.Color(0.93, 0.99, 1.08),
      highlights: new THREE.Color(1.03, 1.0, 0.96),
      contrast: 1.16, saturation: 1.18, vignette: 0.75, bloom: 0.05, shafts: 0.0055,
    },
    start: { x: -2.2, z: 4.8, yaw: -0.85 },
    dock,
    bunnies: [
      [-0.15, 3.75, 0.3], [-3.0, 1.35, 0.42], [-7.55, 1.45, 0.52], [-4.35, 0.95, 0.27], [-7.75, -2.15, 0.4], [-2.85, -2.45, 0.33],
      [-0.05, -3.35, 0.46], [3.3, -3.35, 0.36], [5.98, -2.7, 0.33], [6.05, 1.6, 0.3], [3.9, 3.75, 0.38], [-6.6, 4.15, 0.34],
      [-0.2, 0.2, 0.25], [-3.05, -5.9, 0.44],
    ],
    seed,
  };
}

function layoutParts(k: Kit): { fan: cool.FanSpec; dock: CaseContent['dock'] } {
  // Steckplätze
  k.place(-3.5, -3.4, 0, () => con.pcieSlot(k, 13, 'PCIEX16_1'));
  k.place(-3.5, 2.7, 0, () => con.pcieSlot(k, 13, 'PCIEX16_2'));
  k.place(-5.65, -0.4, 0.5, () => con.coinCell(k));
  // Chipsatz-Kühler mit Lüfter
  let fan!: cool.FanSpec;
  k.place(2.9, -0.35, 0, () => {
    fan = cool.chipsetCooler(k, 1, SLOT.ring);
    k.spot({ id: 'LÜFTER', y: 0.95, r: 1.8, slots: [SLOT.ring], power: 1, color: 0x9fe4ff, region: 1 });
  });
  // SSD-Kühler
  k.place(-3.75, -5.35, 0, () => cool.ssdCooler(k, 12, 'KIESELWERK'));
  k.place(-3.15, -5.35, 0, () => {
    smd.led(k, SLOT.m2, 0xd8f2ff);
  });
  // Rechter Rand
  k.place(7.08, -1.55, Math.PI / 2, () => con.sataPort(k, 'SATA_1'));
  k.place(7.08, 0.35, Math.PI / 2, () => {
    con.sataPort(k, 'SATA_2');
    con.sataCable(k, 0xa3161a, -1.7, -0.6);
  });
  k.place(6.86, -5.95, 0, () => atx24(k));
  k.place(6.95, 4.93, 0, () => con.screw(k, 0.5));
  // Vorderkante
  // Abstand zum linken Rand: Was ihn berührt, setzt sich in der Höhenkarte nach außen fort
  k.place(-7.87, 5.08, 0, () => con.pinHeader(k, 5, 2, { skip: [7], name: 'AAFP' }));
  k.place(-4.62, 4.95, 0, () => con.debugDisplay(k, SLOT.display));
  k.place(-0.95, 5.06, 0, () => con.button(k, 'START', SLOT.start, 0xff5438, 'power'));
  k.place(0.3, 5.06, 0, () => con.button(k, 'RESET', SLOT.reset, 0xcfe8ff, 'reset'));
  k.place(1.75, 5.12, 0, () => con.fanHeader(k, 'CHA_FAN3', true));
  k.place(3.3, 5.1, 0, () => con.pinHeader(k, 5, 2, { skip: [4], name: 'USB_78' }));
  k.place(5.25, 5.1, 0, () => {
    con.pinHeader(k, 7, 2, { skip: [10], name: 'F_PANEL' });
    k.place(-0.635, 0.127, 0, () => con.dupont(k, [0xc23a2e, 0xe8e6df], 'POWER LED', v3(0.6, 0, 0)));
    k.place(-0.127, 0.127, 0, () => con.dupont(k, [0x2f7fd0, 0xe8e6df], 'POWER SW', v3(0.9, 0, 0)));
    k.place(0.508, -0.127, 0, () => con.dupont(k, [0xe0a020, 0x1c1c1c], 'HDD LED', v3(0.7, 0, 0)));
  });
  let dock!: CaseContent['dock'];
  // Dahinter bleibt eine Gasse frei, sonst wäre die Audio-Ecke nicht zu erreichen
  k.place(-2.8, 4.8, -Math.PI / 2, () => {
    dock = { ...dockStation(k, SLOT.dock), yaw: -Math.PI / 2 };
  });

  // Chips
  k.place(-1.15, 2.62, 0, () => smd.lqfp(k, 1.4, k.fine ? 25 : 17, ['KW6799E', 'SUPER I/O', '2347-A2'], { logo: 2, fan: 0.34 }));
  k.place(-1.05, 0.62, Math.PI / 2, () => {
    smd.soic(k, 8, ['25Q256', 'BIOS 1.4', '2412'], { d: 0.52, w: 0.52 });
    k.art.text('BIOS', -0.52, 0, 0.12, { rot: Math.PI / 2 });
  });
  k.place(-1.9, -1.35, 0, () => smd.crystal(k, '25.000'));
  k.place(-1.2, -2.55, 0, () => smd.lqfp(k, 0.7, k.fine ? 12 : 8, ['KLK-14', 'CLOCK'], { h: 0.11, fan: 0.22 }));
  k.place(-3.35, -0.35, 0, () => smd.qfn(k, 0.6, 0.6, 9, 9, ['NF22', 'KW·C'], { logo: 1 }));
  k.place(5.95, 3.05, 0, () => smd.soic(k, 14, ['LS07', '2351'], { pitch: 0.127 }));
  k.place(-7.35, -0.1, 0, () => smd.soic(k, 16, ['MUX 3412', 'KW 23/50'], { pitch: 0.065, d: 0.44, h: 0.11 }));

  // Ton: Abschirmblech, goldene Elkos, Leuchtlinie
  k.place(-7.85, 3.72, 0, () => con.shieldCan(k, 1.25, 1.05, 0.2, (g, w, h) => {
    g.fillStyle = g.strokeStyle = 'rgba(28,30,33,0.82)';
    drawGlyph(g, w * 0.5, h * 0.33, h * 0.16, 1);
    g.textAlign = 'center';
    g.font = `700 ${h * 0.17}px "Helvetica Neue", Arial, sans-serif`;
    g.fillText('REINKLANG', w / 2, h * 0.68);
    g.font = `500 ${h * 0.1}px "Helvetica Neue", Arial, sans-serif`;
    g.fillText('8-KANAL AUDIO', w / 2, h * 0.84);
  }));
  const capGold = { ...S.aluCan, color: 0xd9a63e, bump: 0.12, pattern: 'smooth' as const, rough: 0.32 };
  for (let i = 0; i < 3; i++) k.place(-6.9 + i * 0.62, 5.05, 0, () => smd.solidCap(k, 0.3, 0.72, ['100', '16V'], 'rgba(70,40,10,0.9)', capGold));
  for (let i = 0; i < 4; i++) {
    k.place(-8.3 + i * 0.9, 4.47, 0, () => {
      smd.led(k, SLOT.audio, 0xffb454, 2.4);
      if (i === 2) k.spot({ id: 'AUDIO', y: 0.08, r: 0.5, slots: [SLOT.audio], power: 1, color: 0xffb060 });
    });
  }

  // Spannungsversorgung hinten
  for (let i = 0; i < 2; i++) k.place(-1.9 + i * 1.3, -5.75, 0, () => smd.choke(k, 1.0, 0.84, 'R30'));
  for (let i = 0; i < 2; i++) k.place(-1.9 + i * 1.3, -4.75, Math.PI, () => smd.mosfet(k, 'NC52'));
  for (const [x, z] of [[-2.42, -3.62], [-1.62, -3.85]] as const) k.place(x, z, 0.4, () => smd.solidCap(k, 0.32, 0.86, ['271', '6.3V'], 'rgba(74,46,150,0.95)'));
  for (const z of [2.2, 2.62]) k.place(7.05, z, 0, () => smd.tantalum(k));
  k.place(-4.2, 1.75, -0.4, () => smd.solidCap(k, 0.32, 0.78, ['561', '6.3V'], 'rgba(74,46,150,0.95)'));
  k.place(-7.9, 1.5, 0.9, () => smd.solidCap(k, 0.32, 0.78, ['561', '6.3V'], 'rgba(74,46,150,0.95)'));

  // Arbeitsspeicher: das Modell gehört zum Hintergrund, im Weg steht er trotzdem
  for (const x of RAM_X) k.place(x, RAM_Z, 0, () => cool.ramSolid(k));

  // Diagnose-LEDs am Netzteilstecker
  const names = ['CPU', 'DRAM', 'VGA', 'BOOT'], cols = [0xff4a3a, 0xffc24a, 0xf4f6f8, 0x62e07a];
  for (let i = 0; i < 4; i++) {
    k.place(5.86, -4.62 + i * 0.27, 0, () => {
      smd.led(k, SLOT.post + i, cols[i]);
      k.art.text(names[i], -0.16, 0, 0.09, { align: 'right' });
      k.spot({ id: names[i], y: 0.08, r: 0.3, slots: [SLOT.post + i], power: 1, color: cols[i] });
    });
  }
  // Bereitschafts-LED: leuchtet von Anfang an schwach unter dem Staub
  k.place(4.62, 3.45, 0, () => {
    smd.led(k, SLOT.standby, 0x69d2ff);
    k.art.text('+5VSB', 0, 0.13, 0.08);
  });
  k.place(-2.45, 0.7, 0, () => {
    smd.led(k, SLOT.chip, 0x7dffb0);
    k.art.text('PWROK', 0, 0.13, 0.08);
    k.spot({ id: 'PWROK', y: 0.08, r: 0.4, slots: [SLOT.chip], power: 1, color: 0x7dffb0 });
  });
  return { fan, dock };
}

/** Leiterbahnen: Bündel zwischen Steckplätzen, Chipsatz und Anschlüssen */
function routeBoard(a: BoardArt) {
  const pairs = { w: 0.016, gap: 0.014, pair: 0.05 };
  // PCIe 1 → Chipsatz
  a.bus([[-3.0, -3.1], [-2.55, -3.1], [-1.95, -2.5], [-1.95, -2.05], [-1.4, -1.5], [0.6, -1.5]], 8, { ...pairs, ends: 'a' });
  a.bus([[-4.6, -2.72], [-3.4, -2.72], [-2.2, -1.55], [-2.2, -0.75], [-1.75, -0.3], [0.6, -0.3]], 10, { ...pairs, ends: 'a' });
  // PCIe 2 → Chipsatz
  a.bus([[-4.4, 2.05], [-3.2, 2.05], [-2.35, 1.2], [-2.05, 1.2], [-1.75, 0.95], [-1.75, 0.35], [-1.55, 0.15], [0.6, 0.15]], 6, { ...pairs, ends: 'a' });
  // M.2 → Chipsatz
  a.bus([[-3.2, -4.55], [-2.9, -4.25], [-0.6, -4.25], [0.35, -3.3], [0.35, -2.9], [0.95, -2.3], [0.95, -2.0]], 8, { ...pairs, ends: 'a' });
  // Arbeitsspeicher: Laufzeitausgleich
  for (let i = 0; i < 9; i++) {
    const x = 1.55 + i * 0.13;
    a.meander([x, -4.55], [x, -2.95], 0.045, 0.036, 0.013);
    a.trace([[x, -2.95], [x, -2.3]], 0.013, 0.014);
  }
  a.bus([[3.2, -4.6], [3.2, -3.9], [4.0, -3.1], [4.0, -2.3]], 12, { w: 0.014, gap: 0.016, ends: '' });
  // Chipsatz → SATA
  a.bus([[5.2, -1.9], [5.75, -1.9], [6.05, -1.6], [6.75, -1.6]], 4, { ...pairs });
  a.bus([[5.2, -1.1], [6.2, -1.1], [6.45, -1.35], [6.75, -1.35]], 4, { ...pairs });
  a.bus([[5.2, 0.05], [6.75, 0.05]], 4, { ...pairs });
  a.bus([[5.2, 0.75], [6.0, 0.75], [6.2, 0.55], [6.75, 0.55]], 4, { ...pairs });
  // Chipsatz → Frontanschlüsse
  a.bus([[2.6, 2.6], [2.6, 3.4], [3.05, 3.85], [3.05, 4.75]], 4, { ...pairs });
  a.bus([[4.2, 2.6], [4.2, 3.2], [4.95, 3.95], [4.95, 4.7]], 9, { w: 0.016, gap: 0.02 });
  a.bus([[1.35, 2.6], [1.35, 3.6], [0.95, 4.0], [0.3, 4.0], [0.1, 4.2], [0.1, 4.5]], 5, { w: 0.018, gap: 0.022 });
  // Super-I/O → Umgebung
  a.bus([[-0.2, 2.55], [0.6, 2.55]], 7, { w: 0.016, gap: 0.022, ends: 'a' });
  a.bus([[-1.35, 1.65], [-1.35, 1.35], [-1.12, 1.12], [-1.12, 0.98]], 4, { w: 0.016, gap: 0.03 });
  a.bus([[-2.1, 2.9], [-2.75, 2.9], [-3.05, 3.2], [-3.9, 3.2], [-4.62, 3.92], [-4.62, 4.45]], 7, { w: 0.016, gap: 0.022, ends: 'a' });
  // Rest: ruhige lange Linien
  a.bus([[-8.6, -2.35], [-6.9, -2.35], [-6.5, -1.95], [-4.1, -1.95], [-3.85, -1.7], [-3.85, -0.8], [-3.7, -0.65]], 6, { w: 0.016, gap: 0.026, ends: 'b' });
  a.bus([[-8.6, 1.95], [-5.2, 1.95], [-4.75, 1.5], [-4.75, 1.2], [-4.4, 0.85], [-3.75, 0.85], [-3.35, 0.45], [-3.35, 0.1]], 7, { w: 0.016, gap: 0.026 });
  a.bus([[-7.35, 0.35], [-7.35, 1.0], [-7.05, 1.3], [-5.9, 1.3], [-5.65, 1.55], [-5.3, 1.55]], 5, { w: 0.016, gap: 0.026, ends: 'b' });
  // Kupferflächen der Spannungsversorgung mit Trennfugen
  a.split([[-2.7, -6.9], [-2.7, -4.35], [2.2, -4.35], [2.2, -5.1], [5.1, -5.1], [5.1, -6.9]]);
  a.split([[5.55, 2.72], [7.6, 2.72]]);
  a.split([[-8.6, 3.12], [-5.63, 3.12], [-5.33, 3.42], [-5.33, 5.6]], 0.05);
  // Siebdruck
  a.text('KIESELWERK', -2.05, 4.1, 0.24, { weight: 800, align: 'left', spacing: 0.04 });
  a.text('KW-Z770 ATLAS', -7.26, -1.78, 0.2, { weight: 700, align: 'left', spacing: 0.02 });
  a.text('REV 1.02', -7.26, -1.52, 0.11, { align: 'left' });
  a.draw('silk', (g) => {
    g.translate(-7.56, -1.68);
    drawGlyph(g, 0, 0, 0.16, 3);
  });
  a.line([[-4.5, 5.5], [-4.5, 5.2]], 0.02);
  a.text('DDR5_A2', 0.72, -3.8, 0.12, { align: 'left' });
  a.text('CHIPSATZ-LÜFTER 40 MM', 2.9, 2.98, 0.1, { spacing: 0.03 });
  a.ring(-7.0, -2.75, 0.13);
  a.text('♻', -7.0, -2.75, 0.17);
  a.rectLine(6.45, 3.62, 1.5, 0.42, 0.012);
  a.text('SN 0047-2291-KW', 6.45, 3.62, 0.12);
}

/** Kleinteile: reihenweise gleiche Bauteile, wie sie ein Bestückungsautomat setzt */
function populate(k: Kit) {
  const { rng, art } = k;
  let c = 101, r = 201;
  type Kind = 'c' | 'r' | 'q';
  const row = (x: number, z: number, rot: number, n: number, kind: Kind, size: '0402' | '0603' | '0805') => {
    const w = { '0402': 0.095, '0603': 0.15, '0805': 0.2 }[size];
    const L = { '0402': 0.14, '0603': 0.21, '0805': 0.26 }[size];
    k.place(x, z, rot, () => {
      for (let i = 0; i < n; i++) {
        const zz = (i - (n - 1) / 2) * w;
        k.place(0, zz, 0, () => {
          if (kind === 'q') smd.sot23(k);
          else if (kind === 'c') smd.ceramic(k, size);
          else smd.resistor(k, size);
          if (rng.chance(0.62)) {
            const s = rng.chance(0.5) ? 1 : -1;
            const a = L / 2 + 0.02, b = rng.range(0.07, 0.17);
            art.trace([[s * a * 0.8, 0], [s * (a + b * 0.5), 0], [s * (a + b), rng.pick([-0.05, 0, 0.05])]], 0.02);
            art.via(s * (a + b), rng.pick([-0.05, 0, 0.05]), { r: 0.024 });
          }
        });
      }
      const name = kind === 'r' ? `R${r++}` : kind === 'q' ? `Q${r++}` : `C${c++}`;
      art.text(n > 1 ? `${name}-${n}` : name, 0, -(n * w) / 2 - 0.07, 0.066);
    });
  };
  // gezielt: Stützkondensatoren rund um die Chips
  for (const [x, z, rot, n, kind, size] of [
    [-2.35, 2.35, Math.PI / 2, 4, 'c', '0402'], [-0.05, 1.72, 0, 5, 'c', '0402'], [-2.3, 3.35, 0, 3, 'c', '0603'], [0.05, 3.25, 0, 4, 'r', '0402'],
    [-0.45, 0.35, 0, 3, 'r', '0603'], [-1.65, 0.95, 0, 2, 'c', '0603'], [-0.45, 1.05, Math.PI / 2, 3, 'c', '0402'],
    [-2.75, -1.0, 0, 2, 'c', '0402'], [-0.95, -0.95, Math.PI / 2, 3, 'c', '0603'], [-0.55, -2.0, 0, 4, 'c', '0402'], [-2.05, -2.1, 0, 3, 'r', '0402'],
    [-3.3, 0.35, Math.PI / 2, 4, 'c', '0402'], [-2.75, -0.35, 0, 3, 'c', '0402'], [-3.95, -0.3, 0, 3, 'r', '0402'],
    [-0.1, -4.35, Math.PI / 2, 5, 'c', '0805'], [0.28, -4.72, 0, 3, 'c', '0603'], [-2.55, -4.9, 0, 5, 'c', '0805'], [4.75, -5.6, 0, 5, 'c', '0805'],
    [6.05, -3.3, 0, 4, 'r', '0402'], [6.1, -0.45, 0, 4, 'c', '0402'], [6.35, 1.55, Math.PI / 2, 4, 'c', '0402'], [5.05, 3.35, Math.PI / 2, 2, 'q', '0603'],
    [2.05, 3.45, 0, 3, 'c', '0603'], [3.75, 3.35, Math.PI / 2, 5, 'r', '0402'], [2.6, 4.3, 0, 3, 'r', '0603'], [4.1, 4.55, Math.PI / 2, 3, 'c', '0402'],
    [-7.35, 0.55, Math.PI / 2, 5, 'c', '0402'], [-8.05, -0.15, 0, 4, 'r', '0402'], [-6.75, -2.0, Math.PI / 2, 3, 'c', '0603'], [-4.6, -2.3, 0, 3, 'c', '0402'],
    [-6.7, 4.0, Math.PI / 2, 4, 'r', '0402'], [-5.85, 3.6, Math.PI / 2, 3, 'c', '0603'], [-6.85, 3.45, 0, 4, 'c', '0402'], [-5.0, 3.8, 0, 3, 'c', '0603'],
    [-4.05, -4.05, Math.PI / 2, 4, 'c', '0603'], [-7.0, -4.02, Math.PI / 2, 4, 'c', '0402'], [4.7, -3.3, 0, 3, 'c', '0603'], [5.2, -2.85, 0, 2, 'q', '0603'],
  ] as const) row(x, z, rot, n, kind, size);
  // Rest verteilt, aber ausgerichtet
  const want = k.fine ? 62 : 40;
  let placed = 0;
  for (let i = 0; i < 1600 && placed < want; i++) {
    const x = Math.round(rng.range(-8.4, 7.4) / 0.05) * 0.05, z = Math.round(rng.range(-6.6, 5.4) / 0.05) * 0.05;
    const n = rng.int(1, 4);
    const size = rng.pick(['0402', '0402', '0603'] as const);
    if (!k.isFree(x, z, 0.16 + n * 0.055)) continue;
    row(x, z, rng.chance(0.5) ? 0 : Math.PI / 2, n, rng.pick(['c', 'c', 'r'] as const), size);
    placed++;
  }
  // Testpunkte
  for (let i = 0; i < 40; i++) {
    const x = rng.range(-8.3, 7.3), z = rng.range(-6.6, 5.3);
    if (k.isFree(x, z, 0.1)) {
      art.padRound(x, z, 0.045);
      art.text(`TP${i + 1}`, x, z + 0.1, 0.055);
    }
  }
}

/** Was man nur unscharf sieht: Arbeitsspeicher, Turmkühler, Gehäuseboden, Wände */
function buildBackdrop(m: MeshBuilder) {
  for (const x of RAM_X) cool.ramStick(m, x, RAM_Z, SLOT.ram);
  cool.towerCooler(m, -7.5, -17);
  cool.finBlock(m, -13.5, -13, 3, 9, 3.6, 7);
  for (let i = 0; i < 6; i++) m.at(-5.2 + i * 1.15, 0, -9.3, () => m.use(S.ferrite).box(1, 0.9, 1, { bevel: 0.08 }));
  for (let i = 0; i < 7; i++) m.at(-5.6 + i * 0.95, 0, -8.05, () => m.use(S.aluCan).cyl(0.38, 1.1, { seg: 18, bevel: 0.03 }));
  // Gehäuseboden aus lackiertem Stahl mit Lochreihen, Abstandsbolzen
  const wall = (x: number, y: number, z: number, w: number, h: number, d: number) => m.at(x, y, z, () => m.use(S.tray).box(w, h, d, { bevel: 0.05 }));
  wall(0, -1.0, -6, 60, 0.2, 46);
  for (const [x, z] of [[6.95, 4.93], [-9, 4.93]] as const) m.at(x, -0.82, z, () => m.use(S.copper).cyl(0.3, 0.66, { seg: 6, bevel: 0.03 }));
  wall(16.5, -1, -6, 0.3, 14, 46);
  wall(0, -1, -27, 60, 16, 0.4);
  for (let i = 0; i < 9; i++) m.at(16.2, 1 + i * 1.25, -4, () => m.use(S.icDark).box(0.2, 0.5, 9, { bevel: 0.1 }));
}

/**
 * Das Licht fällt durch das offene Gehäuse: ein Lüftergitter und breite Streben
 * liegen in etwa 5 cm Höhe zwischen Fenster und Platine.
 */
function buildGobo(): THREE.BufferGeometry {
  const m = new MeshBuilder();
  const H = 5.2;
  // Punkt auf der Platine → Punkt im Gitter (entgegen der Lichtrichtung)
  const over = (x: number, z: number) => [x - (0.7 / 0.56) * H, z - (0.5 / 0.56) * H] as const;
  const bar = (x: number, z: number, len: number, w: number, rot: number) => {
    const [a, b] = over(x, z);
    m.at(a, H, b, () => m.use(S.tray).box(len, 0.12, w), rot);
  };
  bar(-6.4, 0, 22, 1.5, 1.15);
  bar(1.2, -1, 22, 1.15, 1.15);
  bar(5.4, 0, 22, 1.3, 1.15);
  bar(0, -6.4, 24, 1.8, -0.42);
  bar(0, 7.0, 24, 1.6, -0.42);
  return m.build();
}
