import type { LabelAtlas } from '../../build/labelAtlas';
import { drawGlyph } from '../../build/labelAtlas';
import { circle, MeshBuilder, roundRect, type Surface } from '../../build/meshBuilder';
import { facing, fanBlades, fanFrame, STEEL_EDGE } from '../../build/parts/chassis';
import { radiator } from '../../build/parts/liquid';
import { fanGrille, ioModern, psuBack, rearScrew, slotPlate } from '../../build/parts/rear';
import { rgb, S } from '../../build/surfaces';
import type { CaseContent, CaseFan, CaseMesh, CaseRing } from '../caseTypes';
import { BRASS, BRASS_CUT, INTAKE, LAMP, PSU, RAD, TOP, VEIL, WALNUT, WALNUT_ACROSS } from './plan';
import { buildTower, fittings } from './tower';

/** Außenmaße des Korpus; `glass` = Oberseite der Glasplatte, `feet` = Unterkante der Füße */
export const BODY = { x0: -26.9, x1: 28.9, z0: -19.9, z1: 23.6, y0: -3.2, rim: 0.9, glass: 13.6, feet: -10.2 } as const;
/** Ab hier steht rechts eine Scheibe statt Holz */
const WINDOW_Z = 0.95;
const FAN_Y = 6.2;

