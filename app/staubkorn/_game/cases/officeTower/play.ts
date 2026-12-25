import * as THREE from 'three';
import { BoardArt } from '../../build/boardArt';
import { Kit, v3 } from '../../build/kit';
import type { LabelAtlas } from '../../build/labelAtlas';
import { type P2, roundRect } from '../../build/meshBuilder';
import { dockStation } from '../../build/parts/dock';
import * as drives from '../../build/parts/drives';
import { bandAlong, idc, ribbon } from '../../build/parts/ribbon';
import { pad } from '../../build/parts/rope';
import { molex, resistors, socketCpu } from '../../build/parts/retro';
import * as smd from '../../build/parts/smd';
import { Populator } from '../../build/populate';
import { glow, S, segment } from '../../build/surfaces';
import type { Quality } from '../../config/quality';
import { makeRng, smoothstep } from '../../core/math';
import { Heightfield, type Rect } from '../../world/heightfield';
import type { CaseContent, CaseMesh } from '../caseTypes';
import { buildBoard, IDE_AT } from './board';
import { BEIGE, BOARD, CPU, DISK, FAN, FLOOR, FLOPPY, MAP, PANEL, RAIL, RAMP, REGION, SHEET, SHEET_EDGE, SLOT, START, STRIP_X, TURBO, VEIL, ZONE } from './plan';

/** Mitte des Diskettenlaufwerks auf der Karte */
export const DRIVE_AT = { x: 11.7, z: 20.3 } as const;
/** Seilstation am Kabel: unten neben dem Anschluss, oben auf der Platine des Laufwerks */
export const ROPE = { a: { x: 1.55, z: -1.85 }, b: { x: 6.05, z: 17.35 } } as const;
export const DOCK_AT = { x: 3.62, z: 12.98 } as const;

type Ground = Pick<CaseContent, 'dock' | 'spots' | 'field' | 'colliders'> & { meshes: CaseMesh[] };

const plane = (r: Rect, y: number, z = 0) =>
  new THREE.PlaneGeometry(r.x1 - r.x0, r.z1 - r.z0).rotateX(-Math.PI / 2).translate((r.x0 + r.x1) / 2, y, (r.z0 + r.z1) / 2 + z);
const around = (x: number, z: number, w: number, d: number): Rect => ({ x0: x - w / 2, z0: z - d / 2, x1: x + w / 2, z1: z + d / 2 });

