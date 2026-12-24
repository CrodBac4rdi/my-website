import * as THREE from 'three';
import { BoardArt } from '../../build/boardArt';
import { Kit, v3 } from '../../build/kit';
import { type LabelAtlas } from '../../build/labelAtlas';
import { circle, roundRect, smoothPath, type Surface } from '../../build/meshBuilder';
import { CARD_GRILLE, CARD_SIZE, CARD_WINDOW, cardBackplate, cardBracket } from '../../build/parts/card';
import { cardHolder, grommet, slots, ssd25, STEEL, STEEL_EDGE } from '../../build/parts/chassis';
import { dockStation } from '../../build/parts/dock';
import { fanHub, HUB } from '../../build/parts/hub';
import * as smd from '../../build/parts/smd';
import { Populator } from '../../build/populate';
import { glow, rgb, S, wire } from '../../build/surfaces';
import type { Quality } from '../../config/quality';
import { clamp01, makeRng, smoothstep } from '../../core/math';
import { Heightfield, type Collider } from '../../world/heightfield';
import type { CaseContent, CaseMesh } from '../caseTypes';
import { CARD, CARD_FANS, DUCT, LAMP, MAP, OVERHANG, REGION, SLOT, STRIP_X, ZONE } from './plan';
import { insideOf } from './shell';

export const HUB_AT = { x: 0.6, z: -5.2 } as const;
export const DRIVE_AT = { x: -3.1, z: 2.3 } as const;
export const CONTROL_AT = { x: 12.6, z: 4.6 } as const;

/** Seilstationen: unten und oben (Karte), Kranspitze (Welt) */
export const ROPE_CARD = { a: { x: -9.6, z: 7.3 }, b: { x: -9.6, z: 21.4 }, tip: [-9.6, 20.35, 6.55] } as const;
export const ROPE_DRIVE = { a: { x: -9.75, z: 2.4 }, b: { x: -6.9, z: 2.4 }, tip: [-8.75, 2.5, 2.4] } as const;

type Ground = Pick<CaseContent, 'dock' | 'spots' | 'field' | 'colliders'> & { meshes: CaseMesh[] };

