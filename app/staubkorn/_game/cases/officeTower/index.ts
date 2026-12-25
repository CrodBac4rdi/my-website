import * as THREE from 'three';
import { LabelAtlas } from '../../build/labelAtlas';
import { MeshBuilder } from '../../build/meshBuilder';
import { crtMonitor } from '../../build/parts/crt';
import { treasure, type TreasureKind } from '../../build/parts/treasure';
import type { Quality } from '../../config/quality';
import { Levels } from '../../world/levels';
import type { Room, RoomBox } from '../../world/roomLight';
import type { AirTarget, Anchor, CaseContent, CaseMesh, Machine } from '../caseTypes';
import { buildCards } from './cards';
import { CAGE, CPU, DISK, FAN, FLOOR, FLOPPY, MAP, PANEL, PSU, RAIL, REGION, SLOT, SOUND, START, STRIP_X, TURBO, VEIL, VIDEO, ZONE } from './plan';
import { buildGround, DRIVE_AT, ROPE } from './play';
import { buildShell } from './shell';

/** Höhe der Matte unter dem Gehäuse */
const BENCH = -0.9;

function room(q: Quality): Room {
  const solids: RoomBox[] = [
    // Werkbank, Seitenblech, Ränder
    [[-25, -4, -26], [26, -0.9, 24]],
    [[-20.6, -0.3, -22.8], [20.5, 0.05, 14.5]],
    [[-20.8, -0.3, -22.8], [-20.2, 17.5, 14.5]],
    [[20.2, -0.8, -23.1], [23, 17.8, 15.1], 0.3],
    [[-20.5, 0, 14.1], [20.4, 2.1, 14.6]],
    [[-20.5, 0, -22.9], [20.4, 17.5, -22.5]],
    // Netzteil, Laufwerkskäfig, Festplatte, Karten, Kühler, Speicher, Lüfter
    [[PSU.x0, PSU.y0, PSU.z0], [PSU.x1, PSU.y1, PSU.z1]],
    [[CAGE.x0, CAGE.y0, CAGE.z0], [CAGE.x1, CAGE.y1, CAGE.z1]],
    [[DISK.x0, 0, DISK.z0], [DISK.x1, DISK.top - 0.1, DISK.z1]],
    [[SOUND.x0, SOUND.y0, SOUND.z - 0.3], [SOUND.x1, SOUND.y1, SOUND.z + 0.1]],
    [[VIDEO.x0, VIDEO.y0, VIDEO.z - 0.1], [VIDEO.x1, VIDEO.y1, VIDEO.z + 0.4]],
    [[CPU.x - 2.4, 0, CPU.z - 2.6], [CPU.x + 2.4, 2.7, CPU.z + 2.7]],
    [[-11.3, 0.4, -8.1], [-0.5, 2.9, -6.8]],
    [[17.6, 0.8, FAN.z - 4], [20.2, 8.8, FAN.z + 4], 0.4],
  ];
  return { min: [-25, -4, -26], max: [26, 21, 24], cell: q.name === 'low' ? 1.7 : 1.25, solids, sky: 2.7, lamps: [] };
}

const TREASURES: readonly (readonly [TreasureKind, string, number, number, number])[] = [
  ['klammer', 'Büroklammer', 15.6, 22.6, 1.3],
  ['schluessel', 'Gehäuseschlüssel', 8.2, -5.3, 0.5],
  ['zettel', 'Zettel mit Passwort', 11.6, 11.4, -0.2],
  ['jumper', 'Steckbrücke', -16.6, -6.4, 1.9],
  ['muenze', 'Glückspfennig', 16.4, 1.6, 0.8],
  ['taste', 'Verlorene Taste', -13.4, 6.62, 0.3],
  ['scheibe', 'Unterlegscheibe', -7.6, 2.4, 0],
  ['schraube', 'Gehäuseschraube', -4.9, 13.45, 0.6],
];

const PANEL_AT = { x: PANEL.x + 0.4, z: PANEL.z + 0.2 }, DISK_AT = { x: (DISK.x0 + DISK.x1) / 2, z: (DISK.z0 + DISK.z1) / 2 }, CPU_AT = { x: 1.9, z: 0.6 }, DRIVE = { x: DRIVE_AT.x + 2.6, z: DRIVE_AT.z };

