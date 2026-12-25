import * as THREE from 'three';
import { BoardArt } from '../../build/boardArt';
import { Kit } from '../../build/kit';
import type { LabelAtlas } from '../../build/labelAtlas';
import { roundRect } from '../../build/meshBuilder';
import { grommet } from '../../build/parts/chassis';
import { dockStation } from '../../build/parts/dock';
import { fanHub, HUB } from '../../build/parts/hub';
import { S } from '../../build/surfaces';
import type { Quality } from '../../config/quality';
import { makeRng, smoothstep } from '../../core/math';
import { Heightfield, type Rect } from '../../world/heightfield';
import type { CaseContent, CaseMesh } from '../caseTypes';
import { buildBoard, buildBoardScene, POWER_LOOM } from './board';
import { buildCard, CARD_LOOM, cardPlate, cardScene, cardTop } from './card';
import { CHART, INKS, seaChart } from './chart';
import { plinth } from './tower';
import { BOARD, BRASS, BRASS_CUT, CARD, CPU, DOCK_AT, HUB_AT, LANE_Z, MAP, REGION, SLOT, START, TOP, TOWER, TRAY, VEIL, WHITE, ZONE } from './plan';

type Ground = Pick<CaseContent, 'dock' | 'spots' | 'field' | 'colliders'> & {
  meshes: CaseMesh[];
  /** Weg des Wassers durch die Grafikkarte, cm */
  channel: number;
};

const plane = (r: Rect, y: number) =>
  new THREE.PlaneGeometry(r.x1 - r.x0, r.z1 - r.z0).rotateX(-Math.PI / 2).translate((r.x0 + r.x1) / 2, y, (r.z0 + r.z1) / 2);

/** Alles, worauf der Roboter fährt: Seekarte, Hauptplatine und die Grafikkarte, samt Höhenkarte */
export function buildGround(q: Quality, labels: LabelAtlas, anisotropy: number, seed: number): Ground {
  const meshes: CaseMesh[] = [], field = new Heightfield(MAP, 0.05), low = q.name === 'low', mid = q.name === 'mid';
  const flat = (name: string, art: BoardArt, y: number, n: number) =>
    meshes.push({ name, geo: plane(art.rect, y), kind: 'pcb', cast: false, board: { art: art.build(anisotropy, seed + n), matrix: new THREE.Matrix4(), set: false } });

  // ---- Schwarze Wanne: Hauptplatine und Grafikkarte -------------------------------
  const board: Rect = { x0: BOARD.x, z0: BOARD.z, x1: BOARD.x + BOARD.w, z1: BOARD.z + BOARD.d };
  const a = new Kit(new BoardArt(board, low ? 1536 : mid ? 2048 : 3072, { maskOverCopper: 0x253452, maskOverGlass: 0x0b111d }), labels, q, makeRng(seed));
  tray(a);
  a.on({ y: 0, z: 0 }, BOARD.y, () => a.place(BOARD.x, BOARD.z, 0, () => buildBoard(a)));
  a.solid(BOARD.w, BOARD.d, BOARD.y, { x: BOARD.x + BOARD.w / 2, z: BOARD.z + BOARD.d / 2, cap: false });
  meshes.push({ name: 'Platinenteile', geo: a.mesh.build(), kind: 'part', cast: true });
  const c = new Kit(a.art, labels, q, makeRng(seed + 1));
  c.on({ y: 0, z: 0 }, BOARD.y, () => {
    c.place(BOARD.x, BOARD.z, 0, () => buildBoardScene(c));
    c.spot({ id: 'cpu', x: CPU.x, z: CPU.z, y: 3, r: 3, slots: [SLOT.chip], power: 1, color: 0x6fe8e0, region: REGION.cpu });
  });
  cardScene(c.mesh, c.fine);
  pillars(c);
  meshes.push({ name: 'Kühlkörper', geo: c.mesh.build(), kind: 'set', cast: true });
  flat('Hauptplatine', a.art, BOARD.y, 2);

  // ---- Seekarte ----------------------------------------------------------------------
  const tall = low ? 1360 : mid ? 2720 : 4090;
  const sheet = new BoardArt(CHART, Math.round((tall * (CHART.x1 - CHART.x0)) / (CHART.z1 - CHART.z0)), { maskOverCopper: INKS.petrol, maskOverGlass: INKS.paper, inks: [INKS.shallow, INKS.sand] });
  seaChart(sheet);
  flat('Seekarte', sheet, 0, 3);

  const hubRect: Rect = { x0: HUB_AT.x - HUB.w / 2, z0: HUB_AT.z - HUB.d / 2, x1: HUB_AT.x + HUB.w / 2, z1: HUB_AT.z + HUB.d / 2 };
  const b = new Kit(new BoardArt(hubRect, low ? 640 : 1024, { maskOverCopper: 0x1a6d74, maskOverGlass: 0x0b3a40 }), labels, q, makeRng(seed + 3));
  const dock = plain(b);
  buildCard(b);
  cardTop(b);
  meshes.push({ name: 'Aufbauten', geo: b.mesh.build(), kind: 'part', cast: true });
  flat('Lüfterplatine', b.art, HUB.top, 4);
  const { geo, channel } = cardPlate(low);
  meshes.push({ name: 'Acrylplatte', geo, kind: 'acryl', cast: false, channel });

  // ---- Höhenkarte -----------------------------------------------------------------------
  const colliders = [...a.colliders, ...c.colliders, ...b.colliders];
  for (const o of colliders) field.stamp(o);
  field.each(MAP, (k, x, z) => {
    const onBoard = x < board.x1 && z < 8.6, onCard = x < CARD.x1 + 0.6 && z >= 8.6;
    field.zone[k] = onBoard ? ZONE.board : onCard ? ZONE.card : z < LANE_Z ? ZONE.lane : ZONE.chart;
    if (!field.region[k] && field.h[k] < 0.5) {
      if (Math.abs(x - TOWER.x) < TOWER.half + 1.5 && Math.abs(z - TOWER.z) < TOWER.half + 1.5) field.region[k] = REGION.pump;
      if (x > BOARD.x + 6.9 && x < BOARD.x + 14.8 && z > BOARD.z + 3.5 && z < BOARD.z + 11.9) field.region[k] = REGION.cpu;
    }
    // Vor dem Lüfter, in den Ecken und rund um den Start liegt es dick
    field.drift[k] = 0.5 * smoothstep(13, 23, x) * smoothstep(2, -1, z) + 0.3 * smoothstep(-23.4, -24.8, x) + 0.35 * smoothstep(19.6, 20.9, z) + 0.45 * smoothstep(5, 2.5, Math.hypot(x - START.x, z - START.z)) + 0.2 * smoothstep(-11.4, -12.5, z);
  });
  return { meshes, dock, spots: [...a.spots, ...c.spots, ...b.spots], field, colliders, channel: channel.length };
}