/** Alles, worauf der Roboter fährt: Bodenblech und Rückplatte der Grafikkarte, samt Höhenkarte */
export function buildGround(q: Quality, labels: LabelAtlas, anisotropy: number, seed: number): Ground {
  const meshes: CaseMesh[] = [];
  const field = new Heightfield(MAP, 0.04);
  const covers: Collider[] = [];

  // ---- Bodenblech -------------------------------------------------------------
  const hubRect = { x0: HUB_AT.x - HUB.w / 2, z0: HUB_AT.z - HUB.d / 2, x1: HUB_AT.x + HUB.w / 2, z1: HUB_AT.z + HUB.d / 2 };
  const hubArt = new BoardArt(hubRect, q.name === 'low' ? 640 : 1024, { maskOverCopper: 0x2a55b8, maskOverGlass: 0x10214f });
  const a = new Kit(hubArt, labels, q, makeRng(seed));
  const dock = floorParts(a);
  const vents = plate(a);
  meshes.push({ name: 'Boden', geo: a.mesh.build(), kind: 'part', cast: true });
  const pcb = (r: { x0: number; z0: number; x1: number; z1: number }, y: number, z: number) =>
    new THREE.PlaneGeometry(r.x1 - r.x0, r.z1 - r.z0).rotateX(-Math.PI / 2).translate((r.x0 + r.x1) / 2, y, (r.z0 + r.z1) / 2 + z);
  meshes.push({ name: 'Lüfterplatine', geo: pcb(hubRect, HUB.top, 0), kind: 'pcb', cast: false, board: { art: hubArt.build(anisotropy, seed + 2), matrix: new THREE.Matrix4(), set: false } });

  // ---- Rückplatte der Grafikkarte ------------------------------------------------
  const zOff = -CARD.z, W = CARD_WINDOW, wz = W.z + zOff;
  const winRect = { x0: W.x - 3.7, z0: wz - 3.7, x1: W.x + 3.7, z1: wz + 3.7 };
  const cardArt = new BoardArt(winRect, q.name === 'low' ? 640 : 1024, { maskOverCopper: 0x2b3036, maskOverGlass: 0x0a0c0f });
  const b = new Kit(cardArt, labels, q, makeRng(seed + 3));
  let shape!: ReturnType<typeof cardBackplate>;
  b.on(CARD, 0, () => {
    shape = cardBackplate(b, zOff, LAMP.card);
    b.place(W.x, wz, 0, () => cardBracket(b));
    windowParts(b, W.x, wz);
  });
  b.on(CARD, CARD_SIZE.top, () => {
    const { b: at, tip } = ROPE_CARD;
    b.place(at.x, at.z, 0, () => pad(b));
    crane(b, at.x + 1.15, at.z + 1.45, tip[0], tip[2] + zOff, tip[1] - CARD.y - CARD_SIZE.top);
  });
  meshes.push({ name: 'Rückplatte', geo: b.mesh.build(), kind: 'part', cast: true });
  meshes.push({ name: 'Kartenplatine', geo: pcb(winRect, CARD.y, CARD.z), kind: 'pcb', cast: false, board: { art: cardArt.build(anisotropy, seed + 4), matrix: new THREE.Matrix4(), set: false } });

  // ---- Höhenkarte -------------------------------------------------------------------
  const H = CARD_SIZE.top;
  field.each(CARD.rect, (k, x, z) => {
    if (!insideOf(shape.outline, x, z)) return;
    // Schale rund ums Fenster: innen Platine, dann eine blanke Schräge
    const d = Math.max(Math.abs(x - W.x), Math.abs(z - wz));
    field.h[k] = H * clamp01((d - W.low) / (W.high - W.low));
  });
  field.top = H;
  for (const c of [...a.colliders, ...b.colliders]) field.stamp(c);
  field.each({ ...CARD.rect, z0: CARD.rect.z0 - 0.6, z1: MAP.z1 }, (k, x, z) => {
    if (insideOf(shape.outline, x, z)) {
      field.zone[k] = ZONE.card;
      // Über den Schlitzen bleibt nur ein Rest hängen
      const slit = [...shape.gills, ...shape.slats].some((s) => insideOf(s, x, z));
      field.dusty[k] *= slit ? 0.22 : 0.9;
      field.drift[k] = 0.25 * smoothstep(3.5, 0.5, x + 20) + 0.2 * smoothstep(2, 0.3, z - zOff - CARD_SIZE.z0);
    } else {
      field.cliff[k] = 1;
      field.dusty[k] = 0;
    }
  });
  for (const o of OVERHANG)
    field.each({ x0: o.x0, z0: CARD.rect.z0, x1: o.x1, z1: o.z + zOff }, (k) => {
      field.cliff[k] = 1;
    });
  field.each({ x0: -20, z0: -8, x1: 18, z1: 10.4 }, (k, x, z) => {
    field.zone[k] = x > DUCT.x ? ZONE.front : ZONE.floor;
    if (vents.some((s) => Math.abs(x - s[0]) < 0.17 && Math.abs(z - s[1]) < 0.96)) field.dusty[k] *= 0.24;
    // Vor den Lüftern und an den Wänden liegt es dick
    field.drift[k] = 0.55 * smoothstep(7, 15, x) + 0.3 * smoothstep(-6.4, -7.8, z) + 0.25 * smoothstep(-18.2, -19.8, x);
    if (x > STRIP_X && field.h[k] < 0.05 && !field.region[k]) field.region[k] = REGION.strip;
  });
  // Oberseite der SSD zählt als eigener Bereich
  field.each({ x0: DRIVE_AT.x - 5, z0: DRIVE_AT.z - 3.49, x1: DRIVE_AT.x + 5, z1: DRIVE_AT.z + 3.49 }, (k) => {
    if (field.h[k] > 0.8) field.zone[k] = ZONE.drive;
  });

  // Staubdecke der Rückplatte: eine große Fläche und vier Schrägen
  const flat = { rot: 0, cap: true, region: 0, dusty: 1, round: 0.1 };
  const mid = (CARD_SIZE.x0 + CARD_SIZE.x1) / 2, midZ = (CARD_SIZE.z0 + CARD_SIZE.z1) / 2 + zOff;
  covers.push({ kind: 'box', x: mid, z: midZ, w: CARD_SIZE.x1 - CARD_SIZE.x0, d: CARD_SIZE.z1 - CARD_SIZE.z0, y0: 0, y1: H, ...flat });
  const slope = W.high - W.low, reach = W.low + slope / 2;
  for (let i = 0; i < 4; i++) {
    const r = (i * Math.PI) / 2;
    // Rampe steigt nach lokal −z
    covers.push({ kind: 'ramp', x: W.x - Math.sin(r) * reach, z: wz - Math.cos(r) * reach, w: W.high * 2, d: slope, y0: 0, y1: H, ...flat, rot: r, round: 0 });
  }
  return { meshes, dock, spots: [...a.spots, ...b.spots], field, colliders: [...a.colliders, ...b.colliders, ...covers] };
}