/** Alles, worauf der Roboter fährt: Seitenblech mit Platine, Festplatte und oben das Diskettenlaufwerk */
export function buildGround(q: Quality, labels: LabelAtlas, anisotropy: number, seed: number): Ground {
  const meshes: CaseMesh[] = [], field = new Heightfield(MAP, 0.04), low = q.name === 'low';
  const green = { maskOverCopper: 0x2f8a4c, maskOverGlass: 0x0f4427 }, scale = low ? 0.62 : 1;
  const flat = (name: string, art: BoardArt, y: number, z: number, n: number) =>
    meshes.push({ name, geo: plane(art.rect, y, z), kind: 'pcb', cast: false, board: { art: art.build(anisotropy, seed + n), matrix: new THREE.Matrix4(), set: false } });

  // ---- Boden: Blech, Hauptplatine, Festplatte ------------------------------------
  const boardRect: Rect = { x0: BOARD.x0, z0: BOARD.z0, x1: BOARD.x1, z1: BOARD.z1 };
  const a = new Kit(new BoardArt(boardRect, low ? 1536 : q.name === 'mid' ? 2048 : 3072, green), labels, q, makeRng(seed));
  a.on({ y: 0, z: 0 }, BOARD.y, () => buildBoard(a));
  a.solid(BOARD.x1 - BOARD.x0, BOARD.z1 - BOARD.z0, BOARD.y, { x: (BOARD.x0 + BOARD.x1) / 2, z: (BOARD.z0 + BOARD.z1) / 2, cap: false });
  const dock = sheetMetal(a);
  tray(a);
  disk(a);
  // Prozessor und Kühler liegen über der Reichweite der Düse: Kulisse, die der eigene Lüfter freibläst
  const c = new Kit(a.art, labels, q, makeRng(seed + 1));
  c.mesh.veil = VEIL.cpu;
  c.on({ y: 0, z: 0 }, BOARD.y, () => c.place(CPU.x, CPU.z, 0, () => {
    socketCpu(c, REGION.cpu);
    c.spot({ id: 'cpu', y: 3, r: 3, slots: [SLOT.cpu, SLOT.crt + 1], power: 1, color: 0x8dffb0, region: REGION.cpu });
  }));
  meshes.push({ name: 'Prozessor', geo: c.mesh.build(), kind: 'set', cast: true });
  meshes.push({ name: 'Boden', geo: a.mesh.build(), kind: 'part', cast: true });
  flat('Hauptplatine', a.art, BOARD.y, 0, 2);

  const dl = drives.DISK_LABEL, dx = (DISK.x0 + DISK.x1) / 2, dz = (DISK.z0 + DISK.z1) / 2;
  const plate = new BoardArt(around(dx + dl.x, dz + dl.z, dl.w, dl.d), Math.round(1024 * scale), { maskOverCopper: 0x1b1d22, maskOverGlass: 0xd9d8d0, paper: true });
  drives.hardDiskLabel(plate, dx + dl.x, dz + dl.z, dl.w, dl.d);
  flat('Typenschild', plate, DISK.top + 0.006, 0, 3);

  // ---- Platine der Blende ------------------------------------------------------------
  const p = new Kit(new BoardArt(around(PANEL.x, PANEL.z, PANEL.w, PANEL.d), Math.round(768 * scale), { maskOverCopper: 0xb78a4a, maskOverGlass: 0x9a6f38 }), labels, q, makeRng(seed + 5));
  p.on({ y: 0, z: 0 }, PANEL.y, () => frontPanel(p));
  p.solid(PANEL.w, PANEL.d, PANEL.y, { x: PANEL.x, z: PANEL.z, cap: false, region: REGION.panel });
  meshes.push({ name: 'Blendenteile', geo: p.mesh.build(), kind: 'part', cast: true });
  flat('Blendenplatine', p.art, PANEL.y, 0, 4);

  // ---- Diskettenlaufwerk ---------------------------------------------------------------
  const F = drives.FLOPPY_SIZE, { x: fx, z: fz } = DRIVE_AT;
  const rear = around(fx + (F.pcb.x0 + F.pcb.x1) / 2, fz, F.pcb.x1 - F.pcb.x0, F.pcb.d);
  const d = new Kit(new BoardArt(rear, Math.round(640 * scale), green), labels, q, makeRng(seed + 7));
  d.on(FLOPPY, 0, () => d.place(fx, fz, 0, () => drives.floppyDrive(d, SLOT.floppy)));
  d.on(FLOPPY, F.top, () => {
    d.place(ROPE.b.x, ROPE.b.z, 0, () => pad(d));
    floppyBoard(d, fx, fz);
  });
  d.solid(F.w, F.d, F.top, { x: fx, z: fz, cap: false });
  d.spot({ id: 'floppy', x: fx + 3, z: fz, y: 1, r: 3, slots: [SLOT.floppy, SLOT.crt + 5], power: 1, color: 0xa8ff7a });
  meshes.push({ name: 'Diskettenlaufwerk', geo: d.mesh.build(), kind: 'part', cast: true });
  flat('Laufwerksplatine', d.art, FLOPPY.y + F.top, FLOPPY.z, 5);
  const L = F.label, sheet = new BoardArt(around(fx + (L.x0 + L.x1) / 2, fz, L.x1 - L.x0, L.d), Math.round(768 * scale), { maskOverCopper: 0x24387e, maskOverGlass: 0xe2dfd2, paper: true });
  drives.diskLabel(sheet, fx, fz);
  flat('Aufkleber', sheet, FLOPPY.y + F.top + 0.004, FLOPPY.z, 6);

  // ---- Höhenkarte ----------------------------------------------------------------------
  const colliders = [...a.colliders, ...c.colliders, ...p.colliders, ...d.colliders];
  for (const o of colliders) field.stamp(o);
  const cpu = around(CPU.x, CPU.z, CPU.w + 2.2, CPU.d + 2.2), disks = { ...DISK, x0: RAMP.x0 };
  field.each(FLOOR.rect, (k, x, z) => {
    field.zone[k] = x > RAIL.x && z < 2.95 ? ZONE.front : x > disks.x0 && z > DISK.z0 && z < DISK.z1 && field.h[k] > 0.3 ? ZONE.disk : ZONE.board;
    if (!field.region[k] && field.h[k] < 0.5) {
      if (x > cpu.x0 && x < cpu.x1 && z > cpu.z0 && z < cpu.z1) field.region[k] = REGION.cpu;
      if (x > STRIP_X && z < 2.7 && field.h[k] < 0.05) field.region[k] = REGION.strip;
    }
    // Vor dem Lüfter, an den Wänden, zwischen den Karten und rund um den Start liegt es dick
    field.drift[k] = 0.55 * smoothstep(8, 17, x) * smoothstep(4, 2, z) + 0.35 * smoothstep(-18.4, -19.8, x) + 0.45 * smoothstep(12.5, 13.2, z) * smoothstep(2.6, 0, x) + 0.6 * smoothstep(6.5, 3, Math.hypot(x - START.x, z - START.z)) + 0.2 * smoothstep(-8, -9, z);
  });
  field.each({ x0: MAP.x0, z0: FLOOR.rect.z1, x1: MAP.x1, z1: MAP.z1 }, (k, x, z) => {
    const r = FLOPPY.rect;
    if (x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1) {
      field.zone[k] = ZONE.floppy;
      // Im Laufwerk staubt es durch den Schlitz herein
      field.dusty[k] *= 0.85;
      field.drift[k] = 0.4 * smoothstep(15, 18.4, x);
    } else {
      field.cliff[k] = 1;
      field.dusty[k] = 0;
    }
  });
  return { meshes, dock, spots: [...a.spots, ...c.spots, ...p.spots, ...d.spots], field, colliders };
}

