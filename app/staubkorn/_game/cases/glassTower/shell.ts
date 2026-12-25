import { v3 } from '../../build/kit';
import { drawGlyph, type LabelAtlas } from '../../build/labelAtlas';
import { circle, MeshBuilder, roundRect, type P2, type Surface } from '../../build/meshBuilder';
import { cardBody, cardPlug } from '../../build/parts/card';
import { facing, fanBlades, fanFrame, sleeved, STEEL, STEEL_EDGE } from '../../build/parts/chassis';
import { hoses, radiator } from '../../build/parts/liquid';
import { fanGrille, ioModern, psuBack, rearScrew, slotPlate, VOID } from '../../build/parts/rear';
import { rgb, S } from '../../build/surfaces';
import type { CaseFan, CaseMesh, CaseRing } from '../caseTypes';
import { CARD, CARD_FANS, FRONT_FANS, LAMP, PUMP, REAR_FAN, TOP_FANS, VEIL } from './plan';

/** Gehäuse, Lüfter, Radiator und Grafikkartenkörper: alles, was man sieht, aber nicht befährt */
export function buildShell(labels: LabelAtlas, fine: boolean): { meshes: CaseMesh[]; fans: CaseFan[]; rings: CaseRing[] } {
  const meshes: CaseMesh[] = [];
  const add = (name: string, m: MeshBuilder, cast = true) => meshes.push({ name, geo: m.build(), kind: 'set', cast });

  // ---- Blechgehäuse --------------------------------------------------------
  const m = new MeshBuilder();
  m.veil = VEIL.wall;
  const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, s: Surface = STEEL, bevel = 0.05) =>
    m.at((x0 + x1) / 2, y0, (z0 + z1) / 2, () => m.use(s).box(x1 - x0, y1 - y0, z1 - z0, { bevel }));
  // Träger hinter dem Mainboard, rechts davon Durchlässe für Kabel
  const upright = facing([0, 0, -8.98], [0, 0, 1]);
  m.with(upright, () => {
    // lokal: x → Welt x, z → −Welt y
    const holes = [8, 17.5, 27].map((y) => roundRect(2.3, 6, 1.1, 7, 7.2, -y));
    m.use(STEEL).extrude([[-20.6, 0.5], [18.3, 0.5], [18.3, -40.6], [-20.6, -40.6]], 0.16, { bevel: 0.02, holes });
    for (const y of [8, 17.5, 27]) {
      m.use(S.rubber).extrude(roundRect(2.6, 6.3, 1.25, 7, 7.2, -y), 0.12, { y: 0.14, bevel: 0.05, holes: [roundRect(1.9, 5.6, 0.9, 7, 7.2, -y)], crease: 50 });
      m.use({ ...S.rubber, color: 0x0c0c0d }).extrude(roundRect(2.2, 5.9, 1.05, 7, 7.2, -y), 0.05, { y: 0.1, bevel: 0.01, holes: [roundRect(0.1, 4.9, 0.05, 2, 7.2, -y)] });
    }
    // Sicken und Schrauben rechts
    for (const [x, y, w, d] of [[13.4, 9, 6.4, 0.5], [13.4, 11, 6.4, 0.5], [13.4, 27, 6.4, 0.5], [13.4, 29, 6.4, 0.5]] as const) m.use(STEEL_EDGE).extrude(roundRect(w, d, d / 2, 5, x, -y), 0.09, { y: 0.14, bevel: 0.05 });
    // Halter für zwei weitere Datenträger, leer
    for (const y of [15.5, 21.5]) {
      m.use(STEEL_EDGE).extrude(roundRect(7.6, 4.4, 0.3, 4, 13.4, -y), 0.12, { y: 0.14, bevel: 0.03, holes: [roundRect(4.6, 2.4, 0.4, 4, 13.4, -y)] });
      for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) m.at(13.4 + sx * 3.3, 0.26, -y + sz * 1.75, () => m.use(S.zinc).cyl(0.24, 0.08, { seg: 14, bevel: 0.03 }));
    }
  });
  box(-20.6, -10.4, -9.4, 22.4, 40.6, -9.0);
  // Rückwand mit Slotblechen
  box(-20.75, -10.4, -9.2, -20.55, 40.6, 9.6);
  for (let i = 0; i < 7; i++) {
    const y = 1.2 + i * 2.05;
    if (i === 5 || i === 6) continue;
    m.at(-20.5, y, -2.2, () => {
      m.use(STEEL_EDGE).box(0.12, 1.86, 12.2, { bevel: 0.03 });
      for (let j = 0; j < 14; j++) for (const s of [0, 1]) m.at(0.055, 0.35 + s * 0.65, (j - 6.5) * 0.8 + s * 0.4, () => m.use(S.icDark).box(0.02, 0.42, 0.42, { bevel: 0.006 }));
    });
    m.at(-20.2, y + 0.95, 4.35, () => m.use(S.zinc).cyl(0.3, 0.2, { seg: 14, bevel: 0.04 }));
  }
  backside(m, labels, fine);
  // Rahmen vorn: Blech mit drei Lüfteröffnungen
  m.with(facing([18.42, 0, 0], [-1, 0, 0]), () => {
    const holes = FRONT_FANS.y.map((y) => circle(FRONT_FANS.r + 0.42, fine ? 56 : 36, y, FRONT_FANS.z));
    m.use(STEEL).extrude([[-0.2, -8.9], [40.4, -8.9], [40.4, 9.5], [-0.2, 9.5]], 0.16, { bevel: 0.03, holes, bottom: true });
  });
  // Front aus senkrechten Lamellen. Eigenes Netz ohne Schatten: Zwischen ihnen fällt die Sonne durch den Lüfter
  const front = new MeshBuilder(), slats = 26;
  front.veil = VEIL.wall;
  for (let i = 0; i < slats; i++) front.at(22.5, -10.6, -9 + (i + 0.5) * (19.6 / slats), () => front.use(S.anodBlack).box(1.1, 51.4, 0.26, { bevel: 0.06 }), 0.32);
  // Seitlicher Spalt zwischen Front und Rahmen: Lochblech
  front.at(21.6, 15.1, 9.7, () => {
    front.use(STEEL).box(1.1, 50, 0.12, { y: -25, bevel: 0.03 });
    front.use(VOID);
    for (let i = 0; i < 56; i++) front.at(0, -24.3 + i * 0.86, 0.056, () => front.box(0.56, 0.5, 0.02, { bevel: 0.004 }));
  });
  add('Front', front, false);
  for (const y of [-11, 40.2]) box(21.2, y, -9.6, 23.2, y + 1, 11, S.anodBlack, 0.2);
  // Dach mit Schlitzen, Boden, Standfüße
  box(-20.8, 40.5, -9.6, 22, 40.75, -8.2);
  box(-20.8, 40.5, 8.4, 22, 41.2, 10.9, S.anodBlack, 0.12);
  for (let i = 0; i < 34; i++) box(-20.4 + i * 1.24, 40.5, -8.4, -19.9 + i * 1.24, 40.7, 8.6, STEEL, 0.03);
  box(-20.8, -10.9, -9.6, 22, -10.4, 10.9, STEEL, 0.1);
  for (const x of [-17.5, 18.5]) box(x - 2.2, -12.2, -8, x + 2.2, -10.9, 9.6, S.rubber, 0.3);
  // Netzteiltunnel: Seitenblech mit Leuchtlinie und Fenster
  const window = roundRect(13, 5.4, 0.7, 5, 4.6, 5.3);
  m.with(facing([0, 0, 9.5], [0, 0, 1]), () => m.use(STEEL).extrude([[-20.6, 0.35], [21.2, 0.35], [21.2, 10.5], [-20.6, 10.5]], 0.16, { bevel: 0.03, holes: [window] }));
  const psu = labels.add(520, 220, (g, w, h) => {
    g.fillStyle = g.strokeStyle = 'rgba(233,236,239,0.96)';
    drawGlyph(g, w * 0.12, h * 0.36, h * 0.16, 4);
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.font = `800 ${h * 0.24}px "Helvetica Neue", Arial, sans-serif`;
    g.fillText('STROMQUELL', w * 0.23, h * 0.37);
    g.font = `600 ${h * 0.115}px "Helvetica Neue", Arial, sans-serif`;
    g.fillText('1000 W  ·  GOLD  ·  VOLLMODULAR', w * 0.065, h * 0.74, w * 0.87);
  });
  box(-2.4, -8.4, 1, 13.6, -1.6, 9.2, S.anodBlack, 0.12);
  m.at(4.6, -7.9, 9.21, () => m.use(S.anodBlack).box(12.4, 5.2, 0.02, { bevel: 0.004, front: psu }));
  m.at(0.3, -0.72, 9.68, () => m.use(rgb(LAMP.logo, 1)).box(41, 0.2, 0.1, { bevel: 0.03 }));
  // Glaskante oben, Pfosten
  box(-21.2, -11, 9.4, -20.4, 41.2, 10.9, S.anodBlack, 0.12);
  for (const [x, y] of [[-19.2, 39.4], [20.4, 39.4], [-19.2, -9.6], [20.4, -9.6]] as const) m.at(x, y, 10.95, () => m.use(S.aluCut).cyl(0.62, 0.3, { seg: 28, bevel: 0.08 }), 0, Math.PI / 2);
  add('Gehäuse', m);

  // ---- Lüfter ---------------------------------------------------------------
  const f = new MeshBuilder();
  f.veil = VEIL.front;
  FRONT_FANS.y.forEach((y, i) => f.with(facing([FRONT_FANS.x, y, FRONT_FANS.z], [-1, 0, 0], i * 0.4 > 0 ? Math.PI / 2 : 0), () => fanFrame(f, labels, LAMP.front + i, fine)));
  add('Frontlüfter', f);
  const t = new MeshBuilder();
  t.veil = VEIL.rad;
  for (const x of TOP_FANS.x) t.at(x, TOP_FANS.y, TOP_FANS.z, () => fanFrame(t, labels, LAMP.top, false, false));
  t.at(-0.9, 37.6, TOP_FANS.z, () => radiator(t, 37.8, 12, 2.8, fine));
  t.veil = VEIL.wall;
  t.with(facing(REAR_FAN, [-1, 0, 0]), () => fanFrame(t, labels, LAMP.top, false, false));
  const P = PUMP;
  hoses(t, [v3(P.x + 3.4, P.y + 1.2, P.z + 2.6), v3(P.x + 5.6, P.y + 2.4, P.z + 4.8), v3(-1.5, 31, -1.4), v3(5.5, 33.4, -0.2), v3(12.4, 33.2, 0.4), v3(16.4, 34.4, 0.9), v3(17.1, 37.7, 0.9)], v3(0, 0.35, 1).normalize(), 1.7, fine);
  add('Radiator', t);

  // ---- Grafikkarte von unten -------------------------------------------------
  const c = new MeshBuilder();
  c.veil = VEIL.card;
  c.at(0, CARD.y, 0, () => {
    cardBody(c, labels, fine, { fans: CARD_FANS.x, fanZ: CARD_FANS.z, fanR: CARD_FANS.r, lamp: LAMP.card });
    c.at(8.1, -1.35, 4.5, () => cardPlug(c));
  });
  const white = 0xd8dadd, dark = 0x202226;
  sleeved(c, [v3(8.1, 16.25, 6.7), v3(8.15, 16.3, 8.2), v3(9.1, 15.2, 9.4), v3(11.0, 11.4, 8.2), v3(12.0, 7.0, 3.4), v3(12.0, 3.4, -2.6), v3(11.8, 1.4, -5.4), v3(11.75, -0.8, -6.3)], fine,
    { side: [1, 0, 0], cols: 6, rows: 2, colors: [white, white, dark, dark, white, white], combs: [0.12, 0.42, 0.72] });
  // Netzteilkabel des Mainboards: vom Stecker nach rechts in den Durchlass
  c.veil = VEIL.wall;
  sleeved(c, [v3(2.65, 24.3, -6.2), v3(2.75, 24.3, -4.9), v3(3.8, 24.4, -4.1), v3(5.4, 25.2, -4.9), v3(6.7, 26.2, -7.2), v3(7.2, 26.6, -9.4)], fine,
    { side: [0, 1, 0], cols: 12, rows: 2, colors: [white, dark, white, white, dark], combs: [0.4], steps: fine ? 28 : 16 });
  add('Grafikkarte', c);

  // ---- Rotoren ----------------------------------------------------------------
  const blades = (o: { lamp: number | null; veil: number; radius?: number; blades?: number; rim?: boolean }) =>
    fanBlades({ radius: o.radius ?? FRONT_FANS.r, blades: o.blades ?? 7, lamp: o.lamp, fine, veil: o.veil, rim: o.rim });
  const cap = labels.add(200, 200, (g, w) => {
    g.fillStyle = g.strokeStyle = 'rgba(28,30,33,0.95)';
    drawGlyph(g, w / 2, w / 2, w * 0.24, 1);
  });
  const cardRotor = fanBlades({ radius: CARD_FANS.r, blades: 11, lamp: null, fine, veil: VEIL.card, rim: true, cap });
  const top = blades({ lamp: LAMP.top, veil: VEIL.rad }), rear = blades({ lamp: LAMP.top, veil: VEIL.wall });
  const fans: CaseFan[] = [
    ...FRONT_FANS.y.map((y, i): CaseFan => ({ id: `front${i + 1}`, rotor: blades({ lamp: LAMP.front + i, veil: VEIL.front }), at: [FRONT_FANS.x, y, FRONT_FANS.z], axis: [-1, 0, 0], radius: FRONT_FANS.r, speed: 24 })),
    ...TOP_FANS.x.map((x, i): CaseFan => ({ id: `oben${i + 1}`, rotor: top, at: [x, TOP_FANS.y, TOP_FANS.z], axis: [0, 1, 0], radius: FRONT_FANS.r, speed: 22 })),
    { id: 'heck', rotor: rear, at: REAR_FAN, axis: [-1, 0, 0], radius: FRONT_FANS.r, speed: 22 },
    ...CARD_FANS.x.map((x, i): CaseFan => ({ id: `karte${i + 1}`, rotor: cardRotor, at: [x, CARD_FANS.y, CARD_FANS.z], axis: [0, 1, 0], radius: CARD_FANS.r, speed: i === 1 ? -26 : 26 })),
  ];
  const rings: CaseRing[] = [
    ...FRONT_FANS.y.map((y, i): CaseRing => ({ at: [18.45, y, FRONT_FANS.z], axis: [-1, 0, 0], radius: 5.8, width: 0.16, lamp: LAMP.front + i })),
    ...TOP_FANS.x.map((x): CaseRing => ({ at: [x, 34.95, TOP_FANS.z], axis: [0, -1, 0], radius: 5.8, width: 0.16, lamp: LAMP.top })),
    { at: [PUMP.x, PUMP.y, PUMP.z + 4.6], axis: [0, 0, 1], radius: 3.5, width: 0.14, lamp: LAMP.pump },
  ];
  return { meshes, fans, rings };
}