/** Blech mit Lüftungsschlitzen. Gibt die Mitten der Schlitze zurück. */
function plate(k: Kit): [number, number][] {
  const m = k.mesh, at: [number, number][] = [];
  const nx = 15, nz = 4, cx = -12.9, cz = -1.7, px = 0.74, pz = 2.35;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) at.push([cx + (i - (nx - 1) / 2) * px, cz + (j - (nz - 1) / 2) * pz]);
  const holes = slots(cx, cz, nx, nz, 0.34, 1.92, px, pz);
  const outline = [[-20.55, -8.98], [18.3, -8.98], [18.3, 9.05], [-20.55, 9.05]] as const;
  m.use(STEEL).extrude(outline, 0.16, { y: -0.16, bevel: 0.02, holes });
  // darunter: Schutzgitter und Rotor des Netzteils im Dunkeln
  m.at(cx, -1.7, cz, () => {
    m.use({ ...S.icDark, color: 0x050506 }).box(14, 0.1, 11.5, { bevel: 0.01 });
    for (let i = 1; i < 6; i++) m.use(S.steel).tube(Array.from({ length: 41 }, (_, j) => v3(Math.cos((j / 40) * Math.PI * 2) * i * 0.95, 0.5, Math.sin((j / 40) * Math.PI * 2) * i * 0.95)), 0.05, 5, { caps: false });
    for (let i = 0; i < 9; i++) m.at(0, 0.14, 0, () => m.at(3, 0, 0, () => m.use(S.fanBlack).box(4.6, 0.05, 1.5, { bevel: 0.01 }), 0, 0.3), (i / 9) * Math.PI * 2);
  });
  // Glasschiene vorn: liegt höher als der Boden und fängt Staub
  m.at(-1.1, 0, 9.72, () => {
    m.use(S.anodBlack).box(39, 0.6, 1.36, { bevel: 0.07 });
    m.at(0, 0.6, 0.3, () => m.use(S.rubber).box(38.6, 0.04, 0.3, { bevel: 0.012 }));
  });
  k.solid(38, 1.36, 0.62, { x: -1, z: 9.72, round: 0.02 });
  // Prägungen und Falzkanten
  for (const [x, z, w, d] of [[5.2, 7.9, 4.6, 0.36], [13.2, -2.2, 7.4, 0.36], [13.2, 0.5, 7.4, 0.36]] as const) m.at(x, 0, z, () => m.use(STEEL_EDGE).extrude(roundRect(w, d, d / 2, 6), 0.045, { bevel: 0.03 }));
  return at;
}

