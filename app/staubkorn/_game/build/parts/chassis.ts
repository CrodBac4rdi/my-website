import * as THREE from 'three';
import { TAU } from '../../core/math';
import type { Kit } from '../kit';
import { v3 } from '../kit';
import { drawGlyph, type LabelAtlas } from '../labelAtlas';
import { circle, MeshBuilder, roundRect, smoothPath, type P2, type Surface, type UvRect } from '../meshBuilder';
import { rgb, S, wire } from '../surfaces';

type V3 = readonly [number, number, number];
const UP = new THREE.Vector3(0, 1, 0);

/** Pulverbeschichtetes Gehäuseblech, seidenmatt: spiegelt Lichter weich */
export const STEEL: Surface = { color: 0x26282c, rough: 0.4, metal: 0.35, bump: 0.32, pattern: 'powder', dust: 1 };
export const STEEL_EDGE: Surface = { ...STEEL, color: 0x34373c, rough: 0.36 };

/** Lokales +y zeigt nach `axis` */
export function facing(at: V3, axis: V3, spin = 0) {
  const q = new THREE.Quaternion().setFromUnitVectors(UP, new THREE.Vector3(...axis));
  if (spin) q.multiply(new THREE.Quaternion().setFromAxisAngle(UP, spin));
  return new THREE.Matrix4().makeRotationFromQuaternion(q).setPosition(...at);
}

/** Aufkleber auf der Motorplatte */
function motorLabel(labels: LabelAtlas) {
  return labels.add(220, 220, (g, w) => {
    const c = w / 2;
    g.fillStyle = 'rgba(214,217,221,0.97)';
    g.beginPath();
    g.arc(c, c, c * 0.98, 0, 7);
    g.fill();
    g.fillStyle = g.strokeStyle = 'rgba(24,26,29,0.95)';
    drawGlyph(g, c, c * 0.6, w * 0.09, 1);
    g.textAlign = 'center';
    g.font = `800 ${w * 0.115}px "Helvetica Neue", Arial, sans-serif`;
    g.fillText('STURMWIND', c, c * 1.12);
    g.font = `600 ${w * 0.075}px "Helvetica Neue", Arial, sans-serif`;
    g.fillText('120 · PWM · ARGB', c, c * 1.34);
    g.fillText('DC 12V  0.25A', c, c * 1.54);
  }, 'motor120');
}

/**
 * 120-mm-Gehäuselüfter ohne Rotor. Mitte im Ursprung, +y = Blasrichtung.
 * `struts`: Motorträger auf der Blasseite, dort sitzt auch das Etikett.
 */
export function fanFrame(m: MeshBuilder, labels: LabelAtlas, lamp: number, fine: boolean, struts = true) {
  const A = 12, T = 2.5, R = 5.62, seg = fine ? 72 : 44;
  const plate = roundRect(A, A, 1.1, 5), hole = circle(R + 0.34, seg);
  for (const y of [-T / 2, T / 2 - 0.42]) m.use(S.fanBlack).extrude(plate, 0.42, { y, bevel: 0.07, holes: [hole], bottom: true, crease: 30 });
  // Schacht innen und Tonne außen
  m.use(S.fanBlack).grid(seg, 1, (u, v) => [Math.cos(u * TAU) * R, (v - 0.5) * (T - 0.3), Math.sin(u * TAU) * R], { wrapU: true, flip: true });
  m.use(S.fanBlack).lathe([[R + 0.3, -T / 2 + 0.4], [R + 0.3, T / 2 - 0.4]], seg);
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
    m.at(sx * 5.25, 0, sz * 5.25, () => {
      m.use(S.fanBlack).cyl(0.42, T - 0.8, { y: -T / 2 + 0.4, seg: 14 });
      // Gummipuffer und Schraube auf beiden Seiten
      for (const s of [1, -1]) m.at(0, 0, 0, () => {
        m.use(S.rubber).extrude(roundRect(1.05, 1.05, 0.32, 4), 0.1, { y: T / 2 - 0.02, bevel: 0.035, holes: [circle(0.24, 14)] });
        m.use(S.zinc).cyl(0.22, 0.07, { y: T / 2 - 0.03, seg: 16, bevel: 0.02 });
        m.use(S.icDark).box(0.26, 0.01, 0.05, { y: T / 2 + 0.036, bevel: 0.002 }).box(0.05, 0.01, 0.26, { y: T / 2 + 0.036, bevel: 0.002 });
      }, 0, s > 0 ? 0 : Math.PI);
    });
  }
  // Leuchtring auf beiden Seiten, leicht vertieft
  for (const s of [1, -1]) {
    m.at(0, 0, 0, () => {
      m.use(rgb(lamp, 1)).lathe([[R + 0.02, T / 2 - 0.34], [R + 0.03, T / 2 - 0.06], [R + 0.1, T / 2 - 0.0], [R + 0.24, T / 2 - 0.0], [R + 0.33, T / 2 - 0.07]], seg, { crease: 60 });
    }, 0, s > 0 ? 0 : Math.PI);
  }
  if (!struts) return;
  const y = T / 2 - 0.5;
  for (let i = 0; i < 4; i++) {
    const a0 = (i / 4) * TAU + 0.35;
    // leicht gebogene Streben
    const path = Array.from({ length: 7 }, (_, k) => {
      const t = k / 6, r = 1.9 + (R - 1.75) * t, a = a0 + 0.32 * t * t;
      return v3(Math.cos(a) * r, y + 0.16, Math.sin(a) * r);
    });
    m.use(S.fanBlack).tube(path, 0.17, 6, { caps: false });
  }
  m.use(S.fanBlack).cyl(2.08, 0.42, { y, seg: fine ? 40 : 26, bevel: 0.06, bottom: true });
  m.use({ ...S.sticker, rough: 0.35 }).reliefDisc(1.82, y + 0.423, fine ? 40 : 26, 1, () => 0, motorLabel(labels));
  // Kabel in der Strebe zum Rahmen
  m.use(wire(0x141416)).tube(smoothPath([v3(1.6, y + 0.3, 0.9), v3(2.8, y + 0.42, 2.0), v3(4.2, y + 0.36, 3.7), v3(5.6, y + 0.2, 5.4)], 14), 0.09, 6, { caps: false });
}

