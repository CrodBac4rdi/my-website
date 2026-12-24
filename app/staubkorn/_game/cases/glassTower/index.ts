import * as THREE from 'three';
import { LabelAtlas } from '../../build/labelAtlas';
import { treasure, type TreasureKind } from '../../build/parts/treasure';
import type { Quality } from '../../config/quality';
import { TAU } from '../../core/math';
import { Levels } from '../../world/levels';
import type { Room, RoomBox } from '../../world/roomLight';
import type { AirTarget, Anchor, CaseContent, Machine, V3 } from '../caseTypes';
import { buildWall } from './board';
import { CARD, DUCT, FLOOR, FRONT_FANS, MAP, PUMP, REGION, SLOT, STRIP_X, TOP_FANS, VEIL, ZONE } from './plan';
import { buildGround, CONTROL_AT, DRIVE_AT, GRILLE_AT, HUB_AT, ROPE_CARD, ROPE_DRIVE } from './play';
import { buildShell } from './shell';
import { workbench } from '../workshop';

/** Punkte auf einem Leuchtring */
const ringOf = (at: V3, axis: 'x' | 'y' | 'z', r: number, n = 6): V3[] =>
  Array.from({ length: n }, (_, i) => {
    const c = Math.cos((i / n) * TAU) * r, s = Math.sin((i / n) * TAU) * r;
    return axis === 'x' ? [at[0], at[1] + c, at[2] + s] : axis === 'y' ? [at[0] + c, at[1], at[2] + s] : [at[0] + c, at[1] + s, at[2]];
  });

function room(q: Quality): Room {
  const solids: RoomBox[] = [
    [[-24, -13, -10], [24, -12, 22]],
    // Boden, Rückwände, Dach, Front
    [[-20.6, -10.6, -9.4], [21, -0.3, 9.6]],
    [[-20.6, -0.3, -9.6], [18.4, 40.6, -8.6]],
    [[-21, -10.6, -9.4], [-20.4, 40.6, 9.6]],
    [[-20.6, 37.6, -9.4], [19, 40.6, 8], 0.25],
    [[18.4, -0.3, -9.4], [21, 37, 9.6], 0.5],
    // Grafikkarte, Anschlussblock, Spannungswandler, Speicher, Pumpe
    [[-19.9, 12.3, -7.3], [10.7, 18, 5.1]],
    [[-20.9, 15.6, -8.5], [-17.4, 31.5, -4.6]],
    [[-17.2, 19, -8.5], [-15.1, 31.6, -5.4]],
    [[-15, 29.8, -8.5], [-6.1, 31.9, -5.4]],
    [[-4.8, 18.2, -8.5], [-1.2, 32.2, -4.0]],
    [[PUMP.x - 3.5, PUMP.y - 3.5, -8.5], [PUMP.x + 3.5, PUMP.y + 3.5, -3.0]],
  ];
  return {
    min: [-24, -13, -10], max: [24, 41, 22], cell: q.name === 'low' ? 1.7 : 1.25, solids, sky: 1.25,
    lamps: [
      ...FRONT_FANS.y.map((y) => ({ points: ringOf([18.2, y, FRONT_FANS.z], 'x', 5.7), gain: 12, dir: [-1, 0, 0] as V3 })),
      { points: TOP_FANS.x.flatMap((x) => ringOf([x, 34.7, TOP_FANS.z], 'y', 5.7, 4)), gain: 22, dir: [0, -1, 0] as V3 },
      { points: [-16, -8, 0, 8].flatMap((x): V3[] => [[x, 16.9, 5.8], [x, 14, 5.8]]), gain: 12, dir: [0, -0.35, 0.94] as V3 },
      { points: [...ringOf([PUMP.x, PUMP.y, -2.8], 'z', 3.4, 5), [-4.4, 21, -3.6], [-1.6, 21, -3.6], [-4.4, 29, -3.6], [-1.6, 29, -3.6]], gain: 14 },
      { points: [-16, -8, 0, 8, 16].map((x): V3 => [x, -0.6, 10.2]), gain: 14, dir: [0, 0.2, 0.98] as V3 },
    ],
  };
}