function floorParts(k: Kit): CaseContent['dock'] {
  const m = k.mesh;
  // Lüfterplatine
  k.on({ y: 0, z: 0 }, HUB.top, () => k.place(HUB_AT.x, HUB_AT.z, 0, () => fanHub(k, [0, 1, 2, 3, 4].map((i) => SLOT.hub + i), REGION.hub)));
  k.solid(HUB.w, HUB.d, HUB.top, { x: HUB_AT.x, z: HUB_AT.z, region: REGION.hub, cap: false });
  k.spot({ id: 'hub', x: HUB_AT.x, z: HUB_AT.z, y: 1, r: 1.5, slots: [0, 1, 2, 3, 4].map((i) => SLOT.hub + i), power: 1, color: 0x7be3ff, region: REGION.hub });

  // Durchlässe an der Rückwand
  k.place(HUB_AT.x, -7.62, 0, () => grommet(k, 5.8, 0.72));
  for (const [x, w] of [[-14.6, 3.0], [-9.2, 3.4], [-4.9, 3.0]] as const) k.place(x, -7.62, 0, () => grommet(k, w, 0.72));
  // Frontkabel des Mainboards tauchen dort ab
  const loom = (x: number, colors: readonly number[], r = 0.055) => colors.forEach((c, i) => {
    const o = (i - (colors.length - 1) / 2) * r * 2.3;
    m.use(wire(c)).tube(smoothPath([v3(x + o * 1.4, 3.4, -7.1), v3(x + o * 1.2, 2.2, -6.75), v3(x + o, 1.0, -6.9), v3(x + o * 0.9, 0.25, -7.45), v3(x + o * 0.9, -0.4, -7.7)], k.fine ? 18 : 10), r, k.fine ? 8 : 6, { caps: false });
  });
  loom(-9.1, [0xc23a2e, 0xe8e6df, 0x2f7fd0, 0xe8e6df, 0xe0a020, 0x1c1c1c, 0x3f9a58, 0xe8e6df]);
  loom(-14.4, [0x18181a, 0x222327, 0x18181a, 0x2a2b30], 0.07);
  loom(-4.6, [0x17181b, 0x17181b], 0.3);

  // SSD mit eigenem Blech
  k.place(DRIVE_AT.x, DRIVE_AT.z, 0, () => {
    const top = ssd25(k, 'K7 PRO', '2 TB', 'rgba(255,196,46,0.97)', REGION.drive);
    k.place(4.3, 3.05, 0, () => {
      m.use(S.icDark).cyl(0.13, 0.012, { y: top - 0.004, seg: 16, bevel: 0.002 });
      m.use(glow(0x6dffb0, SLOT.drive, 3)).cyl(0.07, 0.02, { y: top, seg: 14, bevel: 0.006 });
    });
    k.spot({ id: 'drive', y: top + 0.1, r: 3, slots: [SLOT.drive], power: 1, color: 0x6dffb0, region: REGION.drive });
  });

  let dock!: CaseContent['dock'];
  k.place(-16.4, 6.5, -Math.PI / 2, () => {
    dock = { ...dockStation(k, SLOT.dock), yaw: -Math.PI / 2 };
  });
  k.place(5.6, 3.1, 0, () => cardHolder(k, CARD.y - 5.35));
  k.place(ROPE_CARD.a.x, ROPE_CARD.a.z, 0, () => pad(k));
  k.place(ROPE_DRIVE.a.x, ROPE_DRIVE.a.z, 0, () => pad(k));
  k.on({ y: 0, z: 0 }, 0.86, () => crane(k, -7.75, ROPE_DRIVE.b.z + 1.15, ROPE_DRIVE.tip[0], ROPE_DRIVE.tip[2], ROPE_DRIVE.tip[1] - 0.86));
  duct(k);
  control(k);
  // großer Durchlass für die Kabel der Grafikkarte
  k.place(11.8, -6.4, 0, () => {
    grommet(k, 3.9, 1.7);
    k.solid(3.0, 1.1, 2.5, { cap: false, dusty: 0.3 });
  });
  return dock;
}