/** Korpus, Lüfter, Radiator, Netzteil und Wasserturm: alles, was man sieht, aber nicht befährt */
export function buildShell(labels: LabelAtlas, fine: boolean): Pick<CaseContent, 'panes'> & { meshes: CaseMesh[]; fans: CaseFan[]; rings: CaseRing[] } {
  const meshes: CaseMesh[] = [], seg = fine ? 72 : 40, B = BODY;
  const add = (name: string, m: MeshBuilder, cast = true) => meshes.push({ name, geo: m.build(), kind: 'set', cast });
  const m = new MeshBuilder();
  m.veil = VEIL.case;
  const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, s: Surface, bevel = 0.06) =>
    m.at((x0 + x1) / 2, y0, (z0 + z1) / 2, () => m.use(s).box(x1 - x0, y1 - y0, z1 - z0, { bevel }));

  // ---- Korpus aus Nussbaum ----------------------------------------------------
  box(B.x0, B.y0, B.z0, -25.12, TOP, B.z1, WALNUT_ACROSS, 0.16);
  box(-25.2, B.y0, B.z0, B.x1, TOP, -18.25, WALNUT, 0.16);
  box(-25.2, B.y0, 21.22, B.x1, B.rim, B.z1, WALNUT, 0.16);
  box(25.12, B.y0, WINDOW_Z - 0.1, B.x1, B.rim, 21.3, WALNUT_ACROSS, 0.16);
  box(25.12, B.y0, WINDOW_Z - 0.32, B.x1, TOP, WINDOW_Z, WALNUT, 0.08);
  box(B.x0 + 0.3, B.y0 + 0.05, B.z0 + 0.3, B.x1 - 0.3, -0.24, B.z1 - 0.3, S.anodBlack, 0.05);
  // Rechte Wand hinten mit Bullauge vor dem Lüfter
  m.with(facing([27.62, 0, 0], [1, 0, 0]), () => {
    m.use(WALNUT_ACROSS).extrude([[-TOP, -18.4], [-B.y0, -18.4], [-B.y0, WINDOW_Z - 0.2], [-TOP, WINDOW_Z - 0.2]], B.x1 - 27.62, { bevel: 0.12, holes: [circle(INTAKE.r + 0.1, seg, -INTAKE.y, INTAKE.z)], bottom: true });
    m.at(-INTAKE.y, B.x1 - 27.62, INTAKE.z, () => {
      m.use(BRASS).lathe([[INTAKE.r + 0.75, -0.02], [INTAKE.r + 0.75, 0.12], [INTAKE.r + 0.62, 0.22], [INTAKE.r + 0.1, 0.24], [INTAKE.r - 0.02, 0.14], [INTAKE.r - 0.02, -1.0]], seg, { crease: 34 });
      for (let i = 0; i < 8; i++) {
        const a = ((i + 0.5) / 8) * Math.PI * 2;
        m.at(Math.cos(a) * (INTAKE.r + 0.38), 0.22, Math.sin(a) * (INTAKE.r + 0.38), () => rearScrew(m, 0.17, BRASS_CUT));
      }
    });
  });
  // Dunkle Füllungen zwischen Technik und Holz
  box(PSU.x1 + 0.05, -0.2, -18.3, 27.66, TOP - 0.1, INTAKE.z - 6.02, S.anodBlack);
  box(PSU.x0 - 0.3, -0.2, -18.3, PSU.x1 + 0.1, TOP - 0.1, PSU.z0, S.anodBlack);

  // Messingecken und Füße
  for (const [x, z, h] of [[B.x0, B.z1, TOP], [B.x1, B.z1, B.rim], [B.x0, B.z0, TOP], [B.x1, B.z0, TOP]] as const) {
    const sx = Math.sign(x), sz = Math.sign(z);
    m.at(x + sx * 0.02, B.y0 - 0.04, z - sz * 0.75, () => m.use(BRASS).box(0.09, h - B.y0 + 0.08, 1.6, { bevel: 0.03 }));
    m.at(x - sx * 0.75, B.y0 - 0.04, z + sz * 0.02, () => m.use(BRASS).box(1.6, h - B.y0 + 0.08, 0.09, { bevel: 0.03 }));
    for (const y of [0.55, h - B.y0 - 0.55]) m.with(facing([x - sx * 0.85, B.y0 + y, z + sz * 0.06], [0, 0, sz]), () => rearScrew(m, 0.15, BRASS_CUT));
  }
  for (const [x, z] of [[-22.9, 19.4], [24.9, 19.4], [-22.9, -15.8], [24.9, -15.8]] as const) m.at(x, B.feet, z, () => {
    m.use(BRASS).lathe([[0.62, 0], [0.72, 0.08], [0.84, 1.7], [0.82, 1.78]], fine ? 32 : 20, { crease: 34 });
    m.use(WALNUT).lathe([[0.8, 1.76], [0.86, 1.8], [1.5, 6.9], [1.5, 7.0]], fine ? 32 : 20, { crease: 34 });
  });

  // ---- Rahmen und Kanten der Glasplatte ---------------------------------------------
  box(-25.2, TOP - 0.12, 21.34, 25.98, TOP + 0.42, 21.88, BRASS, 0.05);
  box(25.44, TOP - 0.12, WINDOW_Z - 0.05, 25.98, TOP + 0.42, 21.4, BRASS, 0.05);
  for (const [x, z] of [[-26, -19], [-26, 0], [-26, 22.7], [28, -19], [28.2, 0.3], [0, -19], [25.7, 21.6]] as const) m.at(x, TOP - 0.02, z, () => m.use(BRASS).cyl(0.42, 0.5, { seg: fine ? 24 : 14, bevel: 0.05 }));
  front(m, labels, fine);
  outside(m, labels, fine, seg);
  add('Korpus', m);

  // Geschliffene Glaskante: wirkt undurchsichtig grün, wirft aber keinen Schatten
  const edge = new MeshBuilder(), G: Surface = { color: 0x4f8f7c, rough: 0.09, metal: 0, bump: 0.04, pattern: 'smooth', dust: 0.5 };
  edge.veil = VEIL.out;
  const gx0 = B.x0 - 0.35, gx1 = B.x1 + 0.35, gz0 = B.z0 - 0.35, gz1 = B.z1 + 0.35, gy = B.glass - 0.62;
  for (const z of [gz0, gz1]) edge.at((gx0 + gx1) / 2, gy, z, () => edge.use(G).box(gx1 - gx0, 0.6, 0.05, { bevel: 0.015 }));
  for (const x of [gx0, gx1]) edge.at(x, gy, (gz0 + gz1) / 2, () => edge.use(G).box(0.05, 0.6, gz1 - gz0, { bevel: 0.015 }));
  add('Glaskante', edge, false);

  // ---- Radiator mit drei Lüftern, Netzteil ------------------------------------------------
  const r = new MeshBuilder();
  r.veil = VEIL.rad;
  RAD.fans.forEach((x, i) => r.with(facing([x, FAN_Y, RAD.fanZ], [0, 0, -1], (i % 2) * Math.PI / 2), () => fanFrame(r, labels, LAMP.rad1 + i, fine, false)));
  r.with(facing([(RAD.x0 + RAD.x1) / 2, FAN_Y, RAD.z1], [0, 0, -1]), () => radiator(r, RAD.x1 - RAD.x0, 12, RAD.z1 - RAD.z0, fine));
  // Endkammer mit Typenschild, davor die beiden Anschlüsse
  const plate = labels.add(150, 260, (g, w, h) => {
    g.fillStyle = g.strokeStyle = 'rgba(226,230,234,0.94)';
    drawGlyph(g, w * 0.5, h * 0.2, w * 0.2, 1);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.translate(w * 0.5, h * 0.64);
    g.rotate(-Math.PI / 2);
    g.font = `800 ${w * 0.3}px "Helvetica Neue", Arial, sans-serif`;
    g.fillText('FLUT 360', 0, 0);
  });
  r.with(facing([RAD.port.x, 10.0, RAD.z1], [0, 0, 1]), () => r.use(S.anodBlack).box(1.5, 0.02, 2.6, { bevel: 0.005, top: plate }));
  r.veil = VEIL.case;
  psu(r, labels, fine);
  r.with(facing([INTAKE.x, INTAKE.y, INTAKE.z], [-1, 0, 0]), () => fanFrame(r, labels, LAMP.intake, fine));
  add('Radiator', r);

  meshes.push({ name: 'Wasserturm', geo: buildTower(labels, fine), kind: 'set', cast: true });
  meshes.push({ name: 'Verschraubungen', geo: fittings(fine), kind: 'set', cast: true });

  // ---- Rotoren und Leuchtringe ---------------------------------------------------------------
  const cap = labels.add(200, 200, (g, w) => {
    g.fillStyle = g.strokeStyle = 'rgba(28,30,33,0.95)';
    drawGlyph(g, w / 2, w / 2, w * 0.24, 1);
  });
  const blades = (lamp: number, veil: number) => fanBlades({ radius: INTAKE.r, blades: 7, lamp, fine, veil, cap });
  const fans: CaseFan[] = [
    ...RAD.fans.map((x, i): CaseFan => ({ id: `rad${i + 1}`, rotor: blades(LAMP.rad1 + i, VEIL.rad), at: [x, FAN_Y, RAD.fanZ], axis: [0, 0, -1], radius: INTAKE.r, speed: 21 })),
    { id: 'zuluft', rotor: blades(LAMP.intake, VEIL.case), at: [INTAKE.x, INTAKE.y, INTAKE.z], axis: [-1, 0, 0], radius: INTAKE.r, speed: 24 },
  ];
  const rings: CaseRing[] = [
    ...RAD.fans.map((x, i): CaseRing => ({ at: [x, FAN_Y, RAD.fanZ + 1.27], axis: [0, 0, 1], radius: 5.8, width: 0.16, lamp: LAMP.rad1 + i })),
    { at: [INTAKE.x - 1.27, INTAKE.y, INTAKE.z], axis: [-1, 0, 0], radius: 5.8, width: 0.16, lamp: LAMP.intake },
  ];
  const panes = [
    { at: [(gx0 + gx1) / 2, B.glass, (gz0 + gz1) / 2] as const, w: gx1 - gx0, h: gz1 - gz0, flat: true },
    { at: [0.3, (B.rim + TOP) / 2, 21.6] as const, w: 51, h: TOP - B.rim },
    { at: [25.7, (B.rim + TOP) / 2, (WINDOW_Z + 21.6) / 2] as const, w: 21.6 - WINDOW_Z, h: TOP - B.rim, turned: true },
  ];
  return { meshes, fans, rings, panes };
}