/** Schlichter schwarzer Lüfter ohne Licht, Kantenlänge A, Tiefe T. Mitte im Ursprung, +y = Blasrichtung mit Streben und Etikett. */
export function plainFan(m: MeshBuilder, labels: LabelAtlas, A: number, T: number, fine: boolean, text: readonly [string, string]) {
  const R = A * 0.476, seg = fine ? 60 : 36, bolt = A * 0.446, plate = roundRect(A, A, A * 0.07, 4), hole = circle(R, seg);
  for (const y of [-T / 2, T / 2 - 0.36]) m.use(S.fanBlack).extrude(plate, 0.36, { y, bevel: 0.05, holes: [hole], bottom: true, crease: 30 });
  m.use(S.fanBlack).grid(seg, 1, (u, v) => [Math.cos(u * TAU) * R, (v - 0.5) * (T - 0.1), Math.sin(u * TAU) * R], { wrapU: true, flip: true });
  m.use(S.fanBlack).lathe([[R + 0.16, -T / 2 + 0.34], [R + 0.16, T / 2 - 0.34]], seg);
  for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) m.at(a * bolt, 0, b * bolt, () => {
    m.use(S.fanBlack).cyl(0.36, T - 0.7, { y: -T / 2 + 0.35, seg: 12 });
    m.use(S.zinc).cyl(0.25, 0.1, { y: T / 2 - 0.02, seg: 14, bevel: 0.04 });
    m.use(S.icDark).box(0.32, 0.008, 0.06, { y: T / 2 + 0.078, bevel: 0.002 }).box(0.06, 0.008, 0.32, { y: T / 2 + 0.078, bevel: 0.002 });
  });
  const y = T / 2 - 0.42;
  for (let i = 0; i < 4; i++) m.at(0, y, 0, () => m.at(R * 0.66, 0, 0, () => m.use(S.fanBlack).box(R * 0.72, 0.26, 0.3, { bevel: 0.06 })), (i / 4) * TAU + 0.5);
  m.use(S.fanBlack).cyl(R * 0.42, 0.4, { y, seg: fine ? 36 : 22, bevel: 0.05, bottom: true });
  const mark = labels.add(200, 200, (g, w) => {
    const c = w / 2;
    g.fillStyle = 'rgba(208,206,196,1)';
    g.beginPath();
    g.arc(c, c, c * 0.98, 0, 7);
    g.fill();
    g.fillStyle = g.strokeStyle = 'rgba(28,29,32,0.95)';
    drawGlyph(g, c, c * 0.6, w * 0.09, 1);
    g.textAlign = 'center';
    g.font = `800 ${w * 0.115}px "Helvetica Neue", Arial, sans-serif`;
    g.fillText(text[0], c, c * 1.16);
    g.font = `600 ${w * 0.085}px "Helvetica Neue", Arial, sans-serif`;
    g.fillText(text[1], c, c * 1.42);
  }, text[0]);
  m.use({ ...S.sticker, rough: 0.35 }).reliefDisc(R * 0.36, y + 0.403, fine ? 36 : 22, 1, () => 0, mark);
}