/** Landeplatz einer Seilstation: flache Scheibe mit Warnring */
function pad(k: Kit) {
  const m = k.mesh, ring = k.labels.add(150, 150, (g, w) => {
    g.fillStyle = 'rgba(24,25,28,0.95)';
    for (let i = 0; i < 12; i++) {
      g.beginPath();
      g.arc(w / 2, w / 2, w * 0.48, (i / 12) * Math.PI * 2, ((i + 0.5) / 12) * Math.PI * 2);
      g.arc(w / 2, w / 2, w * 0.36, ((i + 0.62) / 12) * Math.PI * 2, ((i + 0.12) / 12) * Math.PI * 2, true);
      g.fill();
    }
    g.beginPath();
    g.moveTo(w * 0.5, w * 0.24);
    g.lineTo(w * 0.68, w * 0.5);
    g.lineTo(w * 0.57, w * 0.5);
    g.lineTo(w * 0.57, w * 0.74);
    g.lineTo(w * 0.43, w * 0.74);
    g.lineTo(w * 0.43, w * 0.5);
    g.lineTo(w * 0.32, w * 0.5);
    g.fill();
  });
  m.use(S.rubber).extrude(circle(0.72, 40), 0.02, { bevel: 0.008 });
  m.use({ color: 0xf3b512, rough: 0.45, metal: 0, bump: 0.2, pattern: 'powder' }).extrude(circle(0.66, 40), 0.034, { bevel: 0.01, top: { rect: ring, w: 1.32, d: 1.32 } });
}

/** Kleiner Kran: Mast mit Ausleger, an der Spitze läuft das Seil. (tx, tz) Spitze auf der Karte, `h` darüber */
function crane(k: Kit, x: number, z: number, tx: number, tz: number, h: number) {
  const m = k.mesh, yellow: Surface = { color: 0xf3b512, rough: 0.42, metal: 0, bump: 0.12, pattern: 'powder', coat: 0.8 };
  const L = Math.hypot(tx - x, tz - z), yaw = Math.atan2(-(tz - z), tx - x);
  k.place(x, z, 0, () => {
    m.use(S.anodBlack).extrude(roundRect(0.62, 0.62, 0.1, 4), 0.07, { bevel: 0.02 });
    for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) m.at(a * 0.21, 0.07, b * 0.21, () => m.use(S.steel).cyl(0.055, 0.035, { seg: 6, bevel: 0.008 }));
    m.use(yellow).cyl(0.075, h - 0.1, { y: 0.07, seg: 20, bevel: 0.01 });
    m.use(S.anodBlack).cyl(0.11, 0.15, { y: h - 0.15, seg: 22, bevel: 0.03 });
    m.at(0, 0, 0, () => {
      m.at(L / 2 - 0.14, h - 0.07, 0, () => m.use(yellow).box(L + 0.42, 0.095, 0.095, { bevel: 0.018 }));
      m.at(L * 0.34, h - 0.52, 0, () => m.use(S.aluCut).box(L * 0.82, 0.035, 0.035, { bevel: 0.008 }), 0, 0, 0.62);
      // Umlenkrolle
      m.at(L, h - 0.1, 0.05, () => {
        m.use(S.anodBlack).lathe([[0.02, -0.05], [0.13, -0.045], [0.1, -0.02], [0.1, 0.02], [0.13, 0.045], [0.02, 0.05]], 24, { crease: 40 });
        for (const s of [-1, 1]) m.at(0, s * 0.055, 0, () => m.use(yellow).box(0.12, 0.012, 0.24, { bevel: 0.004 }));
      }, 0, Math.PI / 2);
    }, yaw);
    k.disc(0.32, 0.07, { cap: false });
    k.disc(0.12, 1.3, { cap: false });
  });
}