/** Seitenblech mit Prägungen, Kante zum Frontbereich, Querstrebe, Depot */
function sheetMetal(k: Kit): CaseContent['dock'] {
  const m = k.mesh;
  const slits: P2[][] = [];
  for (let j = 0; j < 2; j++) for (let i = 0; i < 9; i++) slits.push(roundRect(0.3, 1.5, 0.15, 4, 9.2 + i * 0.62, -7.3 + j * 1.9));
  m.use(SHEET).extrude([[-20.5, -22.7], [20.4, -22.7], [20.4, 14.4], [-20.5, 14.4]], 0.16, { y: -0.16, bevel: 0.02, holes: slits });
  m.at(11.7, -0.5, -6.3, () => m.use({ ...S.icDark, color: 0x070708 }).box(6.4, 0.05, 4.4, { bevel: 0.01 }));
  // Sicken und Löcher
  for (const [x, z, w, d] of [[8.2, 2.05, 6.6, 0.36], [16.2, -7.2, 0.36, 2.6], [15.4, -7.2, 0.36, 2.6], [4.55, -3.6, 0.36, 3.0]] as const) m.at(x, 0, z, () => m.use(SHEET_EDGE).extrude(roundRect(w, d, 0.18, 6), 0.045, { bevel: 0.03 }));
  for (const [x, z] of [[4.6, -5.6], [4.6, -1.5], [16.9, -8.2], [-10, 13.6], [-2, 13.65], [-17.5, 13.6]] as const) m.at(x, 0, z, () => {
    m.use(SHEET_EDGE).lathe([[0.34, 0], [0.31, 0.03], [0.2, 0.03], [0.17, 0.005]], 20, { crease: 40 });
    m.use(S.icDark).cyl(0.175, 0.006, { seg: 16, bevel: 0.001 });
  });

  // Kante zwischen Platine und Front: umgelegtes Blech mit zwei Durchlässen
  const { x, w, h, gates } = RAIL, spans: [number, number][] = [[-9.1, gates[0][0]], [gates[0][1], gates[1][0]], [gates[1][1], 3.05]];
  for (const [z0, z1] of spans) {
    const L = z1 - z0, mid = (z0 + z1) / 2;
    m.at(x, 0, mid, () => {
      m.use(SHEET).box(0.1, h, L, { bevel: 0.03 });
      m.at(0.16, 0, 0, () => m.use(SHEET).box(0.42, 0.1, L, { y: h - 0.1, bevel: 0.045 }));
      m.at(0.34, h - 0.32, 0, () => m.use(SHEET_EDGE).box(0.09, 0.26, L - 0.04, { bevel: 0.03 }));
      const n = Math.max(1, Math.round(L / 1.9));
      for (let i = 0; i < n; i++) m.at(-0.05, h * 0.42, ((i + 0.5) / n - 0.5) * L, () => m.use(S.icDark).cyl(0.13, 0.012, { seg: 14, bevel: 0.002 }), 0, 0, Math.PI / 2);
    });
    k.solid(w, L, h, { x: x + 0.13, z: mid, round: 0.05 });
  }
  // Kantenschutz aus Gummi im Durchlass
  for (const [z0, z1] of gates) {
    m.at(x + 0.1, 0, (z0 + z1) / 2, () => {
      m.use(S.rubber).box(0.72, 0.07, z1 - z0 + 0.06, { bevel: 0.03 });
      for (const s of [-1, 1]) m.at(0, 0, (s * (z1 - z0)) / 2, () => m.use(S.rubber).box(0.56, h + 0.05, 0.12, { bevel: 0.045 }));
    });
    k.solid(0.7, z1 - z0, 0.08, { x: x + 0.1, z: (z0 + z1) / 2, cap: false });
  }
  // Käfig der Festplatte: zwei Wangen
  for (const z of [DISK.z0 - 0.22, DISK.z1 + 0.2]) {
    const from = z < DISK.z0 ? x : DISK.x0 - 0.2, L = 20 - from;
    m.at(from + L / 2, 0, z, () => {
      m.use(SHEET).box(L, 0.95, 0.1, { bevel: 0.03 });
      m.at(0, 0.89, (z < DISK.z0 ? -1 : 1) * 0.12, () => m.use(SHEET).box(L, 0.08, 0.32, { bevel: 0.035 }));
    });
    k.solid(L, 0.3, 0.97, { x: from + L / 2, z: z + (z < DISK.z0 ? -0.08 : 0.08), round: 0.04 });
  }
  // Querstrebe unter Netzteil und Laufwerken
  m.at(-9.5, 0, -9.2, () => {
    m.use(SHEET).box(21, 1.5, 0.1, { bevel: 0.03 });
    m.at(0, 1.42, -0.3, () => m.use(SHEET).box(21, 0.1, 0.7, { bevel: 0.04 }));
    for (let i = 0; i < 9; i++) m.at((i - 4) * 2.3, 0.72, 0.052, () => m.use(S.icDark).extrude(roundRect(1.3, 0.5, 0.25, 6), 0.012, { bevel: 0.003 }), 0, Math.PI / 2);
  });

  let dock!: CaseContent['dock'];
  k.place(DOCK_AT.x, DOCK_AT.z, Math.PI / 2, () => {
    dock = { ...dockStation(k, SLOT.dock), yaw: Math.PI / 2 };
  });
  k.on({ y: 0, z: 0 }, BOARD.y, () => k.place(ROPE.a.x, ROPE.a.z, 0, () => pad(k)));
  return dock;
}