/** Rückwand und rechte Seite von außen: Das sieht man nur auf der Werkbank */
function backside(m: MeshBuilder, labels: LabelAtlas, fine: boolean) {
  /** Lokal x nach rechts (Welt +z), z nach unten, +y nach außen */
  const on = (y: number, z: number, fn: () => void) => m.with(facing([-21.2, 0, 0], [-1, 0, 0]), () => m.at(y, 0, z, fn, -Math.PI / 2));
  // Die Buchsen der Platine ragen durch die Rückwand: Davor sitzt eine zweite Haut
  on(15, 0.1, () => m.use(STEEL).box(18.9, 0.42, 50.8, { y: -0.42, bevel: 0.06 }));
  on(REAR_FAN[1], REAR_FAN[2], () => {
    m.use(STEEL_EDGE).extrude(roundRect(12.4, 12.4, 1.2, 5), 0.06, { bevel: 0.02 });
    m.at(0, 0.05, 0, () => fanGrille(m, 5.6, 5.25, fine));
  });
  on(28.4, -6.3, () => ioModern(m, labels));
  for (let i = 0; i < 7; i++) on(2.1 + i * 2.05, -2.2, () => {
    slotPlate(m, 12.2, 1.86, i > 4 ? S.zinc : STEEL_EDGE, i === 5 ? 'bild' : 'schlitze');
    m.at(6.75, 0, 0, () => rearScrew(m, 0.36));
  });
  on(-5.6, 0.4, () => psuBack(m, labels, 15, 8.6, fine, S.anodBlack));
  const plate = labels.add(300, 150, (g, w, h) => {
    g.fillStyle = 'rgba(236,234,228,0.97)';
    g.fillRect(0, 0, w, h);
    g.fillStyle = g.strokeStyle = '#1b1c1e';
    drawGlyph(g, w * 0.13, h * 0.27, h * 0.13, 3);
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.font = `800 ${h * 0.17}px "Helvetica Neue", Arial, sans-serif`;
    g.fillText('MODELL GT-7', w * 0.27, h * 0.27);
    g.font = `500 ${h * 0.11}px "Helvetica Neue", Arial, sans-serif`;
    g.fillText('S/N 0417 2281 90', w * 0.06, h * 0.55);
    for (let i = 0, x = w * 0.06; x < w * 0.92; i++, x += 2 + ((i * 7) % 5)) g.fillRect(x, h * 0.68, 1 + ((i * 5) % 3), h * 0.22);
  });
  on(17.9, 7.2, () => m.use(S.sticker).box(3.6, 0.02, 1.8, { bevel: 0.004, top: plate }));
  // Rechte Seitenwand: abgesetztes Blech mit Rändelschrauben und kleinem Schriftzug
  const side = (x: number, y: number, fn: () => void) => m.with(facing([0, 0, -9.38], [0, 0, -1]), () => m.at(x, 0, y, fn, Math.PI));
  side(1.6, 15.1, () => m.use(STEEL).box(41, 0.2, 49.4, { bevel: 0.09 }));
  for (const y of [37.4, -7.2]) side(-20.1, y, () => m.use(S.aluCut).cyl(0.55, 0.42, { seg: 24, bevel: 0.07 }));
  const logo = labels.add(260, 90, (g, w, h) => {
    g.fillStyle = g.strokeStyle = 'rgba(150,156,163,0.9)';
    drawGlyph(g, w * 0.2, h * 0.5, h * 0.3, 1);
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.font = `800 ${h * 0.42}px "Helvetica Neue", Arial, sans-serif`;
    g.fillText('GT-7', w * 0.38, h * 0.52);
  });
  side(16.6, -6.6, () => m.at(0, 0.2, 0, () => m.use(STEEL).box(6.2, 0.01, 2.1, { bevel: 0.002, top: logo })));
}

/** Umriss als Polygon-Test (für Karten mit unregelmäßigem Rand) */
export function insideOf(poly: readonly P2[], x: number, z: number) {
  let on = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, az] = poly[i], [bx, bz] = poly[j];
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) on = !on;
  }
  return on;
}