/** Kabelkanal quer über den Boden. In den Lücken liegen die Kabel unter einer flachen Gummibrücke. */
function duct(k: Kit) {
  const m = k.mesh, { x, w, h, gates } = DUCT;
  const spans: [number, number][] = [[-8.9, gates[0][0]], [gates[0][1], gates[1][0]], [gates[1][1], 9.04]];
  spans.forEach(([a, b], i) => {
    const L = b - a, mid = (a + b) / 2;
    m.at(x, 0, mid, () => {
      m.use(S.anodBlack).box(w, h - 0.1, L, { bevel: 0.03 });
      m.use(S.anodGrey).box(w + 0.05, 0.12, L - 0.02, { y: h - 0.12, bevel: 0.04 });
      for (const s of [-1, 1]) {
        const n = Math.max(1, Math.round(L / 3.2));
        for (let j = 0; j < n; j++) m.at(s * 0.42, h, ((j + 0.5) / n - 0.5) * L, () => {
          m.use(S.steel).cyl(0.11, 0.04, { y: -0.005, seg: 16, bevel: 0.014 });
          m.use(S.icDark).box(0.14, 0.003, 0.026, { y: 0.034, bevel: 0.001 });
        }, j * 1.3 + i);
      }
    });
    k.solid(w, Math.min(L, b + 8 - Math.max(a, -8) + 8), h, { x, z: mid, round: 0.04 });
  });
  for (const [a, b] of gates) {
    const L = b - a, mid = (a + b) / 2;
    m.at(x, 0, mid, () => {
      m.use(S.rubber).box(w + 0.7, 0.075, L + 0.1, { bevel: 0.035 });
      for (let i = 0; i < 9; i++) m.at((i - 4) * 0.2, 0.072, 0, () => m.use(S.rubber).box(0.07, 0.02, L - 0.3, { bevel: 0.008 }));
    });
    k.solid(w + 0.6, L, 0.09, { x, z: mid, cap: false });
  }
}

/** Lichtsteuerung: kleine Box mit Magnetfuß; wenn sie sauber ist, geht das RGB-Licht an */
function control(k: Kit) {
  const m = k.mesh, W = 4.4, D = 3.2, H = 0.92;
  k.place(CONTROL_AT.x, CONTROL_AT.z, 0, () => {
    const face = k.labels.add(560, 400, (g, w, h) => {
      g.fillStyle = 'rgba(232,235,238,0.96)';
      g.textAlign = 'left';
      g.textBaseline = 'middle';
      g.font = `800 ${h * 0.17}px "Helvetica Neue", Arial, sans-serif`;
      g.fillText('LICHT-', w * 0.08, h * 0.2);
      g.fillText('ZENTRALE', w * 0.08, h * 0.38);
      g.font = `600 ${h * 0.07}px "Helvetica Neue", Arial, sans-serif`;
      g.fillText('6-KANAL · 5 V ARGB', w * 0.085, h * 0.55);
      const cols = ['rgba(255,64,96,1)', 'rgba(255,170,40,1)', 'rgba(70,220,140,1)', 'rgba(60,170,255,1)', 'rgba(150,90,255,1)', 'rgba(255,80,200,1)'];
      cols.forEach((c, i) => {
        g.fillStyle = c;
        g.fillRect(w * (0.085 + i * 0.075), h * 0.68, w * 0.055, h * 0.055);
      });
    });
    m.use(S.plasticBlack).extrude(roundRect(W, D, 0.3, 5), H - 0.05, { bevel: 0.08, crease: 30, top: { rect: face, w: W - 0.2, d: D - 0.2 } });
    m.use(rgb(LAMP.logo, 1)).extrude(roundRect(W + 0.03, D + 0.03, 0.31, 5), 0.09, { y: 0.3, bevel: 0.01, crease: 30 });
    m.at(1.35, H - 0.05, 0.75, () => {
      m.use(S.aluCut).lathe([[0.36, 0], [0.4, 0.02], [0.4, 0.05], [0.34, 0.06]], 28);
      m.use(glow(0xffffff, SLOT.control, 1.6)).cyl(0.3, 0.07, { seg: 28, bevel: 0.03 });
    });
    for (let i = 0; i < 6; i++) {
      const x = (i - 2.5) * 0.62;
      m.at(x, 0.42, -D / 2 - 0.04, () => m.use(S.plasticWhite).box(0.42, 0.3, 0.2, { bevel: 0.03 }));
      for (let j = 0; j < 3; j++) {
        const o = x + (j - 1) * 0.11;
        m.use(wire([0x1a1a1c, 0x24262a, 0x3a3d42][j])).tube(smoothPath([v3(o, 0.56, -D / 2 - 0.1), v3(o, 0.6, -D / 2 - 0.5), v3(o * 0.7 - 0.3, 0.35, -D / 2 - 1.0), v3(o * 0.35 - 1.4, 0.12, -D / 2 - 1.5), v3(o * 0.2 - 3.55, 0.3, -D / 2 - 1.62)], k.fine ? 18 : 10), 0.05, k.fine ? 7 : 5, { caps: false });
      }
    }
    k.solid(W, D, H, { round: 0.3, region: REGION.control });
    k.solid(3.6, 1.0, 0.5, { z: -D / 2 - 0.5, cap: false, dusty: 0.7 });
    k.spot({ id: 'control', y: H + 0.1, r: 2, slots: [SLOT.control], power: 1, color: 0xff7ad0, region: REGION.control });
  });
}