/** Frontbereich: Stecker und Kabel, die beim Ausbau liegen geblieben sind */
function tray(k: Kit) {
  const m = k.mesh, fine = k.fine;
  // Laufwerksstecker, Leitung verschwindet über die Kante zum Netzteil
  k.place(7.0, -7.75, 0, () => {
    m.at(0, 0.02, 0, () => molex(m, [v3(0.72, 0.33, 0), v3(1.4, 0.32, 0.03), v3(2.4, 0.5, 0.15), v3(3.5, 1.5, 0.6), v3(4.6, 2.6, 1.2), v3(6.6, 4.4, 2.65), v3(9.4, 5.6, 4.85), v3(12.7, 6.2, 7.15)], fine, fine ? 26 : 14), Math.PI);
    k.solid(1.7, 2.2, 0.7, { cap: false });
    k.solid(2.3, 1.7, 0.45, { x: -1.9, cap: false });
  });
  // Lüfterfassung, siehe shell.ts
  k.solid(20 - FAN.x + 1.3, 8.1, 7, { x: (20 + FAN.x - 1.3) / 2, z: FAN.z, cap: false, dusty: 0.6 });
  // Flachband der Blendenplatine: läuft über den Boden, ist einmal umgelegt und steigt an der Front hoch
  const y = 0.05, z0 = PANEL.z - PANEL.d / 2 + 0.3;
  const run = (pts: THREE.Vector3[], side: THREE.Vector3, steps: number) => ribbon(m, bandAlong(pts, () => side, steps), 16, fine);
  run([v3(12.9, 0.72, z0 + 0.12), v3(12.9, 0.8, z0 - 0.25), v3(12.9, 0.3, z0 - 0.75), v3(12.9, y, z0 - 1.3), v3(12.9, y, z0 - 2.6), v3(12.9, y, -7.8)], v3(1, 0, 0), fine ? 26 : 14);
  run([v3(11.85, y + 0.09, -6.85), v3(14.5, y + 0.09, -6.85), v3(17.2, y + 0.06, -6.85), v3(18.9, 0.2, -6.85), v3(19.55, 1.2, -6.85), v3(19.75, 3.4, -6.85), v3(19.8, 9, -6.85)], v3(0, 0, 1), fine ? 26 : 14);
  k.solid(2.04, 4.9, 0.09, { x: 12.9, z: -5.3, cap: false });
  k.solid(6.6, 2.04, 0.12, { x: 15.2, z: -6.85, cap: false });
}