/** Netzteil im SFX-Format, steht hochkant in der Ecke, Lüfter nach vorn */
function psu(m: MeshBuilder, labels: LabelAtlas, fine: boolean) {
  const W = PSU.x1 - PSU.x0, cx = (PSU.x0 + PSU.x1) / 2, H = PSU.y1;
  m.with(facing([cx, H / 2, PSU.z0], [0, 0, 1]), () => m.use(S.anodBlack).box(W, PSU.z1 - PSU.z0, H, { bevel: 0.12 }));
  m.with(facing([cx, 7.35, PSU.z1], [0, 0, 1]), () => fanGrille(m, 4.35, 0, fine, STEEL_EDGE));
  const plate = labels.add(520, 130, (g, w, h) => {
    g.fillStyle = g.strokeStyle = 'rgba(233,236,239,0.96)';
    drawGlyph(g, h * 0.55, h * 0.45, h * 0.26, 4);
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.font = `800 ${h * 0.42}px "Helvetica Neue", Arial, sans-serif`;
    g.fillText('STROMQUELL', h * 1.15, h * 0.4);
    g.font = `600 ${h * 0.2}px "Helvetica Neue", Arial, sans-serif`;
    g.fillText('SFX 850 W  ·  PLATIN', h * 1.17, h * 0.78);
  });
  m.with(facing([cx, 1.45, PSU.z1], [0, 0, 1]), () => m.use(S.anodBlack).box(8.4, 0.02, 2.1, { bevel: 0.004, top: plate }));
  for (const [x, y] of [[-1, 0.5], [1, 0.5], [-1, 11.8], [1, 11.8]] as const) m.with(facing([cx + x * (W / 2 - 0.5), y, PSU.z1], [0, 0, 1]), () => rearScrew(m, 0.24));
}