/** Rotor für `fanFrame`: milchige Blätter, von der Nabe aus beleuchtet. Achse +y. */
export function fanBlades(o: { radius: number; blades: number; lamp: number | null; fine: boolean; veil: number; rim?: boolean; cap?: UvRect }): THREE.BufferGeometry {
  const m = new MeshBuilder();
  m.veil = o.veil;
  const { radius, blades, fine } = o, hub = radius * 0.355;
  const nu = fine ? 8 : 5, nv = fine ? 7 : 4, span = (TAU / blades) * 1.16, tall = radius * 0.29;
  const skin: Surface = o.lamp === null ? { ...S.fanBlack, rough: 0.34 } : { ...rgb(o.lamp, 0.2), rough: 0.36 };
  for (let b = 0; b < blades; b++) {
    const a0 = (b / blades) * TAU;
    const f = (side: number) => (u: number, v: number): V3 => {
      const r = hub * 0.97 + (radius * 0.972 - hub * 0.97) * u;
      const a = a0 + 0.52 * Math.pow(u, 1.5) + (v - 0.5) * span * (0.88 - 0.16 * u);
      const thick = 0.05 * Math.sin(Math.min(1, v * 1.4 + 0.08) * Math.PI * 0.8) * (1 - 0.35 * u);
      return [Math.cos(a) * r, (0.5 - v) * tall * (1 - 0.28 * u) + 0.12 * Math.sin(v * Math.PI) + side * thick, Math.sin(a) * r];
    };
    m.use(skin).grid(nu, nv, f(1));
    m.use(skin).grid(nu, nv, f(-1), { flip: true });
  }
  const seg = fine ? 40 : 26, h = tall * 0.56;
  m.use(S.fanBlack).lathe([[hub, -h], [hub, h - 0.08], [hub * 0.96, h], [0, h]], seg, { crease: 50 });
  // Kappe auf der Ansaugseite
  m.at(0, -h, 0, () => {
    m.use(S.fanBlack).lathe([[hub, 0], [hub * 0.97, 0.12], [hub * 0.88, 0.17], [o.cap ? hub * 0.7 : 0, 0.18]], seg, { crease: 40 });
    if (o.cap) m.use(S.anodGrey).reliefDisc(hub * 0.7, 0.18, seg, 1, () => 0, o.cap);
  }, 0, Math.PI);
  if (o.rim) m.use(skin).lathe([[radius * 0.965, -tall * 0.36], [radius * 0.985, -tall * 0.36], [radius * 0.985, tall * 0.2], [radius * 0.965, tall * 0.2]], fine ? 72 : 44, { crease: 40 });
  return m.build();
}

/**
 * Kabelstrang mit einzeln umflochtenen Adern entlang eines Pfads. `side` = Richtung quer zum Strang
 * (bleibt konstant), dadurch liegen die Adern wie mit Kabelkämmen sortiert.
 */
export function sleeved(
  m: MeshBuilder, points: readonly THREE.Vector3[], fine: boolean,
  o: { side: V3; cols: number; rows: number; colors: readonly number[]; r?: number; combs?: readonly number[]; steps?: number },
) {
  const r = o.r ?? 0.19, pitch = r * 2.2, side = v3(...o.side).normalize();
  const path = smoothPath(points, o.steps ?? (fine ? 40 : 22)), n = path.length;
  const tan = path.map((_, i) => path[Math.min(n - 1, i + 1)].clone().sub(path[Math.max(0, i - 1)]).normalize());
  const nor = tan.map((t) => v3(0, 0, 0).crossVectors(side, t).normalize());
  for (let j = 0; j < o.rows; j++)
    for (let i = 0; i < o.cols; i++) {
      const a = (i - (o.cols - 1) / 2) * pitch, b = (j - (o.rows - 1) / 2) * pitch;
      const wob = 0.018 * Math.sin(i * 2.3 + j * 5.1);
      const p = path.map((q, k) => q.clone().addScaledVector(side, a + wob * Math.sin(k * 0.5 + i)).addScaledVector(nor[k], b));
      m.use({ color: o.colors[(i + j * 3) % o.colors.length], rough: 0.76, metal: 0, bump: 0.9, pattern: 'braid' }).tube(p, r, fine ? 9 : 6, { caps: false, detailUv: true });
    }
  for (const t of o.combs ?? []) {
    const k = Math.round(t * (n - 1));
    const basis = new THREE.Matrix4().makeBasis(side, tan[k], nor[k].clone()).setPosition(path[k]);
    if (basis.determinant() < 0) basis.makeBasis(side, tan[k], nor[k].clone().negate()).setPosition(path[k]);
    m.with(basis, () => m.use({ ...S.diffuser, color: 0xd9dcdf, rough: 0.25 }).box(o.cols * pitch + 0.16, 0.26, o.rows * pitch + 0.16, { y: -0.13, bevel: 0.05 }));
  }
}