/** Festplatte mit Flachbandkabel: Das Kabel ist die Rampe hinauf */
function disk(k: Kit) {
  const m = k.mesh, fine = k.fine, W = DISK.x1 - DISK.x0, D = DISK.z1 - DISK.z0, H = DISK.top, cz = (DISK.z0 + DISK.z1) / 2;
  k.place((DISK.x0 + DISK.x1) / 2, cz, 0, () => {
    drives.hardDisk(k, W, D, H, REGION.hdd, SLOT.hdd);
    k.spot({ id: 'hdd', y: H + 0.2, r: 3, slots: [SLOT.hdd, SLOT.crt + 2], power: 1, color: 0xff8a5c, region: REGION.hdd });
  });
  drives.hardDiskBack(m, DISK.x0 - 0.3, RAMP.z, 5.15);
  // vom Pfostenstecker zum Boden, über die Rampe auf den Deckel, bis zum freien Stecker
  const y = BOARD.y + 0.05, z = RAMP.z, xs = IDE_AT.x;
  const path = [v3(xs - 0.32, BOARD.y + 1.2, z), v3(xs + 0.32, BOARD.y + 1.2, z), v3(xs + 1.1, 0.95, z), v3(xs + 2.0, 0.42, z), v3(0.5, y + 0.02, z), v3(1.5, y, z), v3(2.3, y + 0.02, z), v3(3.1, 0.62, z), v3(4.0, 1.36, z), v3(4.8, 2.0, z), v3(5.4, H + 0.05, z), v3(6.6, H + 0.05, z), v3(8.6, H + 0.05, z)];
  ribbon(m, bandAlong(path, () => v3(0, 0, 1), fine ? 64 : 32), 40, fine);
  m.at(8.45, H - 0.44, z, () => idc(m, 20), Math.PI / 2);
  k.solid(RAMP.w, 2.3, 0.4, { kind: 'ramp', x: xs + 1.6, z, y0: y + 0.05, y1: 1.24, rot: Math.PI / 2, cap: true, round: 0 });
  k.solid(RAMP.x0 - 0.3, RAMP.w, y + 0.045, { x: (RAMP.x0 + 0.35) / 2, z, cap: false });
  k.solid(RAMP.w, DISK.x0 - RAMP.x0 + 0.05, 0.4, { kind: 'ramp', x: (RAMP.x0 + DISK.x0) / 2, z, y0: y + 0.045, y1: H + 0.05, rot: -Math.PI / 2, cap: true, round: 0 });
  k.solid(0.6, 5.85, 2.55, { x: 8.45, z, cap: false, dusty: 0.6 });
  k.solid(3.18, RAMP.w, H + 0.05, { x: 6.92, z, cap: false, region: REGION.hdd });
  // Stromstecker an der Platte
  m.at(4.5, 0.5, 5.15, () => molex(m, [v3(0.72, 0.33, 0), v3(0.86, 0.42, 0.02), v3(1.02, 1.2, 0.1), v3(1.2, 2.6, 0.6), v3(1.7, 5.0, 3.05), v3(3.1, 7.5, 9.75), v3(6.5, 8.0, 15.75), v3(10.25, 7.2, 20.2)], fine, fine ? 30 : 16), Math.PI);
  k.solid(2.0, 2.2, 2.5, { x: 4.4, z: 5.15, cap: false });
}

