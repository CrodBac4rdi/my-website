import * as THREE from 'three';
import { makeRng, TAU } from '../core/math';
import { drawGlyph, type LabelAtlas } from '../build/labelAtlas';
import { bezier, circle, MeshBuilder, roundRect, type Surface } from '../build/meshBuilder';
import { glow, S } from '../build/surfaces';

/** Slots in uPower, die dem Roboter gehören */
export const BOT = { eye: 40, head: 41, nozzle: 42, tail: 43, antenna: 44, eyeWarm: 45 } as const;

export const DIM = {
  wheelR: 0.165,
  wheelX: 0.315,
  wheelZ: 0.255,
  /** Schulter des Arms im Rumpf */
  shoulder: new THREE.Vector3(0.155, 0.6, -0.235),
  upper: 0.86,
  lower: 0.92,
  /** Handgelenk über der Trichteröffnung, etwas zum Roboter hin versetzt */
  wrist: new THREE.Vector3(0, 0.3, 0.105),
  /** Hier geht der Schlauch in die Düse */
  hoseTo: 0.375,
  head: new THREE.Vector3(-0.085, 0.655, -0.2),
  tank: { x: 0, y: 0.5, z: 0.205, r: 0.152, h: 0.36 },
  hoseFrom: new THREE.Vector3(0.09, 0.965, 0.2),
} as const;

const PAINT: Surface = { color: 0xf3b512, rough: 0.4, metal: 0, bump: 0.1, pattern: 'powder', coat: 1, dust: 1 };
const PAINT_DARK: Surface = { ...PAINT, color: 0x2b2d31, coat: 0.6 };
const FRAME: Surface = { color: 0x2a2c30, rough: 0.52, metal: 0.1, bump: 0.14, pattern: 'grain', dust: 1.1 };
const ALU: Surface = { color: 0xc4c8cc, rough: 0.28, metal: 1, bump: 0.12, pattern: 'brushed', dust: 0.8 };
const BOLT: Surface = { ...S.steel, dust: 0.5 };
const TYRE: Surface = { ...S.rubber, dust: 1.5 };

const bolt = (m: MeshBuilder, r: number) => {
  m.use(BOLT).cyl(r, r * 0.7, { seg: 12, bevel: r * 0.25 });
  m.use(S.icDark).extrude(circle(r * 0.5, 6), 0.001, { y: r * 0.7, bevel: 0.0004 });
};

export interface RobotGeometry {
  body: THREE.BufferGeometry;
  wheel: THREE.BufferGeometry;
  head: THREE.BufferGeometry;
  lid: THREE.BufferGeometry;
  lens: THREE.BufferGeometry;
  turret: THREE.BufferGeometry;
  upper: THREE.BufferGeometry;
  lower: THREE.BufferGeometry;
  nozzle: THREE.BufferGeometry;
  brush: THREE.BufferGeometry;
  cone: THREE.BufferGeometry;
  tank: THREE.BufferGeometry;
}

