import * as THREE from 'three';
import { LabelAtlas } from '../../build/labelAtlas';
import { treasure, type TreasureKind } from '../../build/parts/treasure';
import type { Quality } from '../../config/quality';
import { TAU } from '../../core/math';
import { Levels } from '../../world/levels';
import type { Room, RoomBox } from '../../world/roomLight';
import type { AirTarget, Anchor, CaseContent, Machine, V3 } from '../caseTypes';
import { buildLoop } from './loop';
import { BOARD, CARD, CPU, FLOOR, HUB_AT, INTAKE, LAMP, LANE_Z, MAP, PSU, RAD, REGION, ROPE, SLOT, START, TOWER, VEIL, ZONE } from './plan';
import { buildGround } from './play';
import { BODY, buildShell } from './shell';

/** Punkte auf einem Leuchtring */
const ringOf = (at: V3, axis: 'x' | 'z', r: number, n = 6): V3[] =>
  Array.from({ length: n }, (_, i) => {
    const c = Math.cos((i / n) * TAU) * r, s = Math.sin((i / n) * TAU) * r;
    return axis === 'x' ? [at[0], at[1] + c, at[2] + s] : [at[0] + c, at[1] + s, at[2]];
  });

function room(q: Quality): Room {
  const B = BODY, T = TOWER, x = BOARD.x, z = BOARD.z, solids: RoomBox[] = [
    [[-40, -12, -30], [44, B.feet, 40]],
    // Boden und Wände; vorn und rechts nur die niedrige Brüstung
    [[B.x0, B.y0, B.z0], [B.x1, 0, B.z1]],
    [[B.x0, 0, B.z0], [-25.1, 12.5, B.z1]],
    [[B.x0, 0, B.z0], [B.x1, 12.5, -15.2]],
    [[27.6, 0, B.z0], [B.x1, 12.5, 0.9]],
    [[-25, 0, 21.2], [B.x1, 0.9, B.z1]],
    [[25.1, 0, 0.9], [B.x1, 0.9, B.z1]],
    // Radiatorlüfter halb durchlässig, Netzteil, Zuluft
    [[-23, 0, -15.2], [13, 12.4, -12.7], 0.4],
    [[PSU.x0, 0, PSU.z0], [27.6, 12.3, PSU.z1]],
    [[25, 0, -11.4], [27.6, 12.3, 0.9], 0.5],
    // Wasserturm, Grafikkarte, Anschlussblock, Spannungswandler, Speicher, Kühlblock
    [[T.x - T.half, 0, T.z - T.half], [T.x + T.half, T.base, T.z + T.half]],
    [[T.x - T.r, T.base, T.z - T.r], [T.x + T.r, T.head, T.z + T.r], 0.6],
    [[T.x - T.block, T.head, T.z - T.block], [T.x + T.block, T.top + 0.5, T.z + T.block]],
    [[CARD.x0, 0, CARD.z0], [CARD.x1, CARD.top, CARD.z1]],
    [[x, 0, z + 0.4], [x + 3.6, 3.7, z + 13.3]],
    [[x + 3.9, 0, z + 1.8], [x + 5.8, 2.9, z + 13.2]],
    [[x + 16.3, 0, z + 0.7], [x + 19.8, 4.5, z + 14.3]],
    [[CPU.x - CPU.half, 0, CPU.z - CPU.half], [CPU.x + CPU.half, CPU.top, CPU.z + CPU.half]],
  ];
  return {
    min: [-28, -10.4, -20.5], max: [30, 14.4, 30], cell: q.name === 'low' ? 1.9 : 1.4, solids, sky: 1.5,
    lamps: [
      ...RAD.fans.map((fx) => ({ points: ringOf([fx, 6.2, -12.4], 'z', 5.7), gain: 12, dir: [0, 0, 1] as V3 })),
      { points: ringOf([24.8, INTAKE.y, INTAKE.z], 'x', 5.7), gain: 12, dir: [-1, 0, 0] as V3 },
      { points: [[T.x, T.top + 1.4, T.z]] as V3[], gain: 9 },
      { points: [-7.5, -5.5].flatMap((px): V3[] => [[px, 5, -10], [px, 5, -5], [px, 5, 0]]), gain: 13 },
      { points: [[-14, 0.95, 20.2], [-7.2, 0.95, 20.2], [-3.6, 0.95, 20.2], [-6.6, 0.8, 8.4]] as V3[], gain: 7, dir: [0, 0.2, 0.98] as V3 },
    ],
  };
}