/** Platine hinter der Blende: Anzeige, drei Leuchten, Turbotaste. Lag früher senkrecht, jetzt hängt sie am Kabel. */
function frontPanel(k: Kit) {
  const { mesh: m, art } = k, { x: cx, z: cz, w: W, d: D } = PANEL;
  art.noPour([[cx - W / 2, cz - D / 2], [cx + W / 2, cz - D / 2], [cx + W / 2, cz + D / 2], [cx - W / 2, cz + D / 2]]);
  m.at(cx, 0, cz, () => m.use({ ...S.fr4, color: 0x9c7a44 }).box(W, 0.094, D, { y: -0.096, bevel: 0.01 }));
  // Anzeige: zwei Ziffern hinter roter Scheibe
  k.place(cx - 1.75, cz + 0.45, 0, () => {
    m.use(S.plasticBlack).box(2.1, 0.42, 1.5, { bevel: 0.03 });
    m.use({ color: 0x1a0a0a, rough: 0.16, metal: 0, bump: 0.1, pattern: 'scratched' }).box(1.96, 0.012, 1.36, { y: 0.418, bevel: 0.004 });
    const seg = [[0, -0.42, 0.42, 0.09], [0.25, -0.21, 0.09, 0.36], [0.25, 0.21, 0.09, 0.36], [0, 0.42, 0.42, 0.09], [-0.25, 0.21, 0.09, 0.36], [-0.25, -0.21, 0.09, 0.36], [0, 0, 0.42, 0.09]] as const;
    for (let d = 0; d < 2; d++) seg.forEach(([x, z, w, h], s) => m.at((d - 0.5) * 0.92 + x - z * 0.12, 0, z, () => m.use(segment(SLOT.clock + d * 7 + s)).box(w, 0.006, h, { y: 0.428, bevel: 0.002 })));
    k.solid(2.1, 1.5, 0.43);
    art.text('MHz', 0, -0.98, 0.3, { weight: 800 });
    k.spot({ id: 'panel', y: 0.6, r: 1.6, slots: [SLOT.power, SLOT.crt + 3], power: 1, color: 0xff5a3a, region: REGION.panel });
  });
  // Leuchten: Strom, Turbo, Festplatte
  ([[SLOT.power, 0x7dff6a, 'NETZ'], [SLOT.turbo, 0xffd23f, 'TURBO'], [SLOT.hdd, 0xff5a3a, 'HDD']] as const).forEach(([slot, color, name], i) =>
    k.place(cx + 0.05 + i * 0.95, cz + 1.2, 0, () => {
      m.use(glow(color, slot, 2.6)).lathe([[0.17, 0.02], [0.17, 0.12], [0.15, 0.13], [0.15, 0.4], [0.12, 0.5], [0.06, 0.545], [0, 0.55]], k.fine ? 22 : 14, { crease: 40 });
      art.ring(0, 0, 0.23, 0.02);
      art.text(name, 0, -0.38, 0.17, { weight: 700 });
      for (const s of [-1, 1]) art.padRound(s * 0.127, 0, 0.07, { hole: 0.03 });
      k.disc(0.17, 0.52, { cap: false });
    }),
  );
  // Turbotaste: flache Kappe in einem Rahmen, der Roboter fährt einfach drüber
  const cap = k.labels.add(330, 200, (g, w, h) => {
    g.fillStyle = 'rgba(70,62,48,0.95)';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `800 ${h * 0.36}px "Helvetica Neue", Arial, sans-serif`;
    g.fillText('TURBO', w / 2, h * 0.52, w * 0.86);
  });
  k.place(TURBO.x, TURBO.z, 0, () => {
    m.use(S.plasticBlack).extrude(roundRect(1.95, 1.35, 0.16, 5), 0.05, { bevel: 0.02 });
    m.use({ ...BEIGE, color: 0xddd0ad }).extrude(roundRect(1.74, 1.14, 0.14, 5), 0.075, { y: 0.03, bevel: 0.035, top: { rect: cap, w: 1.74, d: 1.14 } });
    k.solid(1.95, 1.35, 0.1, { cap: false, region: REGION.panel });
  });
  // Steckerleiste für das Flachband, Knopfzelle, Widerstände
  k.place(12.9, cz - D / 2 + 0.42, 0, () => {
    m.use(S.plasticBlack).box(2.5, 0.5, 0.42, { bevel: 0.03 });
    k.solid(2.5, 0.5, 0.62, { cap: false });
  });
  k.place(cx - 2.2, cz - 1.2, 0, () => resistors(k, 5, 0.32));
  k.place(cx - 0.55, cz - 1.15, 0, () => smd.soic(k, 16, ['74LS47', 'KW9540'], { d: 0.6, h: 0.14 }));
  const b = (pts: readonly P2[], n: number) => art.bus(pts, n, { w: 0.045, gap: 0.05, ends: '' });
  b([[cx - 0.55, cz - 0.8], [cx - 0.55, cz - 0.55], [cx - 1.2, cz - 0.1]], 8);
  b([[cx + 0.05, cz + 1.0], [cx + 0.05, cz + 0.2], [cx + 0.5, cz - 0.3], [cx + 0.5, cz - 1.3], [cx + 0.9, cz - 1.5]], 4);
  b([[cx + 1.95, cz + 1.0], [cx + 1.95, cz + 0.5], [cx + 2.9, cz + 0.2], [cx + 2.9, cz - 1.6]], 3);
  art.text('KW-FP2 REV A', cx - W / 2 + 0.16, cz + D / 2 - 0.2, 0.16, { align: 'left', weight: 700 });
}