/** Gummierter Kabeldurchlass im Blech, Kabel kommen durch den Schlitz. Liegt in der x/z-Ebene. */
export function grommet(k: Kit, w: number, d: number) {
  const m = k.mesh;
  // Dunkel hinter dem Schlitz: Darunter liegt kein Loch, sondern der Boden
  m.use({ ...S.rubber, color: 0x050505 }).extrude(roundRect(w - 0.32, d - 0.32, (d - 0.32) * 0.4, 7), 0.02, { bevel: 0.004 });
  m.use(S.rubber).extrude(roundRect(w, d, d * 0.42, 7), 0.11, { bevel: 0.05, holes: [roundRect(w - 0.36, d - 0.36, (d - 0.36) * 0.4, 7)], crease: 50 });
  m.use({ ...S.rubber, color: 0x0f0f10 }).extrude(roundRect(w - 0.3, d - 0.3, (d - 0.3) * 0.4, 7), 0.045, { bevel: 0.01, holes: [roundRect(w * 0.78, 0.1, 0.05, 3)], crease: 50 });
}

/**
 * 2,5-Zoll-SSD auf ihrem Blech, 10 × 7 cm, Oberseite bei 0,86. Anschlüsse an der Seite +x.
 * Von unten kommt der Roboter nur an den Rand, aufs Dach geht es mit dem Seil.
 */