/** Reihenfolge = Vorschlag für den nächsten Auftrag */
const MACHINES: readonly Machine[] = [
  { id: 'cpu', by: { region: REGION.cpu }, fans: ['cpu'], veil: VEIL.cpu, gates: true, wind: 0.3, at: CPU_AT, goal: 'Saug rund um den Prozessor', done: 'Der Prozessor rechnet wieder' },
  { id: 'hdd', by: { region: REGION.hdd }, fans: [], at: DISK_AT, goal: 'Fahr über das Flachbandkabel auf die Festplatte', done: 'Die Festplatte rattert wieder' },
  { id: 'panel', by: { region: REGION.panel }, fans: [], at: PANEL_AT, goal: 'Saug die Platine mit der Turbotaste ab', done: 'Turbo geht wieder: Fahr über die Taste' },
  { id: 'front', by: { region: REGION.strip }, fans: ['front'], wind: 0.7, at: { x: 16.2, z: -2.4 }, goal: 'Saug den Streifen vor dem Lüfter', done: 'Der Lüfter läuft, Vorsicht Wind' },
  { id: 'floppy', by: { zone: ZONE.floppy }, fans: ['diskette'], at: DRIVE, goal: 'Saug das Diskettenlaufwerk aus', done: 'Laufwerk A: liest wieder' },
  { id: 'psu', by: { air: 'psu' }, fans: ['netzteil'], veil: VEIL.psu, at: { x: -13.6, z: -7.7 }, goal: 'Puste das Netzteil frei', done: 'Das Netzteil atmet auf' },
];

/** Hier hilft nur Druckluft */
const TARGETS: readonly AirTarget[] = [
  { id: 'psu', name: 'Netzteil', at: [-13.6, 3.2, -11.4], from: { x: -13.6, z: -7.7 }, reach: 3.9, veil: VEIL.psu },
  { id: 'ram', name: 'Arbeitsspeicher', at: [-6, 1.6, -5.6], from: { x: -6, z: -3.4 }, reach: 3.2, veil: VEIL.ram },
  { id: 'cards', name: 'Steckkarten', at: [-8, 3.2, 6.6], from: { x: -4.7, z: 6.6 }, reach: 3.8, veil: VEIL.cards },
  { id: 'front', name: 'Lüfter und Lautsprecher', at: [17.4, 3.4, FAN.z], from: { x: STRIP_X + 0.9, z: FAN.z }, reach: 3.4, veil: VEIL.front },
  { id: 'cd', name: 'CD-Laufwerk', at: [8.6, 2.6, -9.4], from: { x: 8.6, z: -7.6 }, reach: 3.6, veil: VEIL.drives },
];

/** Greifhaken: am Flachbandkabel hinauf ins Diskettenlaufwerk, in Weltkoordinaten */
function anchors(): Anchor[] {
  const { a, b } = ROPE, bz = b.z + FLOPPY.z, top = FLOPPY.y + 0.1;
  return [{
    id: 'floppy', name: 'Diskettenlaufwerk', to: 'ins Diskettenlaufwerk', a, b,
    // vor dem Käfig hinauf, über seine Kante und über den Bogen des Flachbands
    rope: [[a.x, 0.15, a.z - 0.62], [1.62, 7.5, -5.7], [1.75, 14.7, -8.95], [1.8, 15.6, -9.9], [2.0, 17.9, -14.1], [3.1, 17.95, -16.4], [4.55, 17.3, -17.9]],
    ride: [[a.x, 0.1, a.z], [1.62, 3.2, -3.4], [1.7, 8, -5.4], [1.8, 13, -7.4], [2.1, 16.8, -9.6], [2.9, 19, -13.6], [4.6, 19.2, -17.4], [b.x, 18.2, bz], [b.x, top, bz]],
  }];
}

/** Zeilen auf dem Röhrenmonitor: jede gehört zu einem Bauteil */
const SCREEN = ['KIESEL BIOS 4.51  (C) 1996', 'PROZESSOR 586 ... 133 MHz', 'FESTPLATTE C: ... 2014 MB', 'TURBO ........... EIN', 'LÜFTER .......... 2400/min', 'LAUFWERK A: ..... 1.44 MB', 'NETZTEIL ........ 200 W OK', '', 'C:\\>_'] as const;