const TREASURES: readonly (readonly [TreasureKind, string, number, number, number])[] = [
  ['schraube', 'Messingschraube', -8.9, -6.0, 0.6],
  ['jumper', 'Jumper', 4.6, 8.1, 1.9],
  ['scheibe', 'Unterlegscheibe', -18.6, 0.8, 0],
  ['muenze', 'Glücksmünze', 16.0, -4.6, 0.8],
  ['taste', 'Verlorene Taste', 10.6, 8.1, 0.3],
  ['karte', 'Speicherkarte', -2.0, 3.9, 0.5],
  ['bolzen', 'Abstandsbolzen', -17.6, 15.2, 0.9],
  ['feder', 'Kugelschreiberfeder', 1.2, 21.6, 0.4],
];

/** Reihenfolge = Vorschlag für den nächsten Auftrag */
const MACHINES: readonly Machine[] = [
  { id: 'hub', by: { region: REGION.hub }, fans: ['front1'], gates: true, wind: 0.3, at: HUB_AT, goal: 'Saug die Lüfterplatine frei', done: 'Der erste Frontlüfter läuft' },
  { id: 'control', by: { region: REGION.control }, fans: [], rgb: true, at: CONTROL_AT, goal: 'Mach die Lichtzentrale sauber', done: 'Licht an!' },
  { id: 'strip', by: { region: REGION.strip }, fans: ['front2', 'front3'], wind: 0.7, at: { x: 16.4, z: 0.9 }, goal: 'Saug den Streifen vor den Frontlüftern', done: 'Alle Frontlüfter laufen, Vorsicht Wind' },
  { id: 'card', by: { zone: ZONE.card }, fans: ['karte1', 'karte2', 'karte3'], at: { x: -4.4, z: 19.6 }, goal: 'Saug die Grafikkarte ab', done: 'Die Grafikkarte läuft wieder' },
  { id: 'drive', by: { region: REGION.drive }, fans: [], at: DRIVE_AT, goal: 'Saug die SSD ab', done: 'Die SSD ist wieder da' },
  { id: 'pump', by: { air: 'pump' }, fans: ['oben1', 'oben2', 'oben3', 'heck'], at: { x: PUMP.x, z: 12.2 }, goal: 'Puste die Pumpe an der Wand frei', done: 'Die Pumpe läuft, oben zieht es kräftig' },
];

/** Hier hilft nur Druckluft */
const TARGETS: readonly AirTarget[] = [
  { id: 'pump', name: 'Pumpe', at: [PUMP.x, PUMP.y - 1.5, PUMP.z + 4], from: { x: PUMP.x, z: 12.2 }, reach: 3.6, veil: VEIL.pump },
  { id: 'ram', name: 'Arbeitsspeicher', at: [-3, 22.5, -4.4], from: { x: -3, z: 15.2 }, reach: 3.2, veil: VEIL.ram },
  { id: 'vrm', name: 'Spannungswandler', at: [-16, 23, -5.6], from: { x: -15.9, z: 13.9 }, reach: 3.2, veil: VEIL.vrm },
  { id: 'front', name: 'Frontlüfter', at: [18.6, 5.2, 1], from: { x: STRIP_X + 2, z: 1 }, reach: 3.4, veil: VEIL.front },
  { id: 'gpu', name: 'Kühler der Grafikkarte', at: [-5, 13, 0], from: { x: -7, z: -2.2 }, reach: 4.6, veil: VEIL.card },
];