const TREASURES: readonly (readonly [TreasureKind, string, number, number, number])[] = [
  ['wuerfel', 'Würfel', 21.6, 17.6, 0.5],
  ['puzzle', 'Letztes Puzzleteil', 6.3, 14.4, 0.35],
  ['popcorn', 'Popcorn', 17.0, 0.6, 1.2],
  ['kronkorken', 'Kronkorken', 7.6, -8.6, 0.6],
  ['ring', 'Verlorener Ring', 22.6, 6.6, 0.8],
  ['schraube', 'Messingschraube', -6.6, 9.0, 1.1],
  ['jumper', 'Jumper', -14.6, 1.7, 0.4],
  ['muenze', 'Glücksmünze', -20.4, 15.4, 0.8],
];

/** Reihenfolge = Vorschlag für den nächsten Auftrag */
const MACHINES: readonly Machine[] = [
  { id: 'pump', by: { region: REGION.pump }, fans: [], veil: VEIL.tower, at: { x: TOWER.x, z: TOWER.z + 4.4 }, goal: 'Saug rund um die Pumpe frei', done: 'Wasser marsch! Die Pumpe läuft' },
  { id: 'hub', by: { region: REGION.hub }, fans: ['zuluft'], rgb: true, wind: 0.8, sweep: { x0: -0.2, z0: -12.6, x1: 25, z1: LANE_Z }, at: HUB_AT, goal: 'Saug die Lüfterplatine ab', done: 'Der Lüfter fegt seine Bahn frei' },
  { id: 'cpu', by: { region: REGION.cpu }, fans: [], veil: VEIL.cpu, at: { x: CPU.x, z: CPU.z + 3.4 }, goal: 'Saug rund um den Prozessor', done: 'Der Prozessor läuft wieder' },
  { id: 'ssd', by: { region: REGION.ssd }, fans: [], at: { x: -15.5, z: 6.6 }, goal: 'Saug die SSD unter dem Riserband ab', done: 'Die SSD ist wieder da' },
  { id: 'gpu', by: { zone: ZONE.card }, fans: [], veil: VEIL.card, at: { x: -5.4, z: 16.4 }, goal: 'Saug die Grafikkarte ab', done: 'Die Grafikkarte läuft wieder' },
  { id: 'rad', by: { air: 'rad' }, fans: ['rad1', 'rad2', 'rad3'], veil: VEIL.rad, at: { x: 7, z: -9.6 }, goal: 'Puste den Radiator frei', done: 'Der Radiator kühlt wieder' },
];

/** Hier hilft nur Druckluft */
const TARGETS: readonly AirTarget[] = [
  { id: 'rad', name: 'Radiator', at: [7, 4.6, -12.7], from: { x: 7, z: -9.8 }, reach: 3.9, veil: VEIL.rad },
  { id: 'ram', name: 'Arbeitsspeicher', at: [-6.6, 3.4, 1.9], from: { x: -6.6, z: 3.5 }, reach: 3.2, veil: VEIL.ram },
  { id: 'vrm', name: 'Spannungswandler', at: [-19.8, 2.6, 0.2], from: { x: -19.4, z: 2.4 }, reach: 3.2, veil: VEIL.vrm },
];

/** Seil auf die Grafikkarte, in Weltkoordinaten */
function anchors(): Anchor[] {
  const { a, b, tip } = ROPE, top = CARD.top + 0.04;
  return [{
    id: 'karte', name: 'Grafikkarte', to: 'auf die Grafikkarte', a, b,
    rope: [[a.x, 0.05, a.z + 0.62], [tip[0] + 0.3, 1.8, tip[2] + 0.3], [tip[0], tip[1] - 0.2, tip[2] + 0.05]],
    ride: [[a.x, 0, a.z], [a.x, 1.4, a.z], [a.x - 0.5, 2.6, a.z], [-1.6, 2.95, b.z], [b.x, 2.6, b.z], [b.x, top, b.z]],
  }];
}