/** Baut alle Einzelteile. Vorne ist −z, Boden bei y = 0. */
export function buildRobot(labels: LabelAtlas, fine: boolean): RobotGeometry {
  const seg = fine ? 6 : 4, rs = fine ? 28 : 18;

  // ---- Rumpf ----
  const m = new MeshBuilder();
  m.use(FRAME).pillow(0.42, 0.17, 0.84, { y: 0.115, rc: 0.07, rt: 0.02, rb: 0.05, seg });
  m.use(S.rubber).pillow(0.55, 0.03, 0.68, { y: 0.275, rc: 0.12, rt: 0.012, rb: 0.012, seg });
  // Schale: vorne abfallend, hinten leicht hochgezogen
  const nose = (x: number, y: number, z: number): readonly [number, number, number] => {
    const f = THREE.MathUtils.smoothstep(-z, 0.02, 0.4), k = (y - 0.3) / 0.25;
    return [x * (1 - 0.07 * f * k), y - 0.055 * f * Math.max(0, k), z + 0.05 * Math.max(0, k) * f];
  };
  m.use(PAINT).pillow(0.6, 0.25, 0.76, { y: 0.3, rc: 0.15, rt: 0.085, rb: 0.025, seg: seg + 2, steps: 6, warp: nose });
  // Deckplatte mit Beschriftung
  const deck = labels.add(260, 150, (g, w, h) => {
    g.fillStyle = 'rgba(240,238,230,0.92)';
    g.font = `800 ${h * 0.5}px "Helvetica Neue", Arial, sans-serif`;
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillText('01', w * 0.05, h * 0.36);
    g.font = `700 ${h * 0.15}px "Helvetica Neue", Arial, sans-serif`;
    g.fillText('STAUBKORN', w * 0.06, h * 0.78);
    g.fillStyle = 'rgba(240,171,12,0.95)';
    for (let i = 0; i < 5; i++) {
      g.beginPath();
      g.moveTo(w * (0.56 + i * 0.09), h * 0.6);
      g.lineTo(w * (0.6 + i * 0.09), h * 0.6);
      g.lineTo(w * (0.56 + i * 0.09), h * 0.86);
      g.lineTo(w * (0.52 + i * 0.09), h * 0.86);
      g.fill();
    }
  });
  m.at(0, 0.541, -0.005, () => m.use(FRAME).extrude(roundRect(0.4, 0.2, 0.035, 4), 0.014, { bevel: 0.005, top: { rect: deck, w: 0.4, d: 0.2 } }));
  for (const [x, z] of [[-0.18, -0.08], [0.18, -0.08], [-0.18, 0.07], [0.18, 0.07]] as const) m.at(x, 0.554, z, () => bolt(m, 0.012));
  // Flanken: Lüftungsschlitze, Schriftzug, Trittleiste
  const side = labels.add(300, 60, (g, w, h) => {
    g.fillStyle = 'rgba(30,31,34,0.94)';
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.font = `800 ${h * 0.72}px "Helvetica Neue", Arial, sans-serif`;
    drawGlyph(g, h * 0.5, h * 0.5, h * 0.3, 4);
    g.fillText('SK-01', h * 1.05, h * 0.54);
  });
  for (const s of [-1, 1]) {
    m.at(s * 0.3, 0.4, 0.03, () => m.use(PAINT).box(0.002, 0.046, 0.22, { y: -0.03, bevel: 0.0008, left: side, right: side }));
    for (let i = 0; i < 4; i++) m.at(s * 0.299, 0.35, 0.165 + i * 0.024, () => m.use(S.icDark).box(0.005, 0.1, 0.012, { bevel: 0.002 }));
    // Radkästen: schmale Bögen
    for (const z of [-1, 1]) {
      m.at(s * DIM.wheelX, DIM.wheelR, z * DIM.wheelZ, () => {
        m.use(PAINT_DARK).lathe([[0.188, -0.07], [0.2, -0.074], [0.206, -0.066], [0.206, 0.066], [0.2, 0.074], [0.188, 0.07]], 18, { a0: -1.12, a1: 1.12, crease: 50 });
      }, 0, 0, Math.PI / 2);
      // Schwinge und Achse
      m.at(s * 0.2, 0.17, z * 0.2, () => m.use(ALU).box(0.05, 0.035, 0.2, { y: -0.018, bevel: 0.01 }), 0, z * 0.12);
      m.at(s * 0.215, DIM.wheelR, z * DIM.wheelZ, () => m.use(FRAME).cyl(0.045, 0.09, { y: -0.045, seg: 14, bottom: true, bevel: 0.01 }), 0, 0, Math.PI / 2);
    }
  }
  // Bug: Rammschutz, Scheinwerfer
  m.at(0, 0.2, -0.44, () => {
    m.use(FRAME).pillow(0.5, 0.085, 0.06, { rc: 0.028, rt: 0.02, rb: 0.02, seg: 4, steps: 3 });
    m.at(0, 0.02, -0.032, () => m.use(S.rubber).pillow(0.42, 0.045, 0.018, { rc: 0.008, rt: 0.008, rb: 0.008, seg: 3, steps: 2 }));
  });
  for (const s of [-1, 1]) {
    m.at(s * 0.195, 0.385, -0.345, () => {
      m.use(FRAME).lathe([[0.035, -0.02], [0.056, -0.01], [0.062, 0.02], [0.062, 0.05], [0.056, 0.056], [0.046, 0.054]], rs, { crease: 50 });
      m.use(ALU).lathe([[0.02, 0.018], [0.046, 0.05]].map((p) => [p[0], p[1]] as const).reverse(), rs);
      m.use(glow(0xfff3d6, BOT.head, 3.2)).cyl(0.03, 0.012, { y: 0.016, seg: 18, bevel: 0.006 });
    }, 0, -Math.PI / 2 + 0.12);
  }
  // Heck: Klappe, Warnstreifen, Ladekontakte, Saugstutzen, Rücklichter
  const stripes = labels.add(260, 40, (g, w, h) => {
    g.fillStyle = 'rgba(28,29,32,0.96)';
    for (let x = -h; x < w + h; x += h * 1.1) {
      g.beginPath();
      g.moveTo(x, h);
      g.lineTo(x + h * 0.55, h);
      g.lineTo(x + h * 1.15, 0);
      g.lineTo(x + h * 0.6, 0);
      g.fill();
    }
  });
  m.at(0, 0.32, 0.381, () => m.use(PAINT).box(0.34, 0.045, 0.003, { bevel: 0.001, back: stripes, front: stripes }));
  m.at(0, 0.18, 0.425, () => {
    m.use(FRAME).box(0.26, 0.07, 0.03, { bevel: 0.01 });
    for (const s of [-1, 1]) m.at(s * 0.08, 0.02, 0.016, () => m.use(S.gold).box(0.05, 0.03, 0.006, { bevel: 0.002 }));
  });
  for (const s of [-1, 1]) m.at(s * 0.2, 0.415, 0.372, () => m.use(glow(0xff3a22, BOT.tail, 2)).box(0.06, 0.028, 0.012, { bevel: 0.005 }));
  // Tankfassung mit Bügel
  const T = DIM.tank;
  m.at(T.x, 0, T.z, () => {
    m.use(FRAME).lathe([[T.r + 0.004, 0.5], [T.r + 0.034, 0.5], [T.r + 0.036, 0.54], [T.r + 0.028, 0.57], [T.r + 0.006, 0.572], [T.r + 0.004, 0.55]], rs, { crease: 50 });
    m.use(FRAME).cyl(T.r, 0.02, { y: 0.49, seg: rs, bevel: 0.004 });
    // Zyklonkegel und Steigrohr im Glas
    m.use({ ...FRAME, dust: 0.3 }).lathe([[0.028, 0.6], [0.075, 0.73], [0.092, 0.78], [0.092, T.y + T.h]], 18, { crease: 60 });
    // Deckel
    const y = T.y + T.h;
    m.use(PAINT).lathe([[T.r - 0.004, y], [T.r + 0.012, y], [T.r + 0.018, y + 0.012], [T.r + 0.018, y + 0.04], [T.r + 0.006, y + 0.06], [0.1, y + 0.072], [0, y + 0.074]], rs, { crease: 44 });
    m.use(FRAME).cyl(0.075, 0.022, { y: y + 0.072, seg: 20, bevel: 0.008 });
    m.at(0.09, y + 0.05, 0, () => m.use(FRAME).cyl(0.05, 0.05, { seg: 16, bevel: 0.01 }));
    for (const s of [-1, 1]) m.at(s * (T.r + 0.012), 0.55, 0, () => m.use(ALU).box(0.012, 0.36, 0.035, { bevel: 0.004 }));
  });
  // Antennenfuß
  m.at(-0.2, 0.52, 0.25, () => {
    m.use(FRAME).cyl(0.026, 0.045, { seg: 14, bevel: 0.008 });
    m.use(S.gold).cyl(0.013, 0.03, { y: 0.045, seg: 12, bevel: 0.004 });
  });
  // Halskrause des Kopfs
  m.at(DIM.head.x, 0.515, DIM.head.z, () => m.use(FRAME).lathe([[0.075, 0], [0.075, 0.03], [0.062, 0.05], [0.05, 0.055], [0.044, 0.085], [0.05, 0.1]], 20, { crease: 40 }));
  // Kabel vom Rumpf zum Arm
  for (const [dx, c] of [[0, 0x1b1c1e], [0.022, 0xa32a20]] as const) {
    m.use({ color: c, rough: 0.45, metal: 0, bump: 0.2 }).tube(
      bezier(new THREE.Vector3(0.24 + dx * 0.4, 0.47, -0.02 + dx), new THREE.Vector3(0.31, 0.62, -0.04 + dx), new THREE.Vector3(0.27, 0.66, -0.17), new THREE.Vector3(0.19, 0.62, -0.21), 14), 0.0095, 7, { caps: false });
  }
  const body = m.build();

  // ---- Rad: Stollenreifen, Alufelge ----
  const w = new MeshBuilder();
  w.at(0, 0, 0, () => {
    const R = DIM.wheelR;
    w.use(TYRE).lathe([[0.1, -0.058], [0.128, -0.066], [0.15, -0.06], [R - 0.012, -0.045], [R - 0.008, 0], [R - 0.012, 0.045], [0.15, 0.06], [0.128, 0.066], [0.1, 0.058]], rs + 8, { crease: 60 });
    const n = fine ? 22 : 16;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      const o = i % 2 ? 0.024 : -0.024;
      w.at(Math.cos(a) * (R - 0.012), o, Math.sin(a) * (R - 0.012), () => w.at(0, 0, 0, () => w.use(TYRE).box(0.026, 0.07, 0.026, { y: -0.035, bevel: 0.006 }), 0, 0.3 * (i % 2 ? 1 : -1)), -a);
    }
    for (const s of [-1, 1]) {
      w.at(0, 0, 0, () => {
        w.use(ALU).lathe([[0.02, 0.034], [0.07, 0.03], [0.088, 0.046], [0.096, 0.062], [0.104, 0.06]], rs, { crease: 40 });
        w.use(PAINT).cyl(0.034, 0.03, { y: 0.03, seg: 18, bevel: 0.01 });
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * TAU;
          w.at(Math.cos(a) * 0.056, 0.03, Math.sin(a) * 0.056, () => bolt(w, 0.009));
          w.at(Math.cos(a + 0.63) * 0.062, 0.0318, Math.sin(a + 0.63) * 0.062, () => w.use(S.icDark).cyl(0.0125, 0.002, { seg: 10, bevel: 0.0005 }));
        }
      }, 0, s > 0 ? 0 : Math.PI);
    }
  }, 0, 0, Math.PI / 2);
  const wheel = w.build();

  // ---- Kopf: ein großes Kameraauge ----
  const h = new MeshBuilder();
  h.use(PAINT).pillow(0.27, 0.2, 0.2, { y: -0.075, rc: 0.075, rt: 0.06, rb: 0.05, seg: 6, steps: 5 });
  h.at(0, 0.025, -0.095, () => {
    // Objektivring, Tubus, Iris
    h.use(FRAME).lathe([[0.085, 0], [0.1, 0.006], [0.106, 0.03], [0.106, 0.058], [0.1, 0.07], [0.09, 0.074]], rs + 4, { crease: 50 });
    h.use(ALU).lathe([[0.09, 0.074], [0.084, 0.076], [0.078, 0.07], [0.076, 0.05]], rs + 4, { crease: 50 });
    h.use(S.icDark).grid(rs + 4, 3, (u, v) => {
      const r = 0.076 - v * 0.036;
      return [Math.cos(u * TAU) * r, 0.062 - v * 0.03, Math.sin(u * TAU) * r];
    }, { wrapU: true });
    // zwei Leuchtringe: außen kühl im Betrieb, innen bernstein bei vollem Tank
    h.use(glow(0xbfeeff, BOT.eye, 2)).lathe([[0.053, 0.036], [0.05, 0.041], [0.036, 0.039], [0.035, 0.034]], rs, { crease: 60 });
    h.use(glow(0xffa21f, BOT.eyeWarm, 2)).lathe([[0.0345, 0.034], [0.0335, 0.0385], [0.026, 0.0375], [0.025, 0.034]], rs, { crease: 60 });
    h.use({ color: 0x050607, rough: 0.1, metal: 0, bump: 0 }).cyl(0.025, 0.004, { y: 0.032, seg: 20, bevel: 0.002 }).cyl(0.082, 0.004, { y: 0.024, seg: rs });
  }, 0, -Math.PI / 2);
  for (const s of [-1, 1]) {
    h.at(s * 0.135, 0.02, 0.01, () => {
      h.use(FRAME).cyl(0.045, 0.02, { seg: 20, bevel: 0.006 });
      h.at(0, 0.02, 0, () => bolt(h, 0.013));
    }, 0, 0, -s * Math.PI / 2);
  }
  // Kühlrippen hinten, kleiner Schirm über dem Auge
  for (let i = 0; i < 4; i++) h.at(0, 0.115 - i * 0.004, 0.02 + i * 0.022, () => h.use(FRAME).box(0.14, 0.012, 0.01, { bevel: 0.003 }));
  h.at(0, 0.025, -0.125, () => h.use(FRAME).lathe([[0.112, -0.05], [0.118, -0.05], [0.118, 0.035], [0.112, 0.035]], 16, { a0: 0.5, a1: Math.PI - 0.5, crease: 40 }), 0, -Math.PI / 2 + 0.05);
  const head = h.build();
  // Augenlid: schmale Kugelschale, dreht sich vor die Linse
  const l = new MeshBuilder();
  l.use(PAINT_DARK).grid(16, 8, (u, v) => {
    const a = (u - 0.5) * Math.PI * 0.98, b = v * 1.32;
    const r = 0.094;
    return [Math.sin(a) * r * Math.cos(b * 0.02), Math.cos(a) * Math.sin(b) * r, -Math.cos(a) * Math.cos(b) * r];
  }, { flip: true });
  const lid = l.build();
  const lens = new THREE.SphereGeometry(0.09, 24, 10, 0, TAU, 0, 0.98);
  lens.rotateX(-Math.PI / 2);
  lens.translate(0, 0, 0.05);

  // ---- Arm ----
  const t = new MeshBuilder();
  t.use(FRAME).cyl(0.07, 0.04, { y: -0.065, seg: 22, bevel: 0.01 });
  for (const s of [-1, 1]) t.at(s * 0.042, -0.03, 0, () => {
    t.use(FRAME).pillow(0.022, 0.085, 0.1, { rc: 0.01, rt: 0.035, rb: 0.005, seg: 3, steps: 4 });
    t.at(s * 0.012, 0.038, 0, () => bolt(t, 0.018), 0, 0, -s * Math.PI / 2);
  });
  const turret = t.build();
  // Oberarm: zwei Wangen mit Bohrungen und Zylinder, Gelenk bei y = 0, läuft nach +y
  const beam = (len: number, w0: number, w1: number, gap: number, paint: Surface) => {
    const b = new MeshBuilder();
    const out: [number, number][] = [];
    for (let i = 0; i <= 10; i++) {
      const a = Math.PI + (i / 10) * Math.PI;
      out.push([Math.cos(a) * w0, Math.sin(a) * w0]);
    }
    for (let i = 0; i <= 10; i++) {
      const a = (i / 10) * Math.PI;
      out.push([Math.cos(a) * w1, len + Math.sin(a) * w1]);
    }
    const holes = [0.3, 0.5, 0.7].map((f) => circle((w0 * (1 - f) + w1 * f) * 0.48, 14, 0, len * f));
    // Umriss liegt in x/z und wird entlang y gezogen → aufrecht drehen
    for (const s of [-1, 1]) {
      const mat = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(s, 0, 0), new THREE.Vector3(0, 1, 0));
      if (mat.determinant() < 0) mat.makeBasis(new THREE.Vector3(0, 0, -1), new THREE.Vector3(s, 0, 0), new THREE.Vector3(0, 1, 0));
      b.at(s * gap, 0, 0, () => b.with(mat, () => b.use(paint).extrude(out, 0.013, { bevel: 0.0035, holes, bottom: true, crease: 50 })));
      for (const y of [0, len]) b.at(s * (gap + 0.013), y, 0, () => bolt(b, 0.014), 0, 0, -s * Math.PI / 2);
    }
    for (const f of [0.16, 0.86]) b.at(0, len * f, 0, () => b.use(FRAME).cyl(0.012, gap * 2, { y: -gap, seg: 10, bevel: 0.002 }), 0, 0, Math.PI / 2);
    return b;
  };
  const u = beam(DIM.upper, 0.046, 0.036, 0.019, PAINT);
  u.at(0, 0.1, 0.035, () => {
    u.use(FRAME).cyl(0.019, 0.24, { seg: 14, bevel: 0.005 });
    u.use(S.steel).cyl(0.0085, 0.24, { y: 0.24, seg: 10, bevel: 0.002 });
  }, 0, 0.02);
  const upper = u.build();
  const lo = beam(DIM.lower, 0.038, 0.028, 0.034, PAINT_DARK);
  lo.at(0, DIM.lower * 0.52, -0.02, () => lo.use(PAINT).box(0.05, 0.1, 0.03, { bevel: 0.008 }));
  const lower = lo.build();

  // ---- Düse: Ursprung = Öffnung, zeigt nach unten ----
  const z = new MeshBuilder();
  z.use(FRAME).lathe([[0.246, 0.012], [0.262, 0.01], [0.274, 0.02], [0.276, 0.042], [0.266, 0.056], [0.246, 0.06], [0.238, 0.045], [0.238, 0.02], [0.246, 0.012]], rs + 14, { crease: 50 });
  z.use(glow(0xfff2d0, BOT.nozzle, 1.6)).lathe([[0.206, 0.056], [0.232, 0.054], [0.24, 0.062], [0.234, 0.07], [0.21, 0.074]], rs + 14, { crease: 60 });
  z.use(PAINT).lathe([[0.062, 0.215], [0.086, 0.2], [0.094, 0.212], [0.094, 0.25], [0.084, 0.262], [0.06, 0.262]], rs, { crease: 44 });
  z.use(FRAME).lathe([[0.058, 0.26], [0.058, 0.3], [0.05, 0.315], [0.05, 0.35], [0.058, 0.355], [0.058, 0.38]], 20, { crease: 44 });
  // Gabel zum Handgelenk
  z.at(0, 0.232, 0.06, () => z.use(ALU).box(0.05, 0.03, 0.1, { bevel: 0.007 }));
  for (const s of [-1, 1]) z.at(s * 0.0185, 0.24, 0.105, () => {
    z.use(ALU).pillow(0.012, 0.085, 0.05, { rc: 0.004, rt: 0.02, rb: 0.003, seg: 2, steps: 3 });
  });
  z.at(-0.052, 0.3, 0.105, () => z.use(BOLT).cyl(0.011, 0.104, { seg: 10, bevel: 0.002, bottom: true }), 0, 0, -Math.PI / 2);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + 0.5;
    z.use(ALU).tube([new THREE.Vector3(Math.cos(a) * 0.25, 0.05, Math.sin(a) * 0.25), new THREE.Vector3(Math.cos(a) * 0.17, 0.13, Math.sin(a) * 0.17), new THREE.Vector3(Math.cos(a) * 0.088, 0.225, Math.sin(a) * 0.088)], 0.0075, 7, { caps: false });
  }
  const nozzle = z.build();
  // Bürstenkranz, dreht sich beim Saugen
  const br = new MeshBuilder();
  const rng = makeRng(3);
  const n = fine ? 150 : 90;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + rng.range(-0.02, 0.02);
    const c = Math.cos(a), q = Math.sin(a), r0 = 0.256, r1 = r0 + rng.range(0.045, 0.085);
    const lean = rng.range(-0.03, 0.06);
    br.use({ color: rng.chance(0.16) ? 0xf0ab0c : 0x1a1b1d, rough: 0.5, metal: 0, bump: 0.1, dust: 0.8 });
    br.tube([new THREE.Vector3(c * r0, 0.022, q * r0), new THREE.Vector3(c * (r0 + r1) * 0.5 - q * lean * 0.4, 0.012, q * (r0 + r1) * 0.5 + c * lean * 0.4), new THREE.Vector3(c * r1 - q * lean, -0.028 + rng.range(-0.008, 0.012), q * r1 + c * lean)], (f) => 0.0052 * (1 - f * 0.45), 4, { caps: false });
  }
  const brush = br.build();
  const cone = new THREE.LatheGeometry([[0.238, 0.05], [0.2, 0.085], [0.135, 0.13], [0.095, 0.17], [0.078, 0.215]].map((p) => new THREE.Vector2(p[0], p[1])), rs + 10);
  const tank = new THREE.LatheGeometry([[T.r, T.y + 0.06], [T.r, T.y + T.h]].map((p) => new THREE.Vector2(p[0], p[1])), rs + 6);
  tank.translate(T.x, 0, T.z);
  return { body, wheel, head, lid, lens, turret, upper, lower, nozzle, brush, cone, tank };
}