/** Seile: Weg des Roboters und Verlauf des Seils, in Weltkoordinaten */
function anchors(): Anchor[] {
  const c = ROPE_CARD, d = ROPE_DRIVE, bz = c.b.z + CARD.z, top = CARD.y + 0.42;
  return [
    {
      id: 'karte', name: 'Grafikkarte', a: c.a, b: c.b,
      rope: [[c.a.x, 0.05, c.a.z + 0.62], [c.tip[0], 9, 7.45], [c.tip[0], c.tip[1] - 0.2, c.tip[2] + 0.1]],
      ride: [[c.a.x, 0, c.a.z], [c.a.x, 5, 7.05], [c.a.x, 17.4, 6.5], [c.a.x, 19.0, 5.9], [c.b.x, 19.1, 4.4], [c.b.x, top, bz]],
    },
    {
      id: 'ssd', name: 'SSD', a: d.a, b: d.b,
      rope: [[d.a.x - 0.62, 0.05, d.a.z], [-9.1, 1.3, d.tip[2]], [d.tip[0] - 0.08, d.tip[1] - 0.2, d.tip[2]]],
      ride: [[d.a.x, 0, d.a.z], [-9.5, 0.9, d.a.z], [-8.9, 1.55, d.a.z], [-7.7, 1.45, d.b.z], [d.b.x, 0.86, d.b.z]],
    },
  ];
}