/** Schwarze Wanne links und die weiße Platte unter der Seekarte */
function tray(k: Kit) {
  const m = k.mesh;
  m.use(TRAY).extrude([[-25.1, -18.1], [-0.34, -18.1], [-0.34, 21.2], [-25.1, 21.2]], 0.2, { y: -0.2, bevel: 0.03 });
  m.use(WHITE).extrude([[-0.26, -12.7], [25.1, -12.7], [25.1, 21.2], [-0.26, 21.2]], 0.196, { y: -0.2, bevel: 0.03 });
  m.use(TRAY).extrude([[-0.34, -18.1], [25.1, -18.1], [25.1, -12.72], [-0.34, -12.72]], 0.2, { y: -0.2, bevel: 0.03 });
}

/** Messingsäulen vorn in den Ecken tragen das Glas */
function pillars(k: Kit) {
  const m = k.mesh, seg = k.fine ? 32 : 18;
  m.veil = VEIL.case;
  for (const [x, z] of [[24.15, 20.15], [-24.15, 20.4]] as const) k.place(x, z, 0, () => {
    m.use(BRASS).lathe([[0.62, 0], [0.62, 0.22], [0.42, 0.34], [0.36, 0.5], [0.36, TOP - 0.7], [0.44, TOP - 0.52], [0.6, TOP - 0.4], [0.6, TOP - 0.05]], seg, { crease: 40 });
    m.use(BRASS_CUT).lathe([[0.63, 0.06], [0.645, 0.08], [0.645, 0.14], [0.63, 0.16]], seg);
    k.disc(0.62, 0.34, { cap: false, dusty: 0.5 });
    k.disc(0.38, 2.5, { cap: false, dusty: 0 });
  });
}

/** Was auf der Seekarte steht */
function plain(k: Kit): CaseContent['dock'] {
  const m = k.mesh;
  // Lüfterplatine und ihr Durchlass
  k.on({ y: 0, z: 0 }, HUB.top, () => k.place(HUB_AT.x, HUB_AT.z, 0, () => fanHub(k, [0, 1, 2, 3, 4].map((i) => SLOT.hub + i))));
  k.solid(HUB.w, HUB.d, HUB.top, { x: HUB_AT.x, z: HUB_AT.z, region: REGION.hub, cap: false });
  k.spot({ id: 'hub', x: HUB_AT.x, z: HUB_AT.z, y: 1, r: 1.5, slots: [0, 1, 2, 3, 4].map((i) => SLOT.hub + i), power: 1, color: 0xffc46b, region: REGION.hub });
  k.place(HUB_AT.x, HUB_AT.z - 2.42, 0, () => grommet(k, 5.8, 0.72));

  // Durchlässe für Netzteilstecker und Grafikkarte
  k.place(POWER_LOOM.x, POWER_LOOM.z, Math.PI / 2, () => {
    grommet(k, 6.0, 1.5);
    k.solid(4.8, 0.9, 2.5, { cap: false, dusty: 0 });
  });
  k.place(CARD_LOOM.x, CARD_LOOM.z, Math.PI / 2, () => grommet(k, 2.7, 1.1));

  // Sockel des Wasserturms; Glas, Wasser und Pumpenkopf gehören zur Kulisse, siehe tower.ts
  k.place(TOWER.x, TOWER.z, 0, () => {
    plinth(k);
    k.solid(TOWER.half * 2, TOWER.half * 2, TOWER.base, { round: 0.75 });
    k.disc(TOWER.r + 0.3, 2.55, { cap: false, dusty: 0 });
    k.spot({ id: 'pump', z: TOWER.half + 1, y: 1.5, r: 3, slots: [SLOT.pump], power: 1, color: 0x6fe8e0, region: REGION.pump });
  });
  // kleine Gummifüße der Bodenplatte: Schrauben am Rand
  for (const [x, z] of [[0.6, -11.9], [0.6, 20.4], [24.3, 0.9], [12.4, 20.55]] as const) m.at(x, 0, z, () => {
    m.use(S.steel).extrude(roundRect(0.52, 0.52, 0.26, 8), 0.035, { bevel: 0.015 });
    m.use(S.icDark).box(0.34, 0.004, 0.055, { y: 0.034, bevel: 0.001 }).box(0.055, 0.004, 0.34, { y: 0.034, bevel: 0.001 });
  }, x + z);

  let dock!: CaseContent['dock'];
  k.place(DOCK_AT.x, DOCK_AT.z, 0, () => {
    dock = dockStation(k, SLOT.dock);
  });
  return dock;
}