/** Vorderkante: Messingschild und Einschaltknopf */
function front(m: MeshBuilder, labels: LabelAtlas, fine: boolean) {
  const sign = labels.add(520, 110, (g, w, h) => {
    g.fillStyle = g.strokeStyle = 'rgba(46,28,10,0.92)';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `600 ${h * 0.46}px Georgia, "Times New Roman", serif`;
    g.letterSpacing = `${h * 0.16}px`;
    g.fillText('SEESTÜCK', w * 0.5 + h * 0.08, h * 0.4);
    g.letterSpacing = '0px';
    g.font = `italic 500 ${h * 0.21}px Georgia, "Times New Roman", serif`;
    g.fillText('Tisch-Computer Nr. 4', w * 0.5, h * 0.78);
  });
  m.with(facing([1, -1.15, BODY.z1], [0, 0, 1]), () => {
    m.use(BRASS).extrude(roundRect(7.4, 1.7, 0.2, 4), 0.1, { bevel: 0.03, top: { rect: sign, w: 7.2, d: 1.52 } });
    for (const x of [-3.4, 3.4]) m.at(x, 0.08, 0, () => m.use(BRASS_CUT).cyl(0.13, 0.05, { seg: 14, bevel: 0.03 }));
  });
  m.with(facing([22.6, -1.15, BODY.z1], [0, 0, 1]), () => {
    m.use(BRASS).lathe([[1.0, -0.02], [1.0, 0.1], [0.92, 0.17], [0.78, 0.17], [0.76, 0.05]], fine ? 44 : 26, { crease: 40 });
    m.use(rgb(LAMP.beacon, 0.8)).lathe([[0.76, 0.05], [0.7, 0.1], [0.62, 0.1], [0.6, 0.05]], fine ? 44 : 26, { crease: 50 });
    m.use(BRASS_CUT).cyl(0.58, 0.2, { seg: fine ? 44 : 26, bevel: 0.06 });
  });
}

/** Linke Seite mit den Buchsen und Rückseite: Das sieht man nur auf der Werkbank */
function outside(m: MeshBuilder, labels: LabelAtlas, fine: boolean, seg: number) {
  m.with(facing([BODY.x0, 0, 0], [-1, 0, 0]), () => {
    // lokal: x → Welt y, z → Welt z
    m.at(2.4, 0, -4.9, () => {
      m.use(S.anodBlack).box(5.2, 0.05, 16.8, { bevel: 0.015 });
      m.at(0, 0.02, 0, () => ioModern(m, labels));
    });
    m.at(1.35, 0, 14.8, () => {
      m.use(S.anodBlack).box(2.9, 0.05, 13.6, { bevel: 0.015 });
      m.at(0, 0.02, 0, () => slotPlate(m, 12.2, 1.86, S.zinc, 'bild'), -Math.PI / 2);
    });
  });
  m.with(facing([0, 0, BODY.z0], [0, 0, -1]), () => {
    // lokal: x → Welt x, z → Welt y; Beschriftung steht von hinten gesehen richtig herum
    for (const x of RAD.fans) m.at(x, 0, FAN_Y, () => {
      m.use(BRASS).lathe([[6.1, 0], [6.1, 0.1], [6.0, 0.18], [5.6, 0.18], [5.55, 0.02]], seg, { crease: 34 });
      fanGrille(m, 5.5, 0, fine);
    });
    m.at((PSU.x0 + PSU.x1) / 2, 0, FAN_Y - 0.1, () => psuBack(m, labels, 9.6, 11.8, fine, S.anodBlack), Math.PI);
  });
}