export function ssd25(k: Kit, name: string, size: string, hue: string, region = 0): number {
  const m = k.mesh, W = 10, D = 6.98, H = 0.86;
  // Halteblech mit Rändelschrauben
  m.use(STEEL_EDGE).extrude(roundRect(W + 0.7, D + 0.5, 0.3, 4), 0.1, { bevel: 0.03 });
  const label = k.labels.add(720, 500, (g, w, h) => {
    g.fillStyle = 'rgba(16,17,20,0.97)';
    g.fillRect(0, 0, w, h);
    // Farbfeld mit schrägem Schnitt
    g.fillStyle = hue;
    g.beginPath();
    g.moveTo(w * 0.63, 0);
    g.lineTo(w, 0);
    g.lineTo(w, h);
    g.lineTo(w * 0.42, h);
    g.fill();
    g.globalAlpha = 0.22;
    g.fillStyle = 'rgba(255,255,255,1)';
    for (let i = 0; i < 7; i++) {
      g.beginPath();
      g.moveTo(w * (0.66 + i * 0.055), 0);
      g.lineTo(w * (0.675 + i * 0.055), 0);
      g.lineTo(w * (0.465 + i * 0.055), h);
      g.lineTo(w * (0.45 + i * 0.055), h);
      g.fill();
    }
    g.globalAlpha = 1;
    g.fillStyle = g.strokeStyle = 'rgba(240,241,243,0.98)';
    drawGlyph(g, w * 0.09, h * 0.15, h * 0.06, 3);
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.font = `800 ${h * 0.068}px "Helvetica Neue", Arial, sans-serif`;
    g.fillText('KIESELWERK', w * 0.16, h * 0.155);
    g.font = `800 ${h * 0.23}px "Helvetica Neue", Arial, sans-serif`;
    g.fillText(name, w * 0.045, h * 0.45);
    g.font = `700 ${h * 0.1}px "Helvetica Neue", Arial, sans-serif`;
    g.fillText(size, w * 0.05, h * 0.67);
    g.font = `500 ${h * 0.042}px "Helvetica Neue", Arial, sans-serif`;
    g.fillText('SOLID STATE DRIVE  ·  SATA 6 Gb/s  ·  5 V  1.7 A', w * 0.05, h * 0.86);
    g.fillText('SN 7731-0048-KW', w * 0.05, h * 0.93);
  });
  m.use(S.anodBlack).extrude(roundRect(W, D, 0.28, 5), 0.38, { y: 0.1, bevel: 0.03, crease: 30 });
  m.use(S.anodGrey).extrude(roundRect(W, D, 0.28, 5), 0.38, { y: 0.48, bevel: 0.055, chamfer: S.aluCut, crease: 30 });
  m.use({ ...S.sticker, color: 0x141518, rough: 0.34 }).box(W - 0.8, 0.012, D - 0.7, { y: H - 0.002, bevel: 0.003, top: label });
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
    m.at(x * (W / 2 - 0.2), H - 0.01, z * (D / 2 - 0.17), () => {
      m.use(S.icDark).cyl(0.11, 0.012, { seg: 14, bevel: 0.003 });
      m.use(S.steel).cyl(0.075, 0.02, { seg: 12, bevel: 0.006 });
    });
    m.at(x * (W / 2 + 0.12), 0.1, z * (D / 2 - 1.2), () => {
      m.use(S.anodBlack).cyl(0.2, 0.2, { seg: 20, bevel: 0.03 });
      for (let i = 0; i < 10; i++) m.at(Math.cos((i / 10) * TAU) * 0.2, 0.03, Math.sin((i / 10) * TAU) * 0.2, () => m.use(S.anodBlack).box(0.03, 0.13, 0.03, { bevel: 0.01 }), -(i / 10) * TAU);
    });
  }
  // Stecker und Kabel, verschwinden im Durchlass daneben
  m.at(W / 2, 0.32, -0.9, () => {
    m.use(S.plasticBlack).box(0.9, 0.44, 1.5, { bevel: 0.05 });
    m.at(0.1, 0, 2.6, () => m.use(S.plasticBlack).box(1.1, 0.5, 2.3, { bevel: 0.05 }));
  });
  k.solid(W, D, H, { round: 0.28, dusty: 1, region });
  k.solid(W + 0.7, D + 0.5, 0.1, { cap: false, dusty: 1 });
  k.solid(1.25, 4.9, 0.82, { x: W / 2 + 0.5, z: 0.75, cap: false, dusty: 0.8 });
  return H;
}

/** Schlitzfeld im Blech: Löcher für `extrude`. */
export function slots(cx: number, cz: number, nx: number, nz: number, w: number, d: number, px: number, pz: number): P2[][] {
  const out: P2[][] = [];
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) out.push(roundRect(w, d, d / 2, 4, cx + (i - (nx - 1) / 2) * px, cz + (j - (nz - 1) / 2) * pz));
  return out;
}

/** Stütze für die Grafikkarte: Magnetfuß, Stange, Gummikopf unter der Karte bei Höhe `top` */
export function cardHolder(k: Kit, top: number) {
  const m = k.mesh, seg = k.fine ? 48 : 28;
  m.use(S.anodBlack).lathe([[1.28, 0], [1.3, 0.03], [1.3, 0.2], [1.24, 0.27], [0.62, 0.33], [0.58, 0.36]], seg, { crease: 34 });
  m.use(S.aluCut).lathe([[1.302, 0.1], [1.31, 0.11], [1.31, 0.14], [1.302, 0.15]], seg);
  m.use(S.aluCan).cyl(0.44, top - 1.6, { y: 0.3, seg, bevel: 0.03 });
  m.use(S.anodBlack).lathe([[0.45, 3.2], [0.6, 3.24], [0.62, 3.3], [0.62, 4.1], [0.6, 4.16], [0.45, 4.2]], seg, { crease: 40 });
  for (let i = 0; i < 24; i++) m.at(Math.cos((i / 24) * TAU) * 0.62, 3.35, Math.sin((i / 24) * TAU) * 0.62, () => m.use(S.anodBlack).box(0.04, 0.72, 0.05, { bevel: 0.012 }), -(i / 24) * TAU);
  m.use(S.steel).cyl(0.26, 1.2, { y: top - 1.4, seg: 20 });
  m.use(S.rubber).cyl(0.7, 0.24, { y: top - 0.25, seg, bevel: 0.08 });
  k.disc(1.31, 0.35, { dusty: 1 });
  k.disc(0.63, 2.5, { cap: false, dusty: 0 });
}