/** Elektronik des Diskettenlaufwerks */
function floppyBoard(k: Kit, cx: number, cz: number) {
  const { art, mesh: m } = k, F = drives.FLOPPY_SIZE, x0 = cx + F.pcb.x0, x1 = cx + F.pcb.x1, d = F.pcb.d / 2;
  art.noPour([[x0, cz - d], [x1, cz - d], [x1, cz + d], [x0, cz + d]]);
  const D = drives.FLOPPY_SIZE.motor;
  k.block(cx + D.x, cz + D.z, 2.3, 2.6);
  k.block(cx - 3.2, cz, 2.6, 2.3);
  k.block(ROPE.b.x, ROPE.b.z, 1.6, 1.6);
  k.place(cx - 3.55, cz - 2.75, 0, () => smd.lqfp(k, 1.2, 12, ['KW3711', 'FDD'], { h: 0.12, logo: 2 }));
  k.place(cx - 5.4, cz - 0.75, 0, () => smd.soic(k, 16, ['LB1813', '9545'], { d: 0.6, h: 0.11 }));
  k.place(cx - 3.5, cz + 3.9, 0, () => smd.soic(k, 14, ['HA134', '9602'], { d: 0.6, h: 0.11 }));
  k.place(cx - 6.55, cz + 4.0, 0, () => {
    m.use(S.plasticWhite).box(0.72, 0.55, 1.05, { bevel: 0.04 });
    k.solid(0.72, 1.05, 0.56);
  });
  const b = (pts: readonly P2[], n: number, ends: '' | 'a' | 'b' | 'ab' = 'b') => art.bus(pts, n, { w: 0.03, gap: 0.035, ends, via: { r: 0.045, hole: 0.02, open: true }, stagger: 0.12 });
  b([[x0 + 0.1, cz - 0.4], [x0 + 0.7, cz - 0.4], [x0 + 1.1, cz - 0.8]], 10, '');
  b([[cx - 4.2, cz - 2.75], [cx - 4.9, cz - 2.75], [cx - 5.4, cz - 2.2], [cx - 5.4, cz - 1.2]], 8, '');
  b([[cx - 3.5, cz - 3.4], [cx - 3.5, cz - 3.9], [cx - 4.0, cz - 4.4], [x0 + 0.3, cz - 4.4]], 9, 'b');
  b([[cx - 3.5, cz - 2.1], [cx - 3.5, cz - 1.4]], 9, 'b');
  b([[cx - 3.5, cz + 3.4], [cx - 3.5, cz + 2.6], [cx - 3.1, cz + 2.2], [cx - 3.1, cz + 1.3]], 6, 'b');
  b([[cx - 4.1, cz + 4.2], [cx - 5.4, cz + 4.2], [cx - 6.0, cz + 4.0]], 4, '');
  const p = new Populator(k);
  p.rows([[cx - 2.75, cz - 3.9, 0, 4, 'c', '0603'], [cx - 6.7, cz - 1.0, 0, 5, 'r', '0603'], [cx - 2.75, cz - 1.6, 0, 3, 'c', '0603'], [cx - 4.6, cz + 3.4, Math.PI / 2, 4, 'r', '0603']]);
  p.scatter({ x0: x0 + 0.3, z0: cz - d + 0.3, x1: x1 - 0.2, z1: cz + d - 0.3 }, k.fine ? 16 : 8, 10);
  art.text('KW-FD144', cx - 4.9, cz - 3.75, 0.2, { weight: 700 });
}