/** Auf der Platine im Fenster: Spannungswandler und Kleinteile rund ums Federkreuz */
function windowParts(k: Kit, cx: number, cz: number) {
  const { art } = k;
  for (let i = 0; i < 3; i++) {
    k.place(cx - 2.45, cz - 0.95 + i * 0.95, 0, () => smd.tantalum(k));
    k.place(cx + 2.45, cz - 0.95 + i * 0.95, 0, () => smd.mosfet(k, 'NC52'));
  }
  k.place(cx - 0.75, cz - 2.55, 0, () => smd.soic(k, 8, ['25Q80', 'VBIOS'], { d: 0.4, w: 0.5 }));
  k.place(cx + 0.45, cz - 2.55, 0, () => smd.qfn(k, 0.5, 0.5, 7, 7, ['PW', '81'], { logo: 1 }));
  k.place(cx + 0.95, cz + 2.5, 0, () => {
    smd.led(k, SLOT.card, 0xffffff, 3);
    art.text('PWR', 0, 0.16, 0.09);
  });
  const p = new Populator(k);
  p.rows([
    [cx - 0.7, cz + 2.45, Math.PI / 2, 6, 'c', '0603'], [cx + 1.5, cz + 2.4, Math.PI / 2, 4, 'r', '0402'], [cx + 1.4, cz - 2.45, Math.PI / 2, 4, 'c', '0603'],
    [cx - 1.6, cz - 2.4, 0, 3, 'c', '0402'], [cx - 1.7, cz + 2.5, 0, 3, 'r', '0402'],
  ]);
  const pairs = { w: 0.016, gap: 0.014, pair: 0.05 };
  art.bus([[cx - 3.7, cz - 1.5], [cx - 2.9, cz - 1.5], [cx - 2.5, cz - 1.9], [cx - 1.2, cz - 1.9]], 8, { ...pairs, ends: '' });
  art.bus([[cx + 3.7, cz + 1.7], [cx + 2.8, cz + 1.7], [cx + 2.4, cz + 2.0], [cx + 0.9, cz + 2.0]], 8, { ...pairs, ends: 'b' });
  art.bus([[cx - 0.2, cz + 3.7], [cx - 0.2, cz + 2.7], [cx + 0.1, cz + 2.4], [cx + 0.1, cz + 1.9]], 6, { ...pairs, ends: '' });
  art.bus([[cx - 2.0, cz - 3.7], [cx - 2.0, cz - 2.9], [cx - 1.4, cz - 2.3], [cx - 1.4, cz - 1.9]], 6, { ...pairs, ends: '' });
  art.split([[cx - 3.7, cz + 1.95], [cx - 2.0, cz + 1.95], [cx - 2.0, cz + 3.7]], 0.04);
  art.split([[cx + 2.05, cz - 3.7], [cx + 2.05, cz - 1.9], [cx + 3.7, cz - 1.9]], 0.04);
  art.text('KW-GX980 REV A', cx - 2.95, cz + 2.85, 0.13, { align: 'left', weight: 700 });
}

/** Mitte des Durchströmgitters (Karte): hier bläst der dritte Lüfter durch */
export const GRILLE_AT = { x: (CARD_GRILLE.x0 + CARD_GRILLE.x1) / 2, z: (CARD_GRILLE.z0 + CARD_GRILLE.z1) / 2 - CARD.z, r: CARD_FANS.r } as const;