/** Case 1: beiger Bürotower der 90er, liegt offen auf der Seite. Flachbandkabel, Steckkarten, Diskettenlaufwerk, eng. */
export function buildOfficeTower(q: Quality, maxAnisotropy: number, extraLabels: (labels: LabelAtlas) => void): CaseContent {
  const seed = 19960, fine = q.name !== 'low';
  const labels = new LabelAtlas(q.labelTexture);
  const ground = buildGround(q, labels, maxAnisotropy, seed);
  labels.detail = 0.5;
  const cards = buildCards(q, labels, maxAnisotropy, seed + 20);
  const shell = buildShell(labels, fine);
  const screen = new MeshBuilder();
  screen.veil = VEIL.out;
  screen.at(-54, BENCH - 0.24, -17, () => crtMonitor(screen, labels, fine, SCREEN.map((text, i) => ({ text, slot: SLOT.crt + i })), SLOT.standby), 0.5);
  const monitor: CaseMesh = { name: 'Monitor', geo: screen.build(), kind: 'set', cast: true, fixed: true };
  labels.detail = 0.8;
  const treasures = TREASURES.map(([kind, name, x, z, yaw]) => ({ id: kind, name, geo: treasure(kind, labels), x, z, yaw }));
  labels.detail = 1;
  extraLabels(labels);
  if (process.env.NODE_ENV !== 'production') console.info(`Etiketten-Atlas zu ${Math.round(labels.usage * 100)} % voll`);
  return {
    id: 'buero-tower',
    name: 'Büro-Tower',
    levels: new Levels([FLOOR, FLOPPY]),
    rect: MAP,
    field: ground.field,
    colliders: ground.colliders,
    zones: [
      { id: ZONE.board, name: 'Hauptplatine' }, { id: ZONE.front, name: 'Lüfterfront' }, { id: ZONE.disk, name: 'Festplatte' }, { id: ZONE.floppy, name: 'Diskettenlaufwerk' },
    ],
    labels: labels.texture(maxAnisotropy),
    meshes: [...ground.meshes, ...cards, ...shell.meshes, monitor],
    contacts: [{ x: 1.3, y: BENCH + 0.02, z: -4, w: 43, d: 37.4, r: 1, soft: 4, k: 0.85 }],
    fans: shell.fans,
    movers: shell.movers,
    rings: [],
    lamps: [],
    room: room(q),
    wind: [{ x: 17.4, z0: -8.5, z1: 3, reach: 34, gain: 1 }],
    spots: [
      ...ground.spots,
      { id: 'front', x: FAN.x - 1.6, y: FAN.y, z: FAN.z, r: 2, slots: [SLOT.crt + 4], power: 1, color: 0x000000 },
      { id: 'psu', x: -12, y: 8, z: PSU.z1, r: 2, slots: [SLOT.crt + 6], power: 1, color: 0x000000 },
    ],
    display: SLOT.display,
    always: [[SLOT.standby, 0.9], [SLOT.dock, 1], [SLOT.crt, 1], [SLOT.crt + 8, 1]],
    air: new THREE.Box3(new THREE.Vector3(-20.2, 0, -9), new THREE.Vector3(20.2, 17.4, 14.2)),
    inner: new THREE.Box3(new THREE.Vector3(-20.3, -0.3, -22.4), new THREE.Vector3(20.3, 1e3, 14.2)),
    bench: BENCH,
    yaw: 0.95,
    words: { first: 'Saug den Staub von der Platine', air: 'für Netzteil und Steckkarten', hook: 'Zieht dich am Flachbandkabel hinauf ins Diskettenlaufwerk' },
    shadow: { play: 7.6, wide: 33, ahead: 44, behind: 24 },
    overview: { at: [0, 4, -3], w: 49, h: 44, yaw: 0.34, pitch: 0.78, swing: 0.24 },
    panes: [],
    start: { ...START, yaw: 1 },
    dock: ground.dock,
    anchors: anchors(),
    machines: MACHINES,
    targets: TARGETS,
    gates: RAIL.gates.map(([a, b]) => ({ x: RAIL.x + 0.1, z: (a + b) / 2 })),
    turbo: { ...TURBO, r: 0.85, machine: 'panel', lamp: SLOT.turbo, display: SLOT.clock },
    trouble: {
      short: [{ ...CPU_AT, name: 'Prozessor' }, { x: DISK_AT.x + 4.5, z: DISK_AT.z - 3.9, name: 'Festplatte' }, { ...PANEL_AT, name: 'Turboplatine' }, { x: DRIVE_AT.x - 6.2, z: DRIVE_AT.z - 1.8, name: 'Laufwerksplatine' }],
      heat: [{ x: -4.4, z: 4.6, name: 'Prozessor' }, { x: DISK_AT.x - 2, z: DISK_AT.z, name: 'Festplatte' }, { x: -14.6, z: 6.6, name: 'Steckkarten' }],
      fall: [{ x: -14.8, z: -3.2 }, { x: -3.6, z: 11.6 }, { x: 9.4, z: -6.0 }, { x: 13.6, z: 8.2 }, { x: DRIVE_AT.x + 4, z: DRIVE_AT.z - 1.8 }],
    },
    treasures,
    bunnies: [
      // Beide Durchlässe nach vorn sind zugestopft
      { x: 3.5, z: -7.1, r: 0.8, stuck: true }, { x: 3.4, z: -5.8, r: 0.84, stuck: true }, { x: 4.2, z: -6.4, r: 0.74, stuck: true },
      { x: 3.4, z: 0.75, r: 0.84, stuck: true }, { x: 3.5, z: 2.0, r: 0.8, stuck: true }, { x: 4.2, z: 1.4, r: 0.74, stuck: true },
      { x: -18.6, z: -7.2, r: 0.62 }, { x: -12.6, z: -3.4, r: 0.44 }, { x: -5.2, z: 1.6, r: 0.4 }, { x: -9.4, z: 13.3, r: 0.44 },
      { x: -17.4, z: 6.7, r: 0.4 }, { x: 0.2, z: -7.4, r: 0.42 }, { x: 6.4, z: 0.6, r: 0.5 }, { x: 15.8, z: -6.6, r: 0.64 },
      { x: 5.6, z: -3.4, r: 0.46 }, { x: 16.6, z: 4.6, r: 0.5 }, { x: 7.0, z: 12.0, r: 0.4 },
      { x: 16.8, z: 17.4, r: 0.42 }, { x: 12.0, z: 23.6, r: 0.4 }, { x: 17.4, z: 21.4, r: 0.46 },
    ],
    seed,
  };
}