/** Case 4: Tisch-Computer. Die Hardware liegt unter einer Glasplatte auf einer Seekarte, durch Hartrohre fließt Wasser. */
export function buildTablePc(q: Quality, maxAnisotropy: number, extraLabels: (labels: LabelAtlas) => void): CaseContent {
  const seed = 71504, fine = q.name !== 'low';
  const labels = new LabelAtlas(q.labelTexture);
  const ground = buildGround(q, labels, maxAnisotropy, seed);
  labels.detail = 0.5;
  const shell = buildShell(labels, fine);
  labels.detail = 0.8;
  const treasures = TREASURES.map(([kind, name, x, z, yaw]) => ({ id: kind, name, geo: treasure(kind, labels), x, z, yaw }));
  labels.detail = 1;
  extraLabels(labels);
  if (process.env.NODE_ENV !== 'production') console.info(`Etiketten-Atlas zu ${Math.round(labels.usage * 100)} % voll`);
  const lamp = (a: number, b: number, k: number) => ({ a: new THREE.Color(a).multiplyScalar(k), b: new THREE.Color(b).multiplyScalar(k) });
  return {
    id: 'table-pc',
    name: 'Table-PC',
    levels: new Levels([FLOOR]),
    rect: MAP,
    field: ground.field,
    colliders: ground.colliders,
    zones: [{ id: ZONE.chart, name: 'Seekarte' }, { id: ZONE.lane, name: 'Lüfterbahn' }, { id: ZONE.board, name: 'Hauptplatine' }, { id: ZONE.card, name: 'Grafikkarte' }],
    labels: labels.texture(maxAnisotropy),
    meshes: [...ground.meshes, ...shell.meshes],
    contacts: [[-22.9, 19.4], [24.9, 19.4], [-22.9, -15.8], [24.9, -15.8]].map(([x, z]) => ({ x, y: BODY.feet + 0.02, z, w: 1.5, d: 1.5, r: 0.75, soft: 3.4, k: 0.75 })),
    fans: shell.fans,
    loop: buildLoop(ground.channel, fine),
    rings: shell.rings,
    lamps: Object.values(LAMP).map((_, i) => [
      lamp(0x14d2c4, 0x1f8bff, 2.6), lamp(0x1f9dff, 0x14d2c4, 2.6), lamp(0x14d2c4, 0x5fffd0, 2.6), lamp(0x1f7dff, 0x14d2c4, 2.8),
      lamp(0xffa646, 0xffc67a, 3.0), lamp(0x4fe0ff, 0x1f7dff, 2.4), lamp(0x14d2c4, 0x8ffff0, 2.4),
    ][i]),
    room: room(q),
    wind: [{ x: 24.6, z0: -10.9, z1: 0.2, reach: 24, gain: 1 }],
    spots: ground.spots,
    display: SLOT.display,
    always: [[SLOT.standby, 0.9], [SLOT.dock, 1]],
    air: new THREE.Box3(new THREE.Vector3(-24.6, 0, -12.6), new THREE.Vector3(24.8, 12, 21)),
    inner: new THREE.Box3(new THREE.Vector3(-25.1, -0.3, -18.2), new THREE.Vector3(27.5, BODY.glass - 0.8, 21.2)),
    bench: BODY.feet,
    yaw: 0.526,
    words: { first: 'Saug den Staub von der Seekarte', air: 'für Radiator und Speicher', hook: 'Zieht dich hinauf auf die Grafikkarte' },
    shadow: { play: 7.6, wide: 40, ahead: 40, behind: 30 },
    overview: { at: [1, 2.4, 1.2], w: 66, h: 50, yaw: 0.3, pitch: 0.86, swing: 0.24 },
    panes: shell.panes,
    start: { ...START, yaw: 0.526 },
    dock: ground.dock,
    anchors: anchors(),
    machines: MACHINES,
    targets: TARGETS,
    gates: [],
    trouble: {
      short: [{ ...HUB_AT, name: 'Lüfterplatine' }, { x: -3.6, z: -10.9, name: 'Anzeige' }, { x: -11.2, z: 2.0, name: 'Hauptplatine' }, { x: -3.0, z: 5.2, name: 'Anschlüsse' }],
      heat: [{ x: CPU.x, z: CPU.z + 3.4, name: 'Prozessor' }, { x: -15.5, z: 6.6, name: 'SSD' }, { x: -5.2, z: 16.0, name: 'Grafikkarte' }],
      leak: [
        { x: 12.7, z: 1.9, y: 2.0, run: 3, name: 'Wasserturm' }, { x: 3.6, z: 2.1, y: 7.3, run: 0, name: 'Pumpe' },
        { x: -12.6, z: -0.9, y: 2.5, run: 0, name: 'Prozessor' }, { x: -13.6, z: 13.4, y: 3.0, run: 1, name: 'Grafikkarte' },
      ],
      fall: [{ x: 5.4, z: 12.6 }, { x: 18.6, z: 9.4 }, { x: 11.2, z: -7.4 }, { x: 20.4, z: -1.6 }, { x: 11.4, z: 17.2 }],
    },
    treasures,
    bunnies: [
      { x: 21.6, z: -9.6, r: 0.7 }, { x: 23.2, z: -2.4, r: 0.6 }, { x: 13.6, z: -10.4, r: 0.56 }, { x: 4.2, z: -10.8, r: 0.5 },
      { x: 2.6, z: 5.6, r: 0.46 }, { x: 13.4, z: 6.4, r: 0.42 }, { x: 23.4, z: 11.6, r: 0.62 }, { x: 12.0, z: 19.6, r: 0.5 }, { x: 19.8, z: 14.6, r: 0.44 },
      { x: -3.8, z: -2.6, r: 0.4 }, { x: -10.2, z: -1.0, r: 0.4 }, { x: -17.6, z: 3.0, r: 0.44 }, { x: -1.6, z: 8.8, r: 0.42 },
      { x: -17.4, z: 18.4, r: 0.44 }, { x: -9.0, z: 13.6, r: 0.4 },
    ],
    seed,
  };
}