/** Case 2: moderner Glas-Tower mit großer Grafikkarte, viel RGB und starkem Luftstrom */
export function buildGlassTower(q: Quality, maxAnisotropy: number, extraLabels: (labels: LabelAtlas) => void): CaseContent {
  const seed = 41207, fine = q.name !== 'low';
  const labels = new LabelAtlas(q.labelTexture);
  const ground = buildGround(q, labels, maxAnisotropy, seed);
  labels.detail = 0.5;
  const wall = buildWall(q, labels, maxAnisotropy, seed + 10);
  const shell = buildShell(labels, fine);
  const bench = workbench(labels, -12.2, fine, VEIL.glass);
  labels.detail = 0.8;
  const treasures = TREASURES.map(([kind, name, x, z, yaw]) => ({ id: kind, name, geo: treasure(kind, labels), x, z, yaw }));
  labels.detail = 1;
  extraLabels(labels);
  if (process.env.NODE_ENV !== 'production') console.info(`Etiketten-Atlas zu ${Math.round(labels.usage * 100)} % voll`);
  const lamp = (a: number, b: number, k: number) => ({ a: new THREE.Color(a).multiplyScalar(k), b: new THREE.Color(b).multiplyScalar(k) });
  return {
    id: 'glas-tower',
    name: 'Glas-Tower',
    levels: new Levels([FLOOR, CARD]),
    rect: MAP,
    field: ground.field,
    colliders: ground.colliders,
    zones: [
      { id: ZONE.floor, name: 'Bodenblech' }, { id: ZONE.front, name: 'Lüfterfront' }, { id: ZONE.drive, name: 'SSD' }, { id: ZONE.card, name: 'Grafikkarte' },
    ],
    labels: labels.texture(maxAnisotropy),
    meshes: [...ground.meshes, ...wall, ...shell.meshes, ...bench.meshes],
    // Gehäuse steht auf Füßen: dunkel darunter, weicher Saum davor
    contacts: [...bench.contacts, { x: 0.6, y: -12.18, z: 0.6, w: 41, d: 19.6, r: 1.2, soft: 5.5, k: 0.8 }],
    fans: shell.fans,
    rings: shell.rings,
    lamps: [
      lamp(0x12c8ff, 0x3a3cff, 3.0), lamp(0x3a7bff, 0x6a35ff, 3.0), lamp(0x5a3dff, 0xb02bff, 3.0),
      lamp(0x8a35ff, 0xff2fb4, 3.0), lamp(0x9fe6ff, 0x3f8dff, 2.6), lamp(0xff2f8e, 0xff7a2a, 3.0), lamp(0xff3f7a, 0x7a3dff, 2.8),
    ],
    room: room(q),
    wind: [
      { x: 18, z0: -7.5, z1: 9, reach: 24, gain: 1 },
      { x: 18, z0: 11, z1: 23.6, reach: 30, gain: 0.6 },
    ],
    spots: ground.spots,
    display: SLOT.display,
    always: [[SLOT.standby, 0.9], [SLOT.dock, 1]],
    rig: {
      keyDir: new THREE.Vector3(0.7, 0.52, 0.5).normalize(),
      keyColor: new THREE.Color(1.0, 0.87, 0.7),
      keyIntensity: 9.2,
      keySoftness: 0.05,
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
      shadows: new THREE.Color(0.93, 0.98, 1.09),
      highlights: new THREE.Color(1.03, 1.0, 0.96),
      contrast: 1.16, saturation: 1.18, vignette: 0.75, bloom: 0.06, shafts: 0.0045,
    },
    air: new THREE.Box3(new THREE.Vector3(-20.4, 0, -8.8), new THREE.Vector3(18.4, 35, 10.4)),
    shadow: { play: 7.6, wide: 34, ahead: 52, behind: 15 },
    overview: { at: [0.8, 14.2, 1.5], w: 47, h: 62, yaw: 0.42, pitch: 0.1, swing: 0.24 },
    panes: [{ at: [0.7, 15.1, 10.98], w: 41.6, h: 51 }],
    start: { x: -13.7, z: 6.4, yaw: -1.05 },
    dock: ground.dock,
    anchors: anchors(),
    machines: MACHINES,
    targets: TARGETS,
    gates: DUCT.gates.map(([a, b]) => ({ x: DUCT.x, z: (a + b) / 2 })),
    trouble: {
      short: [{ ...HUB_AT, name: 'Lüfterplatine' }, { x: CONTROL_AT.x - 1.2, z: CONTROL_AT.z + 2.5, name: 'Lichtzentrale' }, { x: DRIVE_AT.x + 5.9, z: DRIVE_AT.z + 1.2, name: 'SSD' }, { x: -1.9, z: 17.2, name: 'Grafikkarte' }],
      heat: [{ x: -12.9, z: -1.7, name: 'Netzteil' }, { x: GRILLE_AT.x, z: GRILLE_AT.z, name: 'Grafikkarte' }, { x: DRIVE_AT.x + 0.5, z: DRIVE_AT.z + 0.3, name: 'SSD' }],
      fall: [{ x: -13.2, z: 2.2 }, { x: -4.6, z: -3.9 }, { x: 4.2, z: 6.9 }, { x: 13.2, z: -1.2 }, { x: -14.2, z: 16.6 }],
    },
    treasures,
    bunnies: [
      // Die beiden Durchfahrten sind zugestopft
      { x: 8.3, z: -1.0, r: 0.92, stuck: true }, { x: 8.25, z: 0.45, r: 0.86, stuck: true }, { x: 9.0, z: -0.2, r: 0.78, stuck: true },
      { x: 8.3, z: 5.65, r: 0.9, stuck: true }, { x: 8.35, z: 7.1, r: 0.86, stuck: true }, { x: 9.05, z: 6.4, r: 0.78, stuck: true },
      { x: -18.7, z: -5.6, r: 0.62 }, { x: -9.5, z: 4.6, r: 0.42 }, { x: -11.8, z: -6.2, r: 0.5 }, { x: -4.4, z: -3.0, r: 0.4 },
      { x: 5.6, z: -6.6, r: 0.6 }, { x: 5.0, z: 0.6, r: 0.38 }, { x: 0.4, z: 7.2, r: 0.44 }, { x: 14.9, z: -6.4, r: 0.7 },
      { x: 15.6, z: 7.9, r: 0.58 }, { x: 10.2, z: 1.2, r: 0.46 },
      { x: -18.4, z: 14.8, r: 0.5 }, { x: -9.3, z: 21.0, r: 0.42 }, { x: 0.6, z: 13.2, r: 0.4 }, { x: 9.4, z: 15.4, r: 0.44 },
    ],
    seed,
  };
}
